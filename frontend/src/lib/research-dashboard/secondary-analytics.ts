import type { ExactPricePoint } from '../research-evidence/price-presentation';

export type RelativePoint = Readonly<{ date: string; stock: number; theme: number | null }>;
export function projectSecondaryAnalytics(input: readonly ExactPricePoint[], date: string) {
  const eligible = input.filter(p => p.date <= date).slice().sort((a,b) => a.date.localeCompare(b.date));
  const valid = new Set(eligible.map(p=>p.date)).size === eligible.length
    && eligible.every(p => [p.close,p.high,p.low].every(v=>Number.isFinite(v)&&v>0) && p.low<=p.close && p.close<=p.high && p.sourceRefs.length>0);
  const points = valid ? eligible.slice(-60) : [];
  const latest = points.at(-1);
  const exact = latest?.date === date;
  const full = exact && points.length === 60;
  const low = full ? Math.min(...points.map(p=>p.low)) : null;
  const high = full ? Math.max(...points.map(p=>p.high)) : null;
  const activity = points.slice(-20);
  const activityComplete = exact && activity.length === 20 && activity.every(p=>p.amount!==null && Number.isFinite(p.amount) && p.amount>=0);
  const mean = activityComplete ? activity.reduce((sum,p)=>sum+p.amount!,0)/20 : null;
  return {
    observations: points.length, date: latest?.date ?? null,
    position: latest && low!==null && high!==null && high>low ? (latest.close-low)/(high-low) : null,
    distanceFromHigh: latest && high!==null ? latest.close/high-1 : null,
    activityMean: mean,
    activityRatio: latest?.amount!==null && latest?.amount!==undefined && mean!==null && mean>0 ? latest.amount/mean : null,
    stock: points.map(p=>({date:p.date,value:p.close/points[0]!.close*100})),
  };
}

/** Research-theme index is an observed equal-weight research index, not an investable return. */
export function projectSecondaryRelative(stock: readonly {date:string;value:number}[], theme: readonly {date:string;value:number}[], date: string): RelativePoint[] {
  if(stock.some(p=>!Number.isFinite(p.value)||p.value<=0||p.date>date) || new Set(stock.map(p=>p.date)).size!==stock.length)return [];
  const eligible=theme.filter(p=>p.date<=date);
  if(new Set(eligible.map(p=>p.date)).size!==eligible.length || eligible.some(p=>!Number.isFinite(p.value)||p.value<=0))
    return stock.map(p=>({date:p.date,stock:p.value,theme:null}));
  const byDate=new Map(eligible.map(p=>[p.date,p.value]));
  const common=stock.filter(p=>byDate.has(p.date));
  if(common.length<2)return stock.map(p=>({date:p.date,stock:p.value,theme:null}));
  const first=common[0]!;
  return common.map(p=>({date:p.date,stock:p.value/first.value*100,theme:byDate.get(p.date)!/byDate.get(first.date)!*100}));
}
