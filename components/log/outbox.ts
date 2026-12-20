import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { track } from "@/lib/analytics";
import { ApiError, useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import { useCurrentUser } from "@/lib/auth";
import { isOfflineError, useIsOnline } from "@/lib/offline";
import { needsOnboarding } from "@/lib/user";

import type { DraftLineupEntry, LogSource, ReviewDraft } from "./draft";
import { serializeDraft } from "./savedDrafts";
import { useLogNight } from "./useLogNight";

// Nights posted with no signal (in the club, on the way home): kept on the
// phone, per account, and posted by useOutboxSender once there's a
// connection again. One the server turns down (a typo it can't take, say)
// goes back to the poster's drafts to fix, rather than being retried
// forever or lost.

export type QueuedNight = {
  id: string;
  draft: ReviewDraft;
  lineup: DraftLineupEntry[];
  sourceReviewId?: string;
  filledFrom?: string;
  source?: LogSource;
  // The server draft it was autosaved as, deleted once it's posted.
  draftId?: string;
  queuedAt: number;
};

const storageKey = (userId: string) => `log-outbox:${userId}`;

// The signed-in account's queue, in memory, mirrored to AsyncStorage.
let current: { userId?: string; nights: QueuedNight[] } = { nights: [] };
const listeners = new Set<() => void>();

function set(userId: string | undefined, nights: QueuedNight[]) {
  current = { userId, nights };
  listeners.forEach((l) => l());
  if (userId) {
    void AsyncStorage.setItem(storageKey(userId), JSON.stringify(nights)).catch(() => {});
  }
}

async function load(userId: string) {
  if (current.userId === userId) return;
  let nights: QueuedNight[] = [];
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (raw) nights = JSON.parse(raw) as QueuedNight[];
  } catch {
    // Unreadable: nothing queued.
  }
  current = { userId, nights };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getNights = () => current.nights;
// The web build renders pages on the server, where nothing's queued (the
// same array every time, as React needs).
const NO_NIGHTS: QueuedNight[] = [];
const getServerNights = () => NO_NIGHTS;

/** The nights waiting for a connection, for the signed-in account. */
export function useQueuedNights() {
  return useSyncExternalStore(subscribe, getNights, getServerNights);
}

/** Keeps a night to post once there's a connection. */
export function queueNight(userId: string, night: Omit<QueuedNight, "id" | "queuedAt">) {
  const queued: QueuedNight = { ...night, id: randomUUID(), queuedAt: Date.now() };
  set(userId, [...(current.userId === userId ? current.nights : []), queued]);
  track("night_queued_offline");
}

function update(userId: string, id: string, change: (night: QueuedNight) => QueuedNight) {
  if (current.userId !== userId) return;
  set(
    userId,
    current.nights.map((n) => (n.id === id ? change(n) : n)),
  );
}

function remove(userId: string, id: string) {
  if (current.userId !== userId) return;
  set(
    userId,
    current.nights.filter((n) => n.id !== id),
  );
}

/** What the sender last did, for the banner to show: a posted or drafted
 * night for FLASH_MS, then idle again. */
export type OutboxEvent =
  { type: "sending" } | { type: "posted"; reviewId: string } | { type: "drafted" } | { type: "idle" };

const FLASH_MS = 5000;

/** Posts the signed-in account's queued nights, one at a time, whenever
 * there's a connection: on launch, when the phone reconnects, and when the
 * app comes back to the foreground. Mount once, near the root. Returns what
 * it last did, and `dismiss` to clear a posted or drafted note early. */
export function useOutboxSender(): { event: OutboxEvent; dismiss: () => void } {
  const api = useApi();
  const queryClient = useQueryClient();
  const { me } = useCurrentUser();
  const { logNight } = useLogNight();
  const isOnline = useIsOnline();
  const nights = useQueuedNights();
  const [event, setEvent] = useState<OutboxEvent>({ type: "idle" });
  const sending = useRef(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flash = (e: OutboxEvent) => {
    setEvent(e);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setEvent({ type: "idle" }), FLASH_MS);
  };
  const flashRef = useRef(flash);
  useEffect(() => {
    flashRef.current = flash;
  });
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  // Bumped when the app comes to the foreground, to try again.
  const [wake, setWake] = useState(0);

  const userId = me && !needsOnboarding(me.username) ? me.id : undefined;

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setWake((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  // The latest logNight, so the effect below doesn't rerun on every render.
  const latest = useRef(logNight);
  useEffect(() => {
    latest.current = logNight;
  });

  useEffect(() => {
    if (!userId || !isOnline || sending.current || current.userId !== userId) return;
    const next = nights[0];
    if (!next) return;
    sending.current = true;

    const send = async () => {
      setEvent({ type: "sending" });
      const caught = next.lineup.filter((e) => e.caught);
      try {
        const reviewId = await latest.current(next.draft, caught, {
          sourceReviewId: next.sourceReviewId,
          source: next.source,
          // A new artist saved before a failure isn't made twice on retry.
          onDjSaved: (key, dj) =>
            update(userId, next.id, (night) => ({
              ...night,
              lineup: night.lineup.map((e) => (e.key === key ? { ...e, pick: { type: "existing", dj } } : e)),
            })),
        });
        remove(userId, next.id);
        if (next.draftId) {
          const id = next.draftId;
          void unwrap(api.DELETE("/api/review-drafts/{id}", { params: { path: { id } } }))
            .catch(() => {})
            .finally(() => queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() }));
        }
        flashRef.current({ type: "posted", reviewId });
        return true;
      } catch (err) {
        // No connection after all, or the server's having a moment: it
        // stays queued for the next try.
        const transient =
          isOfflineError(err) ||
          (err instanceof ApiError && (err.status >= 500 || err.status === 401 || err.status === 429));
        if (transient) {
          setEvent({ type: "idle" });
          return false;
        }
        // Turned down: back to the drafts, to fix and post from the log tab.
        const contents = {
          draft: next.draft,
          lineup: next.lineup,
          filledFrom: next.filledFrom,
          sourceReviewId: next.sourceReviewId,
          source: next.source,
        };
        const id = next.draftId ?? randomUUID();
        try {
          await unwrap(
            api.PUT("/api/review-drafts/{id}", { params: { path: { id } }, body: { data: serializeDraft(contents) } }),
          );
        } catch {
          // Couldn't save the draft either: keep it queued rather than lose it.
          setEvent({ type: "idle" });
          return false;
        }
        remove(userId, next.id);
        void queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() });
        track("log_failed", { reason: "queued", status: err instanceof ApiError ? err.status : 0 });
        flashRef.current({ type: "drafted" });
        return true;
      }
    };
    // Done with this one: on to the next, if any. After a failure that
    // might pass, it waits for the phone to reconnect or the app to come
    // back to the foreground rather than retrying in a loop.
    void send().then((goOn) => {
      sending.current = false;
      if (goOn) setWake((n) => n + 1);
    });
  }, [api, queryClient, userId, isOnline, nights, wake]);

  const dismiss = () => {
    clearTimeout(flashTimer.current);
    setEvent({ type: "idle" });
  };
  return { event, dismiss };
}
