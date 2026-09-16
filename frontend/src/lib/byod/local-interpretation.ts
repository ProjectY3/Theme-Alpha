import type {LocalDateFacts,LocalAnalyticsSource,LocalFact} from './local-analytics-contract';
import type {LocalFactorDetail} from './local-contract';

type Locale='zh'|'en';
type Grounding={reference:string;date:string;value:number|null;unit:string;quality:LocalFact['quality'];available:boolean;reasons:readonly string[];sourceRefs:readonly string[]};
export type LocalStatement={id:string;mode:'RULE_BASED';method:'structured-facts.v1';date:string;text:string;inputs:readonly Grounding[]};
const statement=(id:string,date:string,text:string,inputs:readonly Grounding[]):LocalStatement=>({id,mode:'RULE_BASED',method:'structured-facts.v1',date,text,inputs});
/** Display only: scientific notation preserves nonzero finite tails without signed zero. */
function number(value:number){return value===0?'0.00':Math.abs(value)>=1e7||Math.abs(value)<.005?value.toExponential(5):value.toFixed(2);}
function missing(fact:{reasons:readonly string[]},zh:boolean){
 const labels:Record<string,readonly [string,string]>={EXACT_DATE_MISSING:['所选日无观测','no selected-date observation'],EXACT_COMMON_DATE_MISSING:['所选日无共同观测','no selected-date common observation'],FLAT_RANGE:['区间高低相同','flat observed range'],ZERO_MEDIAN:['成交额中位数为零','zero amount median'],MISSING_AMOUNT:['成交额缺失','amount missing'],INSUFFICIENT_OBSERVATIONS:['观测不足','insufficient observations'],NUMERIC_RANGE:['数值范围不可用','numeric range unavailable'],NO_OBSERVATIONS:['无观测','no observations'],NO_THEME_OBSERVATIONS:['无主题观测','no theme observations'],UNKNOWN_THEME:['主题未接入','theme not connected'],INSUFFICIENT_PAIR_INTERSECTION:['共同观测不足','insufficient common observations']};
 const reason=fact.reasons.find(r=>labels[r]);return (zh?'未接入':'NOT_CONNECTED')+(reason?` (${labels[reason][zh?0:1]})`:'');
}
function factInput(fact:LocalFact,date:string,reference:string,source:LocalAnalyticsSource):Grounding{return {reference,date,value:fact.value,unit:fact.unit,quality:fact.quality,available:fact.available,reasons:[...fact.reasons],sourceRefs:[fact.source_ref,source.source_id]};}

export function localFactInterpretation(facts:LocalDateFacts,source:LocalAnalyticsSource,theme:{id:string;name:string},locale:Locale):LocalStatement[]{
 const zh=locale==='zh',p=facts.position.position_60,a=facts.activity.ratio,r=facts.relative.current_theme_gap;
 const position=p.available?`${number(p.value!*100)}%`:missing(p,zh),activity=a.available?`${number(a.value!)}×`:missing(a,zh);
 const gap=r.available?`${r.value!>0?'+':''}${number(r.value!)}`:missing(r,zh);
 const first=zh?`${facts.date}：60条观测区间位置 ${position}；成交额相对前20条观测中位数（不含所选日）为 ${activity}。`:`${facts.date}: position in the 60-observation range is ${position}; amount relative to the prior 20-observation median excluding this date is ${activity}.`;
 const second=r.available?(zh?`滚动共同基期 ${facts.relative.base_date} 下，个股减所提供研究主题 ${theme.name} 为 ${gap} 指数点，非收益。`:`On rolling common base ${facts.relative.base_date}, stock minus supplied research theme ${theme.name} is ${gap} index points, not return.`):(zh?`${facts.date} 对所提供研究主题 ${theme.name} 的滚动指数点差：${gap}。`:`${facts.date} rolling index-point gap against supplied research theme ${theme.name}: ${gap}.`);
 return [statement('position-activity',facts.date,first,[factInput(p,facts.date,'position.position_60',source),factInput(a,facts.date,'activity.ratio',source)]),
  statement('rolling-theme-gap',facts.date,second,[factInput(r,facts.date,'relative.current_theme_gap',source)]),
  statement('theme-market-unavailable',facts.date,zh?'主题相对市场的判断未提供。':'A theme-versus-market assessment is not supplied.',[{reference:`theme:${theme.id}:market-assessment`,date:facts.date,value:null,unit:'NOT_APPLICABLE',quality:'NOT_CONNECTED',available:false,reasons:['ASSESSMENT_NOT_SUPPLIED'],sourceRefs:[]}])];
}

export function localPairInterpretation(detail:LocalFactorDetail,names:{stockA:string;stockB:string},locale:Locale):LocalStatement[]{
 const zh=locale==='zh',d=detail.factors.D,sources=detail.sources.map(s=>s.source_id);
 const input=(reference:string,value:number|null,unit:string,quality=detail.quality,available=value!==null,reasons:readonly string[]=detail.reasons):Grounding=>({reference:`${detail.id}:${reference}`,date:detail.as_of,value,unit,quality,available,reasons:[...reasons],sourceRefs:[...sources]});
 const score=detail.normalized_score===null?missing(detail,zh):number(detail.normalized_score);
 return [statement('pair-score-coverage',detail.as_of,zh?`研究日 ${detail.as_of}，${names.stockA} 与 ${names.stockB} 的关联分为 ${score}，可用因子权重覆盖 ${detail.coverage_percent}%。`:`On research date ${detail.as_of}, ${names.stockA} and ${names.stockB} have relationship score ${score}, with ${detail.coverage_percent}% available factor weight coverage.`,[input('normalized_score',detail.normalized_score,'FRACTION'),input('coverage_percent',detail.coverage_percent,'PERCENT')]),
  statement('pair-limitations',detail.as_of,zh?'业务 / 产业链因子未接入，其权重不纳入分母而非零分；联动不代表因果。':'Business / supply-chain factor is NOT_CONNECTED; its weight is excluded from the denominator, not zero; co-movement is not causality.',[input('factors.D',d.value,d.unit,d.quality,d.available,d.reasons)])];
}
