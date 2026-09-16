import type {LocalWorkspace} from './local-contract';
import type {LocalDateFacts} from './local-analytics-contract';

export function localRelativeView(dto:LocalWorkspace){
 const plot=dto.relative_plot;
 return {identity:JSON.stringify([dto.dataset_id,dto.revision,dto.subject.code,dto.theme.id,dto.benchmark_id,dto.as_of,plot.date_basis_version,plot.base_date]),
  points:plot.points,plot,source:dto.analytics.sources[0],stockName:dto.subject.name,themeName:dto.theme.name,
  factsByDate:new Map<string,LocalDateFacts>([...dto.analytics.price_date_facts,...plot.extra_date_facts].map(f=>[f.date,f]))};
}
export type LocalRelativeView=ReturnType<typeof localRelativeView>;
export function selectLocalRelative(view:LocalRelativeView,selection:{key:string;date:string}|null){
 const point=(selection?.key===view.identity?view.points.find(p=>p.date===selection.date):null)??view.points.at(-1);
 return point?{point,facts:view.factsByDate.get(point.date)!}:null;
}
/** Coordinates only: normalize before padding to avoid finite-value overflow. */
export function localRelativeScale(values:readonly number[],top:number,bottom:number){
 const scale=Math.max(100,...values),min=Math.min(100,...values)/scale,max=Math.max(100,...values)/scale;
 const pad=Math.max(2/scale,(max-min)*.12),low=min-pad,high=max+pad;
 return {y:(value:number)=>bottom-(value/scale-low)/(high-low)*(bottom-top),
  ticks:[low,(low+high)/2,high].map(v=>({y:bottom-(v-low)/(high-low)*(bottom-top),value:v*scale})).filter(t=>Number.isFinite(t.value))};
}
export function localIndexValue(value:number,compact=false):string{
 if(compact&&(Math.abs(value)>=1e5||(value!==0&&Math.abs(value)<.01)))return value.toExponential(1);
 return Math.abs(value)>=1e7?value.toExponential(5):value.toFixed(2);
}
