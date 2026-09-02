import type{EvidenceWorkspace,FactorEvidence}from"./contract";
export const formatNumber=(value:number|null,digits=2)=>value===null?"—":value.toFixed(digits);
export function formatFactorDisplay(factor:FactorEvidence){if(factor.calculation_state==="NEUTRAL_FALLBACK")return{label:"Unavailable / Neutral Fallback",displayScore:null,audit:`Effective ${formatNumber(factor.effective_score)} · contribution ${formatNumber(factor.contribution)}`};return{label:factor.availability==="AVAILABLE"?"Available":factor.availability.replaceAll("_"," "),displayScore:factor.display_score,audit:null}}
export const researchStateLabel=(state:string)=>({COMPLETE:"Complete evidence",CONSTRAINED:"Constrained evidence",INSUFFICIENT:"Insufficient evidence"}[state]??state);

type SummaryItem=EvidenceWorkspace["selected_company"]["evidence_summary"][number];
export function projectPrimaryEvidenceSummary(items:SummaryItem[]){return{support:items.find(item=>item.category==="SUPPORT")??null,constraint:items.find(item=>item.category==="CONSTRAINT"||item.category==="DATA_GAP")??null};}
