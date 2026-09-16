import type {ProviderHomepage} from '../../lib/byod/provider-contract';
import {providerSubjectUrl, type ProviderRoute} from '../../lib/byod/provider-route';

export type GraphNavigation = Readonly<{
  pending?: boolean;
  destinations: ReadonlyMap<string, string>;
  open: (href: string, nodeId: string) => void;
}>;

/** Only identities owned by both the current graph and the configured catalog can open. */
export function buildGraphStockDestinations(dto: ProviderHomepage, route: ProviderRoute): ReadonlyMap<string, string> {
  const supported = new Set(dto.stocks.filter(stock => stock.available).map(stock => stock.code));
  return new Map((dto.graph?.nodes ?? []).flatMap(node =>
    node.type === 'STOCK' && /^\d{6}$/.test(node.entity_id) && supported.has(node.entity_id)
      ? [[node.id, providerSubjectUrl(route, node.entity_id, {inspect: null})] as const] : []));
}

/** Transient activation state, independent of hover, native focus, and the force center. */
export function createGraphActivation(focus: (id: string) => void, open?: (id: string) => void) {
  let modality = 'mouse', armed: string | null = null, opened: string | null = null;
  let mouseOrigin: {id: string; x: number; y: number} | null = null;
  let backgroundBlur = false;
  let suppressKeyboardClick = false;
  function samePoint(point?: {x: number; y: number}) {
    return !!mouseOrigin && !!point && Number.isFinite(point.x) && Number.isFinite(point.y)
      && Math.hypot(point.x - mouseOrigin.x, point.y - mouseOrigin.y) <= 4;
  }
  function inspect(id: string) { focus(id); }
  function navigate(id: string, eligible: boolean) {
    if (!eligible || !open || opened === id) return;
    opened = id;
    open(id);
  }
  function changeModality(next: string) {
    if (next !== modality) { armed = null; mouseOrigin = null; backgroundBlur = false; }
    modality = next;
  }
  return {
    reset() { armed = null; opened = null; mouseOrigin = null; backgroundBlur = false; modality = 'mouse'; suppressKeyboardClick = false; },
    leave(fromBlur = false) {
      armed = null;
      if (!fromBlur || !backgroundBlur) mouseOrigin = null;
      backgroundBlur = false;
    },
    pointer(type: string, point?: {x: number; y: number}) {
      changeModality(type || 'mouse'); suppressKeyboardClick = false;
      backgroundBlur = modality === 'mouse' && samePoint(point);
    },
    backgroundPointer(type: string, point: {x: number; y: number}) {
      changeModality(type || 'mouse');
      backgroundBlur = modality === 'mouse' && samePoint(point);
    },
    click(id: string, eligible: boolean, detail: number, point?: {x: number; y: number}, trusted = false) {
      if (detail === 0 && suppressKeyboardClick) return;
      if (modality === 'mouse') {
        // Native click2 belongs to click1 even if immediate recenter replaced its
        // geometry with another node. Do not inspect the replacement either.
        if (detail === 2 && trusted && samePoint(point)) return;
        if (detail === 1) mouseOrigin = eligible && trusted && point && Number.isFinite(point.x) && Number.isFinite(point.y) ? {id, ...point} : null;
        else if (mouseOrigin?.id !== id) mouseOrigin = null;
      }
      inspect(id);
      if (modality === 'touch' || modality === 'pen') {
        if (armed === id) navigate(id, eligible);
        armed = id;
      } else armed = null;
    },
    doubleClick(id: string, eligible: boolean, gesture?: {x: number; y: number; detail: number; trusted: boolean; eligible: (id: string) => boolean}) {
      if (modality !== 'mouse') return;
      if (gesture) {
        const origin = gesture.trusted && gesture.detail === 2 && samePoint(gesture) ? mouseOrigin : null;
        mouseOrigin = null; backgroundBlur = false;
        if (!origin) return;
        inspect(origin.id);
        navigate(origin.id, gesture.eligible(origin.id));
        return;
      }
      mouseOrigin = null;
      backgroundBlur = false;
      inspect(id);
      navigate(id, eligible);
    },
    backgroundClick(detail: number) {
      // Only the second click in the browser's native gesture may continue it.
      if (detail !== 2) mouseOrigin = null;
      backgroundBlur = false;
    },
    backgroundDoubleClick(point: {x: number; y: number}, detail: number, trusted: boolean, eligible: (id: string) => boolean) {
      const origin = mouseOrigin;
      mouseOrigin = null;
      backgroundBlur = false;
      // Immediate recentering can vacate the original hit target (especially RM).
      // Keep synchronous inspection; bind continuation to the same native point.
      if (modality !== 'mouse' || !trusted || detail !== 2 || !origin
        || !Number.isFinite(point.x) || !Number.isFinite(point.y)
        || Math.hypot(point.x - origin.x, point.y - origin.y) > 4) return;
      navigate(origin.id, eligible(origin.id));
    },
    key(id: string, eligible: boolean, key: string, repeat: boolean): boolean {
      if (key !== 'Enter' && key !== ' ') return false;
      mouseOrigin = null; backgroundBlur = false;
      suppressKeyboardClick = true;
      if (repeat) return true;
      changeModality('keyboard');
      inspect(id);
      if (key === 'Enter' && armed === id) navigate(id, eligible);
      armed = id;
      return true;
    },
  };
}
