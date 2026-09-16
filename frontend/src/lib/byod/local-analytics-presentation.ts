import type {LocalWorkspace} from './local-contract';
import type {LocalDateFacts,LocalAnalyticsSource,LocalFact} from './local-analytics-contract';

export type LocalIntelligence={mode:'LOCAL';facts:LocalDateFacts;source:LocalAnalyticsSource;theme:{id:string;name:string}};
export function selectLocalAnalytics(dto:LocalWorkspace,inspect:string|string[]|null){
 const a=dto.analytics,request=a.requested_facts;
 const requested=request.kind==='missing-date'?request.facts:a.price_date_facts.find(f=>f.date===request.date)!;
 const pinned=typeof inspect==='string'?a.price_date_facts.find(f=>f.date===inspect):undefined;
 return {facts:pinned??requested,source:a.sources[0],pinned:!!pinned,invalidInspect:inspect!==null&&!pinned};
}
export function localFactValue(fact:LocalFact):string {
 if(fact.value===null)return '—';
 if(fact.unit==='FRACTION'||fact.unit==='FRACTION_OF_RANGE'){
  if(Math.abs(fact.value)>Number.MAX_VALUE/100){
   const [mantissa,exponent]=fact.value.toExponential(2).split('e');
   return `${mantissa}e+${Number(exponent)+2}%`;
  }
  return `${(fact.value*100).toFixed(2)}%`;
 }
 if(fact.unit==='RATIO')return `${fact.value.toFixed(2)}×`;
 return fact.value.toFixed(2);
}
