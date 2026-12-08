import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef } from "react";

import type { DraftLineupEntry, LogSource, ReviewDraft } from "./draft";

// A night someone filled in before they had an account: kept on the device
// while they sign up (which leaves the log tab, and can mean the app being
// closed to fetch an email code), then posted once they're in.
export type PendingLog = {
  draft: ReviewDraft;
  lineup: DraftLineupEntry[];
  source?: LogSource;
  savedAt: number;
};

const STORAGE_KEY = "pending-log";
// Older than this and it's dropped rather than posted out of the blue.
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function savePendingLog(log: Omit<PendingLog, "savedAt">) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...log, savedAt: Date.now() }));
  } catch {
    // Not kept: they fill it in again after signing up.
  }
}

async function readPendingLog(): Promise<PendingLog | undefined> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    const log = JSON.parse(raw) as PendingLog;
    if (Date.now() - log.savedAt > MAX_AGE_MS) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return undefined;
    }
    return log;
  } catch {
    return undefined;
  }
}

export async function hasPendingLog() {
  return !!(await readPendingLog());
}

/** The pending night, if there is one, removed from storage so it's only
 * posted once. */
export async function takePendingLog() {
  const log = await readPendingLog();
  if (log) await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  return log;
}

/** Back from signing up with a night filled in before: once `ready` (signed
 * in and set up), hands the kept night to `restore` to put back on the form,
 * then calls `submit` once the form shows it, posting it as they'd already
 * asked. The returned ref stays true until the form closes, so the form
 * opening for it isn't counted as a new log started. */
export function usePendingLogResume({
  ready,
  formOpen,
  draft,
  restore,
  submit,
}: {
  ready: boolean;
  formOpen: boolean;
  draft: unknown;
  restore: (log: PendingLog) => void;
  submit: () => void;
}) {
  const resuming = useRef(false);
  const postWhenOpen = useRef(false);
  // The latest callbacks, so the effects below don't rerun when they change
  // and the post uses the restored draft.
  const latest = useRef({ restore, submit });
  useEffect(() => {
    latest.current = { restore, submit };
  });

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void takePendingLog().then((log) => {
      if (cancelled || !log) return;
      resuming.current = true;
      postWhenOpen.current = true;
      latest.current.restore(log);
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  // Runs again when the restored draft lands, if the form was already open.
  useEffect(() => {
    if (!formOpen) {
      // Posted (or closed): whatever opens the form next is a new log.
      resuming.current = false;
      return;
    }
    if (!postWhenOpen.current) return;
    postWhenOpen.current = false;
    latest.current.submit();
  }, [formOpen, draft]);

  return resuming;
}
