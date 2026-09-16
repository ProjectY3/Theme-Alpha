import type{EvidenceErrorDetail,EvidenceWorkspace,LegalEmpty}from"./contract";
export type EvidenceRequestState={kind:"idle"}|{kind:"loading";requestId:number}|{kind:"data";requestId:number;workspace:EvidenceWorkspace}|{kind:"empty";requestId:number;empty:LegalEmpty}|{kind:"error";requestId:number;status:number;error:EvidenceErrorDetail;canRetry:boolean};
export type EvidenceRequestEvent={type:"start";requestId:number}|{type:"resolveData";requestId:number;workspace:EvidenceWorkspace}|{type:"resolveEmpty";requestId:number;empty:LegalEmpty}|{type:"reject";requestId:number;status:number;error:EvidenceErrorDetail}|{type:"abort";requestId:number};
export const initialEvidenceRequestState:EvidenceRequestState={kind:"idle"};
export function reduceEvidenceRequest(state:EvidenceRequestState,event:EvidenceRequestEvent):EvidenceRequestState{if(event.type==="start")return{kind:"loading",requestId:event.requestId};if(state.kind!=="loading"||state.requestId!==event.requestId)return state;if(event.type==="resolveData")return{kind:"data",requestId:event.requestId,workspace:event.workspace};if(event.type==="resolveEmpty")return{kind:"empty",requestId:event.requestId,empty:event.empty};if(event.type==="reject")return{kind:"error",requestId:event.requestId,status:event.status,error:event.error,canRetry:event.error.retryable||event.status===0};return initialEvidenceRequestState}
export interface AbortHandle{abort:()=>void}
export interface EvidenceRequestLifecycle{requestId:number;controller:AbortHandle|null}
export const initialRequestLifecycle:EvidenceRequestLifecycle={requestId:0,controller:null};
export function beginEvidenceRequest(current:EvidenceRequestLifecycle,requestId:number,controller:AbortHandle):EvidenceRequestLifecycle{current.controller?.abort();return{requestId,controller}}
export function cancelEvidenceRequest(current:EvidenceRequestLifecycle):EvidenceRequestLifecycle{current.controller?.abort();return{requestId:current.requestId,controller:null}}
export function focusTargetForState(state:Pick<EvidenceRequestState,"kind">&{canRetry?:boolean}){if(state.kind==="data")return"research-workspace-heading";if(state.kind==="empty")return"request-empty-heading";if(state.kind==="error")return state.canRetry===false?"request-error-heading":"retry-evidence-button";return null}

export function shouldApplyRequestSuccessFocus(
  activeTagName: string | null,
  hasOwnedHashTarget: boolean,
) {
  if (hasOwnedHashTarget) return true;
  return activeTagName === null || activeTagName === "BODY" || activeTagName === "HTML";
}

export function shouldScheduleRequestStateFocus(
  hasOwnedHashTarget: boolean,
  stateTarget: string | null,
) {
  return hasOwnedHashTarget || stateTarget !== null;
}

export function resolveHomepageRequestFocusIntent({
  hasOwnedHashTarget,
  stateTarget,
  retryFocusRequested,
}: {
  hasOwnedHashTarget: boolean;
  stateTarget: string | null;
  retryFocusRequested: boolean;
}) {
  const isInitialSuccess = stateTarget === "research-workspace-heading"
    && !hasOwnedHashTarget
    && !retryFocusRequested;
  return {
    shouldSchedule: (hasOwnedHashTarget || stateTarget !== null) && !isInitialSuccess,
    consumeRetryFocus: retryFocusRequested && stateTarget !== null,
  };
}
