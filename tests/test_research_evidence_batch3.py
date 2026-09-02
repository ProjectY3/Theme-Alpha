import copy
import sqlite3
import sys
import tempfile
import time
import types
import unittest
from unittest.mock import patch
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)

if __package__:
    from tests.test_research_evidence_batch2 import Batch2Fixture
else:
    from test_research_evidence_batch2 import Batch2Fixture


class Batch3Fixture:
    @staticmethod
    def create(path):
        theme, concepts, scoring = Batch2Fixture.create(path)
        connection = sqlite3.connect(path)
        connection.execute("ALTER TABLE market_status ADD COLUMN status TEXT")
        connection.execute("ALTER TABLE market_status ADD COLUMN detail TEXT")
        connection.execute("UPDATE market_status SET status='GREEN', detail='Stable persisted context'")
        connection.executescript("""
        CREATE TABLE theme_strength(theme TEXT,date TEXT,momentum_score REAL,breadth_score REAL,
          volume_score REAL,strength_score REAL,rank INTEGER,PRIMARY KEY(theme,date));
        CREATE TABLE label_strength(date TEXT,theme TEXT,label TEXT,strength_score REAL,
          avg_change_pct REAL,up_ratio REAL,amount REAL,stock_count INTEGER,PRIMARY KEY(date,theme,label));
        CREATE TABLE signals(id INTEGER PRIMARY KEY AUTOINCREMENT,signal_type TEXT,theme TEXT,code TEXT,
          name TEXT,date TEXT,content TEXT,level TEXT,extra TEXT,created_at TEXT);
        """)
        connection.execute("INSERT INTO theme_strength VALUES ('AI','2026-08-10',50,50,50,50,1)")
        connection.execute("INSERT INTO label_strength VALUES ('2026-08-10','AI','FPGA',80,1.2,.7,1000000,12)")
        connection.commit(); connection.close()
        signals = {"buy":{"min_rating":"AA","min_final_score":65},"sell":{"rating_drop_to":["B","C"]},
                   "risk":{"single_day_drop_pct":-7.0,"three_day_drop_pct":-15.0}}
        market = {"indices":{"sh":{"name":"Shanghai","weight":.25},"hs300":{"name":"CSI 300","weight":.25},
                  "zz500":{"name":"CSI 500","weight":.2},"zz1000":{"name":"CSI 1000","weight":.15},
                  "cyb":{"name":"ChiNext","weight":.15}}}
        return theme, concepts, scoring, signals, market


class ResearchEvidenceBatch3Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.db = Path(self.temp.name)/"evidence.db"
        self.theme,self.concepts,self.scoring,self.signals,self.market = Batch3Fixture.create(self.db)

    def tearDown(self): self.temp.cleanup()

    def workspace(self, code="002049", requested_date=date(2026,8,10), requested_code="002049"):
        from theme_alpha.api.services.research_workspace import assemble_research_workspace
        return assemble_research_workspace(self.db,"AI",date(2026,8,10),code,self.theme,self.concepts,
            self.scoring,self.signals,self.market,requested_date=requested_date,requested_code=requested_code)

    def test_fixed_eight_rule_evaluations_and_two_groups(self):
        from theme_alpha.api.models.research_evidence import REQUIRED_RULE_IDS,REQUIRED_GROUP_IDS
        result=self.workspace(); company=result.selected_company
        self.assertEqual(tuple(item.id for item in company.rule_evaluations),REQUIRED_RULE_IDS)
        self.assertEqual(tuple(item.id for item in company.rule_groups),REQUIRED_GROUP_IDS)
        rules={item.id:item for item in company.rule_evaluations}
        self.assertEqual(rules["MARKET_REGIME_GATE"].result,"NOT_TRIGGERED")
        self.assertEqual(rules["SAMPLE_SCORE_THRESHOLD"].result,"NOT_TRIGGERED")
        self.assertEqual(rules["RELATIVE_RATING_THRESHOLD"].result,"TRIGGERED")
        self.assertEqual(rules["MA20_POSITION"].result,"TRIGGERED")
        self.assertEqual(rules["MA60_POSITION"].result,"UNAVAILABLE")
        self.assertEqual(rules["THREE_DAY_DRAWDOWN"].threshold[0].value,-15.0)
        self.assertEqual(company.rule_groups[0].result,"NOT_TRIGGERED")
        self.assertEqual(company.rule_groups[1].result,"UNAVAILABLE")
        self.assertEqual(rules["MA20_POSITION"].condition,"Exact-date close > arithmetic MA20")
        self.assertEqual([x.name for x in rules["MA20_POSITION"].observed_values],["close","ma20"])
        self.assertEqual(rules["MA60_POSITION"].condition,"Exact-date close < arithmetic MA60")
        self.assertEqual([x.name for x in rules["MA60_POSITION"].observed_values],["close","ma60"])

    def test_group_truth_tables_and_drawdowns_remain_independent(self):
        from theme_alpha.api.services.research_workspace import evaluate_rule_groups
        base={"RELATIVE_RATING_THRESHOLD":"TRIGGERED","SAMPLE_SCORE_THRESHOLD":"TRIGGERED",
              "MARKET_REGIME_GATE":"NOT_TRIGGERED","MA20_POSITION":"TRIGGERED",
              "DOWNSIDE_RATING_STATE":"TRIGGERED","MA60_POSITION":"TRIGGERED"}
        groups=evaluate_rule_groups(base)
        self.assertEqual([item.result for item in groups],["TRIGGERED","TRIGGERED"])
        base["MARKET_REGIME_GATE"]="TRIGGERED";base["MA60_POSITION"]="UNAVAILABLE"
        groups=evaluate_rule_groups(base)
        self.assertEqual([item.result for item in groups],["NOT_TRIGGERED","UNAVAILABLE"])
        self.assertNotIn("SINGLE_DAY_DRAWDOWN",sum((item.member_rule_ids for item in groups),[]))

    def test_constrained_conclusion_summary_invalidations_and_zero_events(self):
        result=self.workspace(); company=result.selected_company
        self.assertEqual((result.research_state,result.conclusion.status,result.conclusion.is_investment_advice),("CONSTRAINED","CONSTRAINED",False))
        self.assertEqual(result.conclusion.unavailable_factors,["technical","value"])
        self.assertEqual(len(result.invalidation_conditions),11)
        self.assertEqual([item.code for item in result.invalidation_conditions],[
          "RESEARCH_DATE_MISMATCH","STOCK_COVERAGE_INCOMPLETE","SCORE_COVERAGE_INCOMPLETE","INDEX_COVERAGE_INCOMPLETE",
          "THEME_INDEX_MISSING","PRICE_ROW_MISSING","SCORE_ROW_MISSING","TECH_HISTORY_INSUFFICIENT",
          "VALUE_INPUT_MISSING","CONCEPT_MAPPING_MISSING","SCORE_CONTRIBUTION_MISMATCH"])
        self.assertEqual(company.rule_events,[])
        self.assertGreaterEqual(len(company.evidence_summary),3);self.assertLessEqual(len(company.evidence_summary),5)
        public_text=" ".join([result.conclusion.summary,*[item.text for item in company.evidence_summary]])
        for forbidden in ("买入","卖出","仓位","收益概率","AI认为","confidence"):
            self.assertNotIn(forbidden,public_text)

    def test_persisted_events_are_separate_and_only_they_enter_timeline(self):
        connection=sqlite3.connect(self.db)
        connection.execute("INSERT INTO signals(signal_type,theme,code,name,date,content,level,extra,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
          ("risk","AI","002049","Sample","2026-08-10","买入 position alert","warning","{}","2026-08-10T16:00:00"))
        connection.commit();connection.close()
        result=self.workspace();company=result.selected_company
        self.assertEqual(len(company.rule_events),1)
        self.assertNotIn("买入",company.rule_events[0].content)
        self.assertEqual(company.rule_events[0].type,"research-event")
        event_timeline=[item for item in company.timeline if item.type=="RULE_EVENT"]
        self.assertEqual(len(event_timeline),1)
        self.assertFalse(any(item.id.startswith("rule-evaluation") for item in company.timeline))

    def test_market_theme_context_and_timeline_are_exact_as_of(self):
        connection=sqlite3.connect(self.db)
        connection.execute("INSERT INTO theme_strength VALUES ('AI','2026-08-09',61,62,63,62,2)")
        connection.execute("INSERT INTO theme_strength VALUES ('AI','2099-01-01',99,99,99,99,1)")
        connection.commit();connection.close()
        result=self.workspace()
        self.assertEqual(tuple(item.id for item in result.market_context.indices),("sh","hs300","zz500","zz1000","cyb"))
        self.assertEqual(result.market_context.evidence_quality,"FULL")
        self.assertEqual(tuple(item.id for item in result.theme_context.strength_components),("momentum","breadth","volume"))
        self.assertTrue(all(item.calculation_state.value=="NEUTRAL_FALLBACK" for item in result.theme_context.strength_components))
        self.assertTrue(all(item.date<=result.research_date for item in result.selected_company.timeline))
        self.assertTrue({"PRICE","SCORE","THEME"}.issubset({item.type for item in result.selected_company.timeline}))
        price=next(item for item in result.selected_company.timeline if item.type=="PRICE")
        score=next(item for item in result.selected_company.timeline if item.type=="SCORE")
        theme=next(item for item in result.selected_company.timeline if item.type=="THEME" and item.date==date(2026,8,10))
        strength_only=next(item for item in result.selected_company.timeline if item.type=="THEME" and item.date==date(2026,8,9))
        self.assertEqual([x.label for x in price.facts],["open","high","low","close","volume","amount","change_pct","turnover"])
        self.assertEqual([x.label for x in score.facts],["final_score","rating"])
        self.assertIn("theme_strength",[x.label for x in theme.facts])
        self.assertEqual([x.label for x in strength_only.facts],["theme_strength"])
        self.assertEqual(strength_only.source_refs,["theme_strength"])
        self.assertFalse(any(item.date>date(2026,8,10) for item in result.selected_company.timeline))
        theme_dates=[item.date for item in result.selected_company.timeline if item.type=="THEME"]
        self.assertEqual(theme_dates,sorted(theme_dates,reverse=True))

    def test_endpoint_data_explicit_and_latest_top_ranked_resolution(self):
        from theme_alpha.api.routers.research import resolve_evidence_request
        explicit=resolve_evidence_request("AI",date(2026,8,10),"002049",self.db,tuple(Batch2Fixture.codes),
            self.theme,self.concepts,self.scoring,self.signals,self.market)
        self.assertEqual(explicit.state,"data");self.assertEqual(explicit.data.request.date_resolution,"EXPLICIT")
        latest=resolve_evidence_request("AI",None,None,self.db,tuple(Batch2Fixture.codes),
            self.theme,self.concepts,self.scoring,self.signals,self.market)
        self.assertEqual(latest.data.request.date_resolution,"LATEST_COMPLETE")
        self.assertEqual(latest.data.request.code_resolution,"TOP_RANKED")
        self.assertEqual(latest.data.selected_company.subject.code,"002049")

    def test_incomplete_coverage_is_insufficient_not_empty(self):
        connection=sqlite3.connect(self.db)
        connection.execute("DELETE FROM stock_daily WHERE date='2026-08-10' AND code=?",(Batch2Fixture.codes[-1],))
        connection.commit();connection.close()
        result=self.workspace()
        self.assertEqual(result.research_state,"INSUFFICIENT")
        self.assertEqual(result.conclusion.status,"INSUFFICIENT")

    def test_no_scores_but_other_evidence_returns_insufficient_data(self):
        from theme_alpha.api.routers.research import resolve_evidence_request
        connection=sqlite3.connect(self.db);connection.execute("DELETE FROM stock_scores WHERE date='2026-08-10'");connection.commit();connection.close()
        result=resolve_evidence_request("AI",date(2026,8,10),"002049",self.db,tuple(Batch2Fixture.codes),self.theme,self.concepts,self.scoring,self.signals,self.market)
        self.assertEqual((result.state,result.data.research_state),("data","INSUFFICIENT"))
        self.assertIsNone(result.data.selected_company.score)
        self.assertIn("score coverage",result.data.conclusion.summary.lower())

    def test_invalid_batch3_config_is_stable_config_error(self):
        from theme_alpha.api.routers.research import EvidenceApiError,resolve_evidence_request
        broken=copy.deepcopy(self.signals);del broken["risk"]
        with self.assertRaises(EvidenceApiError) as caught:
            resolve_evidence_request("AI",date(2026,8,10),"002049",self.db,tuple(Batch2Fixture.codes),self.theme,self.concepts,self.scoring,broken,self.market)
        self.assertEqual(caught.exception.payload.error.code,"EVIDENCE_CONFIG_INVALID")
        for key,value in (("min_final_score",float("inf")),("min_rating","Z")):
            with self.subTest(key=key):
                broken=copy.deepcopy(self.signals);broken["buy"][key]=value
                with self.assertRaises(EvidenceApiError) as caught:
                    resolve_evidence_request("AI",date(2026,8,10),"002049",self.db,tuple(Batch2Fixture.codes),self.theme,self.concepts,self.scoring,broken,self.market)
                self.assertEqual(caught.exception.payload.error.code,"EVIDENCE_CONFIG_INVALID")

    def test_all_response_source_refs_close_over_provenance(self):
        result=self.workspace();ids={item.id for item in result.provenance}
        self.assertIn("theme_strength",ids)
        refs=[]
        refs.extend(ref for factor in result.selected_company.score.factors for ref in factor.source_refs)
        refs.extend(ref for item in result.selected_company.evidence_summary for ref in item.source_refs)
        refs.extend(ref for item in result.selected_company.rule_evaluations for ref in item.source_refs)
        refs.extend(ref for item in result.selected_company.rule_events for ref in item.source_refs)
        refs.extend(ref for item in result.selected_company.timeline for ref in item.source_refs)
        refs.extend(ref for item in result.warnings for ref in item.source_refs)
        self.assertEqual(set(refs)-ids,set())

    def test_no_scores_without_code_uses_configured_diagnostic_fallback(self):
        from theme_alpha.api.routers.research import resolve_evidence_request
        connection=sqlite3.connect(self.db);connection.execute("DELETE FROM stock_scores WHERE date='2026-08-10'");connection.commit();connection.close()
        result=resolve_evidence_request("AI",date(2026,8,10),None,self.db,tuple(Batch2Fixture.codes),self.theme,self.concepts,self.scoring,self.signals,self.market)
        self.assertEqual(result.data.request.code_resolution,"CONFIGURED_FALLBACK")
        self.assertEqual(result.data.research_state,"INSUFFICIENT")

    def test_missing_selected_price_or_score_returns_diagnostic_data(self):
        for table in ("stock_daily","stock_scores"):
            with self.subTest(table=table):
                connection=sqlite3.connect(self.db)
                suffix=" AND theme='AI'" if table=="stock_scores" else ""
                connection.execute(f"DELETE FROM {table} WHERE date='2026-08-10' AND code='002049'{suffix}")
                connection.commit();connection.close()
                result=self.workspace()
                self.assertEqual(result.research_state,"INSUFFICIENT")
                self.assertIsNone(result.selected_company.price if table=="stock_daily" else result.selected_company.score)
                invalidation=next(item for item in result.invalidation_conditions if item.code==("PRICE_ROW_MISSING" if table=="stock_daily" else "SCORE_ROW_MISSING"))
                self.assertTrue(invalidation.triggered)
                self.tearDown();self.setUp()

    def test_partial_market_and_theme_context_are_truthful(self):
        connection=sqlite3.connect(self.db)
        connection.execute("UPDATE market_status SET cyb_change=NULL WHERE date='2026-08-10'")
        connection.execute("DELETE FROM theme_strength WHERE date='2026-08-10' AND theme='AI'")
        connection.commit();connection.close()
        result=self.workspace()
        self.assertEqual(result.market_context.evidence_quality,"PARTIAL")
        self.assertEqual(result.theme_context.evidence_quality,"PARTIAL")
        self.assertEqual(result.theme_context.strength_availability.value,"UNAVAILABLE")

    def test_future_sentinel_does_not_change_historical_workspace(self):
        before=self.workspace().model_dump(mode="json");before.pop("generated_at")
        connection=sqlite3.connect(self.db)
        connection.execute("INSERT INTO theme_index VALUES ('AI','2099-01-01',9999,99)")
        connection.execute("INSERT INTO market_status(date,sh_change,hs300_change,zz500_change,zz1000_change,cyb_change,status,detail) VALUES ('2099-01-01',9,9,9,9,9,'RED','future')")
        connection.execute("INSERT INTO theme_strength VALUES ('AI','2099-01-01',99,99,99,99,1)")
        connection.execute("INSERT INTO label_strength VALUES ('2099-01-01','AI','Future',99,9,.9,9,9)")
        connection.execute("INSERT INTO stock_daily VALUES ('002049','Future','2099-01-01',1,1,1,1,1,1,99,1,1)")
        connection.execute("INSERT INTO stock_scores VALUES ('002049','AI','2099-01-01','Future',90,50,12,50,60,'AAA')")
        connection.execute("INSERT INTO signals(signal_type,theme,code,name,date,content,level) VALUES ('risk','AI','002049','Future','2099-01-01','future','warning')")
        connection.commit();connection.close()
        after=self.workspace().model_dump(mode="json");after.pop("generated_at")
        self.assertEqual(before,after)

    def test_representative_request_is_read_only_and_query_count_is_bounded(self):
        import theme_alpha.api.services.research_evidence as batch2
        import theme_alpha.api.services.research_workspace as batch3
        original=batch3.open_evidence_connection;statements=[]
        def traced(path):
            connection=original(path);connection.set_trace_callback(lambda sql:statements.append(sql));return connection
        before=self.db.read_bytes();started=time.perf_counter()
        with patch.object(batch2,"open_evidence_connection",traced),patch.object(batch3,"open_evidence_connection",traced):result=self.workspace()
        elapsed=time.perf_counter()-started
        self.assertEqual(self.db.read_bytes(),before)
        self.assertEqual(result.selected_company.subject.code,"002049")
        self.assertLess(elapsed,2.0)
        query_count=sum(sql.lstrip().upper().startswith("SELECT") for sql in statements)
        self.assertLessEqual(query_count,30,f"unexpected SQL statement count: {query_count}")


if __name__=="__main__": unittest.main()
