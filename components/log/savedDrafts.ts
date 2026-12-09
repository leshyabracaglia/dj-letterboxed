import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { SavedReviewDraft } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { isWeb } from "@/lib/platform";

import { emptyDraft, type DraftLineupEntry, type LogSource, type ReviewDraft } from "./draft";

// Nights someone started logging and means to finish: the log form as they
// left it, kept on the server (PUT /api/review-drafts/{id}) so it can be
// finished on any device. The server stores it as an opaque JSON object;
// its shape is ours, versioned so an older app's draft is recognized.

const VERSION = 1;

/** What a draft keeps: everything the form needs to pick up where it was. */
export type DraftContents = {
  draft: ReviewDraft;
  lineup: DraftLineupEntry[];
  filledFrom?: string;
  sourceReviewId?: string;
  source?: LogSource;
};

/** A saved draft, read back. */
export type SavedDraft = DraftContents & { id: string; updatedAt: string };

export function serializeDraft(contents: DraftContents): string {
  const { draft, lineup, filledFrom, sourceReviewId, source } = contents;
  return JSON.stringify({ version: VERSION, draft, lineup, filledFrom, sourceReviewId, source });
}

/** A saved draft's contents, or undefined if they aren't a draft this app
 * can open (a newer version, or not one at all). Fields a draft from an
 * older build lacks get the empty form's values. */
export function parseSavedDraft(saved: SavedReviewDraft): SavedDraft | undefined {
  let data: unknown;
  try {
    data = JSON.parse(saved.data);
  } catch {
    return undefined;
  }
  if (!isObject(data) || data.version !== VERSION || !isObject(data.draft) || !Array.isArray(data.lineup)) {
    return undefined;
  }
  // Ours, written by serializeDraft above: the same fields, without the
  // version.
  const { draft, lineup, filledFrom, sourceReviewId, source } = data as DraftContents;
  return {
    draft: { ...emptyDraft(), ...draft },
    lineup,
    filledFrom,
    sourceReviewId,
    source,
    id: saved.id,
    updatedAt: saved.updatedAt,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A clip's recording lives on the phone that made it: opened anywhere
 * else (or once the OS has cleared it), the clip is dropped rather than
 * failing to upload when the night's posted. */
export function withAvailableClips(draft: ReviewDraft): ReviewDraft {
  const available = (uri: string) => {
    if (isWeb) return false;
    try {
      return new File(uri).exists;
    } catch {
      return false;
    }
  };
  return {
    ...draft,
    tracks: draft.tracks.map(({ clip, ...track }) => (clip && available(clip.uri) ? { ...track, clip } : track)),
  };
}

/** The caller's drafts that this app can open, the last worked on first,
 * fetched again each time the log tab is focused (one started on another
 * device shows up). */
export function useSavedDrafts() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { isSignedIn } = useCurrentUser();
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() });
    }, [queryClient]),
  );
  return useQuery({
    queryKey: queryKeys.reviewDrafts.list(),
    queryFn: isSignedIn
      ? async () => {
          const saved = await unwrap(api.GET("/api/review-drafts"));
          return saved.flatMap((d) => parseSavedDraft(d) ?? []);
        }
      : skipToken,
  });
}

const AUTOSAVE_DELAY_MS = 1500;

export type DraftSaveStatus = "idle" | "saving" | "saved" | "error";

/** Keeps the open form saved as a draft while `enabled` (signed in, the
 * form open), holding off while `paused` (posting). Nothing is saved until
 * it differs from how it opened (each `openCount`), so looking at an RA
 * night and going back leaves no draft; after that, each change is saved a
 * moment after typing stops, and straight away when the app is backgrounded
 * or `flush` is called. Saves (and `discard`)
 * run one at a time, in order, so a slow save can't land after a discard
 * and bring the draft back. */
export function useDraftAutosave({
  enabled,
  paused,
  openCount,
  draftId,
  contents,
  onCreated,
}: {
  enabled: boolean;
  paused: boolean;
  // Goes up each time the form opens, on a new night or a saved draft.
  openCount: number;
  // The draft being edited; none until the first save makes one.
  draftId?: string;
  contents: DraftContents;
  onCreated: (id: string) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  // Per opening of the form, so a new one starts idle.
  const [saveState, setSaveState] = useState<{ openCount: number; status: DraftSaveStatus }>();
  const status = saveState?.openCount === openCount ? saveState.status : "idle";
  const serialized = serializeDraft(contents);

  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // What the form held when it opened (or last saved), per draft.
  const baseline = useRef<string | undefined>(undefined);
  const latest = useRef({ draftId, serialized, enabled, paused, openCount, onCreated });
  useEffect(() => {
    latest.current = { draftId, serialized, enabled, paused, openCount, onCreated };
  });

  const enqueue = useCallback(<T>(work: () => Promise<T>) => {
    const next = chain.current.then(work, work);
    chain.current = next.catch(() => {});
    return next;
  }, []);

  const save = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const { enabled: on, paused: held, serialized: data } = latest.current;
    if (!on || held || data === baseline.current) return;
    let id = latest.current.draftId;
    if (!id) {
      id = randomUUID();
      latest.current.draftId = id;
      latest.current.onCreated(id);
    }
    baseline.current = data;
    const openedAt = latest.current.openCount;
    const setStatus = (status: DraftSaveStatus) => setSaveState({ openCount: openedAt, status });
    setStatus("saving");
    const draftId = id;
    void enqueue(() =>
      unwrap(api.PUT("/api/review-drafts/{id}", { params: { path: { id: draftId } }, body: { data } })),
    )
      .then(() => {
        setStatus("saved");
        queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() });
      })
      .catch(() => {
        // Try again with the next change.
        if (baseline.current === data) baseline.current = undefined;
        setStatus("error");
      });
  }, [api, enqueue, queryClient]);

  // A newly opened form (or draft) is the baseline: it isn't saved until
  // it's changed.
  const opened = enabled ? openCount : undefined;
  useEffect(() => {
    if (opened === undefined) return;
    baseline.current = latest.current.serialized;
    // Only when the form opens, not on every change.
  }, [opened]);

  // Only a change to the form (or posting ending) schedules a save: after
  // a failed one it waits for the next change rather than retrying in a
  // loop, and a re-render alone (a new `save` when the API client or the
  // token getter changes) schedules nothing.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    if (!enabled || paused || serialized === baseline.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveRef.current(), AUTOSAVE_DELAY_MS);
  }, [enabled, paused, serialized]);

  // Leaving the app saves straight away; leaving the form (`flush`) too.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && timer.current) save();
    });
    return () => {
      sub.remove();
      clearTimeout(timer.current);
    };
  }, [save]);

  /** Drops any pending save, then deletes the draft once saves in flight
   * have landed: after it's posted, or thrown away. */
  const discard = useCallback(
    (id: string) => {
      clearTimeout(timer.current);
      timer.current = undefined;
      if (id === latest.current.draftId) baseline.current = latest.current.serialized;
      return enqueue(() => unwrap(api.DELETE("/api/review-drafts/{id}", { params: { path: { id } } }))).finally(() =>
        queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() }),
      );
    },
    [api, enqueue, queryClient],
  );

  return { status, flush: save, discard };
}

/** Throwing a draft away from the list, outside the form. */
export function useDiscardDraft() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/api/review-drafts/{id}", { params: { path: { id } } })),
    onMutate: (id) =>
      queryClient.setQueryData<SavedDraft[]>(queryKeys.reviewDrafts.list(), (old) => old?.filter((d) => d.id !== id)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.reviewDrafts.list() }),
  });
}
