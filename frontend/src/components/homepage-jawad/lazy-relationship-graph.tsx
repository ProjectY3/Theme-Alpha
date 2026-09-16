"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import type { RelationshipGraphPresentation } from "@/lib/research-dashboard/relationship-graph";
import styles from "./jawad-homepage.module.css";
import type { GraphNavigation } from './relationship-graph-activation';
import type { GraphRestoreContext } from '@/lib/byod/provider-graph-history';

type LazyRelationshipGraphProps = Readonly<{
  locale: HomepageLocale;
  presentation?: RelationshipGraphPresentation;
  navigation?: GraphNavigation;
  restoreContext?: GraphRestoreContext | null;
  onInteractionChange?: (edgeId: string | null) => void;
  factorDock?: (disclaimer: ReactNode) => ReactNode;
}>;
type LoadedRelationshipGraph = ComponentType<Omit<LazyRelationshipGraphProps, 'factorDock'> & {
  inspectionFooter?: LazyRelationshipGraphProps['factorDock'];
}>;

function isRelationshipHash(hash: string) {
  return hash === "#research-subjects" || hash === "#signals";
}

export function LazyRelationshipGraph({ locale, presentation, navigation, onInteractionChange, factorDock, restoreContext }: LazyRelationshipGraphProps) {
  const activationRef = useRef<HTMLDivElement>(null);
  const [Graph, setGraph] = useState<LoadedRelationshipGraph | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestedRef = useRef(false);
  const activate = useCallback(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    setLoadFailed(false);
    void import("./relationship-graph").then((module) => {
      setGraph(() => module.RelationshipGraph);
    }).catch(() => {
      requestedRef.current = false;
      setLoadFailed(true);
    });
  }, []);

  useEffect(() => {
    const target = activationRef.current;
    if (!target) return;
    const onHashChange = () => {
      if (isRelationshipHash(window.location.hash)) activate();
    };
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) activate();
      },
      { rootMargin: "75% 0px 75% 0px", threshold: 0 },
    );
    observer.observe(target);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      observer.disconnect();
    };
  }, [activate]);

  return (
    <div
      ref={activationRef}
      className={styles.relationshipGraphZone}
      data-relationship-graph-zone
      data-relationship-graph-activated={Graph ? "true" : "false"}
    >
      {Graph ? <Graph locale={locale} presentation={presentation} navigation={navigation} onInteractionChange={onInteractionChange} inspectionFooter={factorDock} restoreContext={restoreContext} /> : null}
      {loadFailed ? (
        <div role="alert">
          <p>{locale === "zh" ? "关系图谱暂时无法加载。" : "Relationship graph is temporarily unavailable."}</p>
          <button type="button" className={styles.relationshipGraphBack} onClick={activate}>
            {locale === "zh" ? "重试" : "Retry"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
