import type { RelativePoint } from './secondary-analytics';
export type InspectionSelection = {key:string;date:string}|null;
export function validInspectionPoints(points:readonly RelativePoint[]):RelativePoint[]{
 const dates=new Set<string>();
 return points.filter(p=>{const time=Date.parse(p.date);const valid=/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===p.date&&Number.isFinite(p.stock)&&p.stock>0&&(p.theme===null||(Number.isFinite(p.theme)&&p.theme>0))&&!dates.has(p.date);dates.add(p.date);return valid;});
}
export function resolveInspection(points:readonly RelativePoint[],selection:InspectionSelection,key:string){const valid=validInspectionPoints(points);return (selection?.key===key?valid.find(p=>p.date===selection.date):null)??valid.at(-1)??null;}
export function nearestInspection(points:readonly RelativePoint[],fraction:number){
 if(!points.length)return null;const first=Date.parse(points[0]!.date),last=Date.parse(points.at(-1)!.date),target=first+Math.max(0,Math.min(1,fraction))*(last-first);
 return points.reduce((nearest,p)=>Math.abs(Date.parse(p.date)-target)<Math.abs(Date.parse(nearest.date)-target)?p:nearest);
}
export function isInspectionTap(start:{x:number;y:number}|null,end:{x:number;y:number}){return !!start&&Math.hypot(end.x-start.x,end.y-start.y)<=8;}
export function keyboardInspection(points:readonly RelativePoint[],selected:RelativePoint|null,key:string){
 if(!points.length)return null;const index=Math.max(0,points.findIndex(p=>p.date===selected?.date));
 return points[key==='Home'?0:key==='End'?points.length-1:Math.max(0,Math.min(points.length-1,index+(key==='ArrowLeft'?-1:key==='ArrowRight'?1:0)))]!;
}
export function inspectionSummary(selected:RelativePoint|null,metrics:{date:string|null;position:number|null;activityRatio:number|null}){
 if(!selected)return null;const exact=selected.date===metrics.date;
 return {date:selected.date,stock:selected.stock,theme:selected.theme,gap:selected.theme===null?null:selected.stock-selected.theme,position:exact?metrics.position:null,activityRatio:exact?metrics.activityRatio:null};
}
export function inspectionGeometry(width:number,pointX:number){return {width,height:370,left:56,right:width-12,plotTop:116,plotBottom:324,tooltipBottom:96,tooltipWidth:Math.max(0,width-16),dateBadgeX:Math.max(0,Math.min(width-100,pointX-50))};}

/** Only badge centers are displaced; true point/guide coordinates remain untouched. */
export function dualInspectionBadges(stockY:number,themeY:number|null,top:number,bottom:number){
 const clamp=(value:number)=>Math.max(top+12,Math.min(bottom-12,value));
 let stock=clamp(stockY),theme=themeY===null?null:clamp(themeY);
 if(theme!==null&&Math.abs(stock-theme)<28){
  const upper=Math.max(top+12,Math.min(bottom-40,(stock+theme)/2-14));
  if(stockY<=themeY!){stock=upper;theme=upper+28;}else{theme=upper;stock=upper+28;}
 }
 return {stock:{trueY:stockY,badgeY:stock},theme:themeY===null?null:{trueY:themeY,badgeY:theme!}};
}

/** Local two/three-series badge packing; never alters true guide coordinates. */
export function localInspectionBadges(ys:readonly number[],top:number,bottom:number){
 const ordered=ys.map((trueY,index)=>({trueY,index,badgeY:Math.max(top+12,Math.min(bottom-12,trueY))})).sort((a,b)=>a.trueY-b.trueY||a.index-b.index);
 for(let i=1;i<ordered.length;i++)ordered[i].badgeY=Math.max(ordered[i].badgeY,ordered[i-1].badgeY+28);
 if(ordered.length){ordered[ordered.length-1].badgeY=Math.min(bottom-12,ordered.at(-1)!.badgeY);
  for(let i=ordered.length-2;i>=0;i--)ordered[i].badgeY=Math.min(ordered[i].badgeY,ordered[i+1].badgeY-28);}
 return ordered.sort((a,b)=>a.index-b.index).map(({trueY,badgeY})=>({trueY,badgeY}));
}

/** Prefer a lateral placement; only use free space above the plot when neither side fits. */
export function placeInspectionTooltip(chartWidth:number,chartHeight:number,x:number,ys:readonly number[],measuredWidth:number,measuredHeight:number,plotTop=116){
 // Reserve the52px Y-badge column plus4px separation, including displaced badges.
 const width=Math.min(measuredWidth,chartWidth-72),height=Math.min(measuredHeight,chartHeight-8);
 const clampX=(left:number)=>Math.max(56,Math.min(chartWidth-width-8,left));
 const clampY=(top:number)=>Math.max(4,Math.min(chartHeight-height-4,top));
 const right=x+14,left=x-width-14,preferLeft=x>chartWidth/2;
 const side=preferLeft?(left>=56?left:right+width<=chartWidth-8?right:clampX(left)):(right+width<=chartWidth-8?right:left>=56?left:clampX(right));
 let top=clampY((Math.min(...ys)+Math.max(...ys))/2-height/2);
 const covers=(y:number)=>x>=side-6&&x<=side+width+6&&y>=top-6&&y<=top+height+6;
 if(ys.some(covers))top=clampY(Math.min(...ys)-height-14);
 if(ys.some(covers))top=clampY(Math.max(...ys)+14);
 // The existing free band is above every rendered segment, not merely the active points.
 // Keep date-derived horizontal side placement while leaving the entire trend unobscured.
 if(height+16<=plotTop)top=plotTop-height-12;
 return {left:side,top,width,height};
}
