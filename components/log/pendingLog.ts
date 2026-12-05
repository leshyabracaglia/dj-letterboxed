import AsyncStorage from "@react-native-async-storage/async-storage";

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
