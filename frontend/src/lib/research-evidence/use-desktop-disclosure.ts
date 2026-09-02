"use client";
import { useSyncExternalStore } from "react";
const query = "(min-width: 768px)";
const subscribe = (notify: () => void) => { const media = window.matchMedia(query); media.addEventListener("change", notify); return () => media.removeEventListener("change", notify); };
const snapshot = () => window.matchMedia(query).matches;
export function useDesktopDisclosure() { return useSyncExternalStore(subscribe, snapshot, () => false); }
