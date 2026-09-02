"""Physical read-only, exact-date queries for research evidence."""
from __future__ import annotations
import math, sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path
from urllib.parse import quote

INDEX_COLUMNS=("sh_change","hs300_change","zz500_change","zz1000_change","cyb_change")
EVIDENCE_TABLES=("stock_daily","stock_scores","market_status","theme_index","theme_strength","label_strength","signals")

def _readonly_authorizer(action,_arg1,_arg2,_database,_trigger):
    denied={sqlite3.SQLITE_ATTACH,sqlite3.SQLITE_DETACH,sqlite3.SQLITE_CREATE_TEMP_TABLE,sqlite3.SQLITE_CREATE_TEMP_INDEX,sqlite3.SQLITE_CREATE_TEMP_TRIGGER,sqlite3.SQLITE_CREATE_TEMP_VIEW}
    if action==sqlite3.SQLITE_PRAGMA and str(_arg1).lower()=="query_only" and _arg2 is not None and str(_arg2).lower() in {"0","off","false","no"}: return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_DENY if action in denied else sqlite3.SQLITE_OK

def open_evidence_connection(db_path:str|Path)->sqlite3.Connection:
    resolved=Path(db_path).expanduser().resolve(strict=False)
    connection=sqlite3.connect(f"file:{quote(resolved.as_posix(),safe='/:')}?mode=ro",uri=True)
    connection.row_factory=sqlite3.Row
    connection.execute("PRAGMA query_only=ON")
    if connection.execute("PRAGMA query_only").fetchone()[0]!=1:
        connection.close(); raise sqlite3.OperationalError("evidence connection is not query-only")
    connection.set_authorizer(_readonly_authorizer)
    return connection

def _iso(day:date|str)->str: return day.isoformat() if isinstance(day,date) else date.fromisoformat(day).isoformat()
def _marks(values)->str: return ",".join("?" for _ in values)
def _finite(value)->bool: return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
class EvidenceReadError(sqlite3.DatabaseError): pass
def _parse_db_date(value)->date:
    try:return date.fromisoformat(value)
    except (TypeError,ValueError) as exc:raise EvidenceReadError("persisted evidence date is invalid") from exc

def query_exact_scores(db_path:str|Path,theme:str,research_date:date,configured_codes)->list[dict]:
    codes=tuple(configured_codes)
    if not codes:return []
    sql=f"SELECT * FROM stock_scores WHERE theme=? AND date=? AND code IN ({_marks(codes)}) ORDER BY code"
    with closing(open_evidence_connection(db_path)) as connection:
        return [dict(row) for row in connection.execute(sql,(theme,_iso(research_date),*codes))]

def query_latest_data_date(db_path:str|Path,configured_codes,research_date:date)->date|None:
    codes=tuple(configured_codes)
    if not codes:return None
    with closing(open_evidence_connection(db_path)) as connection:
        value=connection.execute(f"SELECT MAX(date) FROM stock_daily WHERE date<=? AND code IN ({_marks(codes)})",(_iso(research_date),*codes)).fetchone()[0]
    return _parse_db_date(value) if value else None

def _is_complete(connection,theme,day,codes)->bool:
    marks=_marks(codes)
    stocks=connection.execute(f"SELECT code,close FROM stock_daily WHERE date=? AND code IN ({marks})",(day,*codes)).fetchall()
    scores=connection.execute(f"SELECT code,final_score FROM stock_scores WHERE theme=? AND date=? AND code IN ({marks})",(theme,day,*codes)).fetchall()
    market=connection.execute(f"SELECT {','.join(INDEX_COLUMNS)} FROM market_status WHERE date=?",(day,)).fetchone()
    index=connection.execute("SELECT index_value FROM theme_index WHERE theme=? AND date=?",(theme,day)).fetchone()
    return (len({r['code'] for r in stocks if _finite(r['close'])})==len(codes)
        and len({r['code'] for r in scores if _finite(r['final_score'])})==len(codes)
        and market is not None and all(_finite(market[c]) for c in INDEX_COLUMNS)
        and index is not None and _finite(index['index_value']))

def resolve_latest_complete_date(db_path:str|Path,theme:str,configured_codes,as_of_date:date|None=None)->date|None:
    codes=tuple(configured_codes)
    if not codes:return None
    upper=_iso(as_of_date or date.today())
    with closing(open_evidence_connection(db_path)) as connection:
        rows=connection.execute("SELECT DISTINCT date FROM stock_scores WHERE theme=? AND date<=? ORDER BY date DESC",(theme,upper)).fetchall()
        for row in rows:
            if _is_complete(connection,theme,row['date'],codes):return _parse_db_date(row['date'])
    return None

def has_any_evidence(db_path:str|Path,theme:str,research_date:date,configured_codes)->bool:
    codes=tuple(configured_codes)
    if not codes:return False
    marks=_marks(codes); day=_iso(research_date)
    with closing(open_evidence_connection(db_path)) as connection:
        return any((
            connection.execute(f"SELECT 1 FROM stock_daily WHERE date=? AND code IN ({marks}) LIMIT 1",(day,*codes)).fetchone(),
            connection.execute(f"SELECT 1 FROM stock_scores WHERE theme=? AND date=? AND code IN ({marks}) LIMIT 1",(theme,day,*codes)).fetchone(),
            connection.execute("SELECT 1 FROM market_status WHERE date=? LIMIT 1",(day,)).fetchone(),
            connection.execute("SELECT 1 FROM theme_index WHERE theme=? AND date=? LIMIT 1",(theme,day)).fetchone(),
            connection.execute("SELECT 1 FROM theme_strength WHERE theme=? AND date=? LIMIT 1",(theme,day)).fetchone(),
            connection.execute("SELECT 1 FROM label_strength WHERE theme=? AND date=? LIMIT 1",(theme,day)).fetchone(),
            connection.execute("SELECT 1 FROM signals WHERE theme=? AND date=? LIMIT 1",(theme,day)).fetchone(),
        ))

def query_available_dates(db_path:str|Path,theme:str,configured_codes,limit:int=10)->list[date]:
    codes=tuple(configured_codes)
    if not codes or limit<1:return []
    marks=_marks(codes)
    sql=f"""
      SELECT DISTINCT date FROM (
        SELECT date FROM stock_daily WHERE code IN ({marks})
        UNION ALL SELECT date FROM stock_scores WHERE theme=? AND code IN ({marks})
        UNION ALL SELECT date FROM market_status
        UNION ALL SELECT date FROM theme_index WHERE theme=?
        UNION ALL SELECT date FROM theme_strength WHERE theme=?
        UNION ALL SELECT date FROM label_strength WHERE theme=?
        UNION ALL SELECT date FROM signals WHERE theme=?
      ) ORDER BY date DESC LIMIT ?
    """
    params=(*codes,theme,*codes,theme,theme,theme,theme,limit)
    with closing(open_evidence_connection(db_path)) as connection:
        rows=connection.execute(sql,params).fetchall()
    return [_parse_db_date(row[0]) for row in rows]

def describe_snapshot(db_path:str|Path,theme:str,research_date:date,configured_codes)->dict:
    """Return only Batch 1 exact-date/as-of facts; no aggregation semantics."""
    codes=tuple(configured_codes); day=_iso(research_date); marks=_marks(codes)
    with closing(open_evidence_connection(db_path)) as connection:
        stocks=[dict(row) for row in connection.execute(f"SELECT code,close FROM stock_daily WHERE date=? AND code IN ({marks}) ORDER BY code",(day,*codes))]
        scores=[dict(row) for row in connection.execute(f"SELECT code,final_score FROM stock_scores WHERE theme=? AND date=? AND code IN ({marks}) ORDER BY code",(theme,day,*codes))]
        market=connection.execute(f"SELECT {','.join(INDEX_COLUMNS)} FROM market_status WHERE date=?",(day,)).fetchone()
        theme_index=connection.execute("SELECT index_value FROM theme_index WHERE theme=? AND date=?",(theme,day)).fetchone()
        latest=connection.execute(f"SELECT MAX(date) FROM stock_daily WHERE date<=? AND code IN ({marks})",(day,*codes)).fetchone()[0]
    return {"research_date":day,"latest_data_date":latest,"stock_rows":stocks,"score_rows":scores,"market_indices":dict(market) if market else None,"theme_index":theme_index[0] if theme_index else None}
