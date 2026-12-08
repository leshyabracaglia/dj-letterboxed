import { useEffect, useRef } from "react";

// Tapping the tab you're already on (the phone tab bar, or the web navbar's
// link to the page you're on) tells that screen, which scrolls to the top and
// refreshes. Keyed by the tab's route name ("feed").
const listeners = new Map<string, Set<() => void>>();

export function emitTabReselect(tab: string) {
  listeners.get(tab)?.forEach((listener) => listener());
}

export function useTabReselect(tab: string, onReselect: () => void) {
  const latest = useRef(onReselect);
  useEffect(() => {
    latest.current = onReselect;
  });
  useEffect(() => {
    const set = listeners.get(tab) ?? new Set();
    listeners.set(tab, set);
    const listener = () => latest.current();
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }, [tab]);
}
