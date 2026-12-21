import { onlineManager, useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, type ScrollViewInstance, type TextInputInstance } from "react-native";

import {
  artistPickKey,
  artistPickName,
  draftFromRA,
  draftFromCheckIn,
  draftFromReview,
  draftProblem,
  emptyDraft,
  MAX_TRACKS,
  trackInputCount,
  type BlankSeed,
  type EventPick,
  type DraftLineupEntry,
  type ReviewDraft,
} from "@/components/log/draft";
import { FieldLabel, LinedInput } from "@/components/log/fields";
import { FindTheNight } from "@/components/log/FindTheNight";
import { ArtistSearchInput, CreateArtistSheet } from "@/components/log/lineup";
import { NightStub, type StubExtra } from "@/components/log/NightStub";
import { DraftsList } from "@/components/log/DraftsList";
import { useDraftAutosave, useSavedDrafts, withAvailableClips, type SavedDraft } from "@/components/log/savedDrafts";
import { DateSheet, EventSheet, VenueSheet } from "@/components/log/sheets";
import { DraftTrackList, TrackSheet } from "@/components/log/TrackSheet";
import { TagPicker } from "@/components/log/TagPicker";
import { useLogForm } from "@/components/log/useLogForm";
import { useLogNight } from "@/components/log/useLogNight";
import { queueNight, useQueuedNights } from "@/components/log/outbox";
import { savePendingLog, usePendingLogResume } from "@/components/log/pendingLog";
import { usePromptSignIn } from "@/components/SignInPromptModal";
import { TagFriendsPicker } from "@/components/TagFriendsPicker";
import { Button, Icon, KeyboardScrollView, Page, Text, usePageContentStyle } from "@/components/ui";
import { track } from "@/lib/analytics";
import { ApiError, errorMessage, useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Dj, RAEvent } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { confirmDestructive, showAlert } from "@/lib/dialog";
import { success } from "@/lib/haptics";
import { isOfflineError } from "@/lib/offline";
import { isWeb } from "@/lib/platform";
import { needsOnboarding } from "@/lib/user";

// The log tab: find the night, then fill in its stub (where and when, who
// played, how it was), with tracks, tags, friends and set notes behind links. The
// form's pieces (and its state, useLogForm) live in components/log/.
const DEFAULT_EXTRAS: StubExtra[] = ["tags"];

export default function CreateReviewScreen() {
  const api = useApi();
  const queryClient = useQueryClient();
  const contentStyle = usePageContentStyle();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const djInputRef = useRef<TextInputInstance>(null);
  const [shake] = useState(() => new Animated.Value(0));
  // The stub's extras (tracks, tags, friends, set notes) opened this time.
  // Tags start open, the quickest thing to add, and can still be taken off.
  const [openedExtras, setOpenedExtras] = useState<StubExtra[]>(DEFAULT_EXTRAS);

  const { me, isSignedIn } = useCurrentUser();
  // Signed out and tried to post: asked to make an account, with the night
  // kept for after (see pendingLog).
  const promptSignIn = usePromptSignIn();
  const { logNight, pending } = useLogNight();
  const { state, dispatch, caught, editingEntry, editingTrack } = useLogForm();
  const { draft, lineup } = state;
  // A night waiting for signal (outbox.ts) isn't a draft to finish.
  const queued = useQueuedNights();
  const savedDrafts = useSavedDrafts().data?.filter((d) => !queued.some((n) => n.draftId === d.id));
  // Signed in, the form is kept as a draft as it's filled in, to finish
  // later from the top of the search (on any device).
  const autosave = useDraftAutosave({
    enabled: !!isSignedIn && state.stage === "form",
    paused: pending,
    openCount: state.openCount,
    draftId: state.draftId,
    contents: {
      draft,
      lineup,
      filledFrom: state.filledFrom,
      sourceReviewId: state.sourceReviewId,
      source: state.source,
    },
    onCreated: (draftId) => dispatch({ type: "setDraftId", draftId }),
  });
  // Set while a saved draft reopens, so it isn't counted as a new log.
  const resumingDraft = useRef(false);
  const resumeDraft = (saved: SavedDraft) => {
    resumingDraft.current = true;
    track("draft_resumed");
    dispatch({
      type: "openForm",
      draft: withAvailableClips(saved.draft),
      lineup: saved.lineup,
      filledFrom: saved.filledFrom,
      sourceReviewId: saved.sourceReviewId,
      source: saved.source,
      draftId: saved.id,
    });
  };
  const { fromReview, fromCheckInVenue, fromCheckInAt, withDj } = useLocalSearchParams<{
    fromReview?: string;
    fromCheckInVenue?: string;
    fromCheckInAt?: string;
    withDj?: string;
  }>();

  const updateDraft = (changes: Partial<ReviewDraft>) => dispatch({ type: "updateDraft", changes });
  const updateEntry = (key: string, changes: Partial<DraftLineupEntry>) =>
    dispatch({ type: "updateEntry", key, changes });
  const closeSheet = () => dispatch({ type: "closeSheet" });
  // Adding, editing and removing tracks; the tracks of the DJs caught, or the
  // night's, count towards the limit.
  const trackCount = trackInputCount(draft.tracks, caught);
  // The stub's extras: open once tapped, or once they hold something (a
  // resumed draft, a night filled in from a review).
  const openExtras: StubExtra[] = [
    ...new Set<StubExtra>([
      ...openedExtras,
      ...(caught.some((entry) => !!entry.reviewText) ? (["notes"] as const) : []),
      ...(draft.tracks.length ? (["tracks"] as const) : []),
      ...(draft.tags.length ? (["tags"] as const) : []),
      ...(draft.taggedUsers.length ? (["friends"] as const) : []),
    ]),
  ];
  // Taking an extra back off the night: what's in it goes too (asked first
  // if there's anything), and its link comes back under the stub.
  const removeExtra = async (extra: StubExtra) => {
    const filled = {
      notes: caught.some((entry) => !!entry.reviewText),
      tracks: !!draft.tracks.length,
      tags: !!draft.tags.length,
      friends: !!draft.taggedUsers.length,
    }[extra];
    if (filled) {
      const confirmed = await confirmDestructive({
        title: "Remove this?",
        message: "What you've added here comes off the night.",
        confirmLabel: "Remove",
      });
      if (!confirmed) return;
    }
    if (extra === "notes") caught.forEach((entry) => updateEntry(entry.key, { reviewText: "", reviewing: false }));
    if (extra === "tracks") updateDraft({ tracks: [] });
    if (extra === "tags") updateDraft({ tags: [] });
    if (extra === "friends") updateDraft({ taggedUsers: [] });
    setOpenedExtras((open) => open.filter((e) => e !== extra));
  };
  const trackActions = (djKey?: string) => ({
    canAdd: trackCount < MAX_TRACKS,
    onAdd: () => dispatch({ type: "openTrackSheet", djKey }),
    onEdit: (key: string) => dispatch({ type: "openTrackSheet", editingKey: key }),
    onRemove: (key: string) => dispatch({ type: "removeTrack", key }),
  });

  // "+ Who played" on the poster: open the DJ search below and focus it
  // (which scrolls it into view).
  const startAddingDj = (query?: string) => {
    dispatch({ type: "startAddingDj", query });
    requestAnimationFrame(() => djInputRef.current?.focus());
  };

  // A missing venue shakes the poster's venue strip and outlines it, rather
  // than an error under the form.
  const shakeVenue = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    const useNativeDriver = !isWeb;
    shake.setValue(0);
    Animated.sequence(
      [10, -10, 8, -8, 4, -4, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 50, useNativeDriver })),
    ).start();
  };

  // Fill the poster from an RA night: its DJs matched to Front Left/Spotify
  // and its venue to Google Places by the server.
  const matchRAEvent = useMutation({
    mutationFn: (event: RAEvent) =>
      queryClient.fetchQuery({
        queryKey: queryKeys.ra.match(event.id),
        queryFn: () => unwrap(api.GET("/api/ra/events/{id}/match", { params: { path: { id: event.id } } })),
        staleTime: 5 * 60 * 1000,
      }),
    onSuccess: (match) =>
      dispatch({ type: "openForm", ...draftFromRA(match), filledFrom: "Resident Advisor", source: "ra" }),
    // Still get them logging: a poster seeded with what RA listed.
    onError: (err, event) =>
      dispatch({
        type: "openForm",
        draft: {
          ...emptyDraft(),
          venuePick: event.venue.name ? { type: "typed", name: event.venue.name, city: event.venue.area } : undefined,
        },
        error: `Couldn't fill this in from Resident Advisor (${errorMessage(err, "try again")}). Fill in the rest below.`,
        source: "ra",
      }),
  });
  const matchingId = matchRAEvent.isPending ? matchRAEvent.variables.id : undefined;

  // Fill the poster from a night someone tagged you in.
  const prefill = useMutation({
    mutationFn: async ({ reviewId, userId }: { reviewId: string; userId: string }) => {
      const review = await queryClient.fetchQuery({
        queryKey: queryKeys.reviews.byId(reviewId),
        queryFn: () => unwrap(api.GET("/api/reviews/{id}", { params: { path: { id: reviewId } } })),
      });
      const venueId = review.venueId;
      const venue = venueId
        ? await queryClient.fetchQuery({
            queryKey: queryKeys.venues.byId(venueId),
            queryFn: () => unwrap(api.GET("/api/venues/{id}", { params: { path: { id: venueId } } })),
          })
        : undefined;
      return { review, ...draftFromReview(review, venue?.venue, userId) };
    },
    onSuccess: ({ review, ...filled }) =>
      dispatch({
        type: "openForm",
        ...filled,
        filledFrom: review.user ? `@${review.user.username}'s log` : "their log",
        sourceReviewId: review.id,
        source: "tag",
      }),
    onError: (err) =>
      dispatch({ type: "setError", error: `Couldn't fill in that night (${errorMessage(err, "try again")}).` }),
  });
  // The param is cleared once read, so coming back to the tab doesn't
  // refill it.
  const { mutate: prefillFrom } = prefill;
  useEffect(() => {
    if (!fromReview || !me) return;
    router.setParams({ fromReview: undefined });
    prefillFrom({ reviewId: fromReview, userId: me.id });
  }, [fromReview, me, prefillFrom]);

  // The same from one of your check-ins: its club and night.
  const prefillCheckIn = useMutation({
    mutationFn: async ({ venueId, at }: { venueId: string; at: string }) => {
      const venue = await queryClient.fetchQuery({
        queryKey: queryKeys.venues.byId(venueId),
        queryFn: () => unwrap(api.GET("/api/venues/{id}", { params: { path: { id: venueId } } })),
      });
      return draftFromCheckIn(venue.venue, new Date(at));
    },
    onSuccess: (draft) => dispatch({ type: "openForm", draft, filledFrom: "your check-in", source: "check_in" }),
    onError: (err) =>
      dispatch({ type: "setError", error: `Couldn't fill in that night (${errorMessage(err, "try again")}).` }),
  });
  const { mutate: prefillFromCheckIn } = prefillCheckIn;

  // From a DJ's page ("Log a night with them"): a blank night with them on
  // the lineup.
  const prefillDj = useMutation({
    mutationFn: (slug: string) =>
      queryClient.fetchQuery({
        queryKey: queryKeys.djs.bySlug(slug),
        queryFn: () => unwrap(api.GET("/api/djs/{slug}", { params: { path: { slug } } })),
      }),
    onSuccess: ({ dj }) => {
      const pick = { type: "existing" as const, dj };
      dispatch({
        type: "openForm",
        draft: emptyDraft(),
        lineup: [{ key: artistPickKey(pick), pick, reviewText: "", reviewing: false, caught: true }],
        source: "dj",
      });
    },
    onError: (err) =>
      dispatch({ type: "setError", error: `Couldn't add that DJ (${errorMessage(err, "try again")}).` }),
  });
  const { mutate: prefillWithDj } = prefillDj;
  useEffect(() => {
    if (!withDj) return;
    router.setParams({ withDj: undefined });
    prefillWithDj(withDj);
  }, [withDj, prefillWithDj]);
  useEffect(() => {
    if (!fromCheckInVenue || !fromCheckInAt) return;
    router.setParams({ fromCheckInVenue: undefined, fromCheckInAt: undefined });
    prefillFromCheckIn({ venueId: fromCheckInVenue, at: fromCheckInAt });
  }, [fromCheckInVenue, fromCheckInAt, prefillFromCheckIn]);

  const { stage, source } = state;

  const startBlank = (seed?: BlankSeed, eventPick?: EventPick) => {
    dispatch({
      type: "openForm",
      draft: {
        ...emptyDraft(),
        eventPick: eventPick ?? (seed?.type === "event" ? { type: "new", name: seed.text } : undefined),
      },
      source: eventPick?.type === "existing" ? "party" : "blank",
    });
    if (seed?.type === "dj") startAddingDj(seed.text);
    else if (seed?.type === "venue") dispatch({ type: "openSheet", sheet: "venue", venueQuery: seed.text });
  };

  const onSubmit = async () => {
    const problem = draftProblem(draft);
    dispatch({ type: "setError", error: problem?.message });
    if (problem?.field) dispatch({ type: "flagMissing", field: problem.field });
    if (problem?.field === "venue") shakeVenue();
    if (problem) {
      track("log_failed", { reason: "invalid", problem: problem.code });
      return;
    }
    if (!isSignedIn) {
      await savePendingLog({ draft, lineup, source: state.source });
      promptSignIn({
        trigger: "log_post",
        title: "Your night's ready to go up",
        message:
          "Make an account and it posts straight away, with the club stamped in your passport. It's saved till then.",
      });
      return;
    }

    // No signal: kept on the phone and posted once there is (outbox.ts).
    // New artists saved before the connection dropped go in as saved.
    const savedDjs = new Map<string, Dj>();
    const queue = () => {
      queueNight(me!.id, {
        draft,
        lineup: lineup.map((e) => {
          const dj = savedDjs.get(e.key);
          return dj ? { ...e, pick: { type: "existing", dj } } : e;
        }),
        sourceReviewId: state.sourceReviewId,
        filledFrom: state.filledFrom,
        source: state.source,
        draftId: state.draftId,
      });
      success();
      dispatch({ type: "reset" });
      showAlert("No signal", "Your night's saved on your phone. It goes up as soon as you're back online.");
    };
    // Only the app queues: a browser has no offline mode, so it says it failed.
    if (!isWeb && !onlineManager.isOnline() && me) return queue();

    try {
      const reviewId = await logNight(draft, caught, {
        sourceReviewId: state.sourceReviewId,
        source: state.source,
        onDjSaved: (key, dj) => {
          savedDjs.set(key, dj);
          updateEntry(key, { pick: { type: "existing", dj } });
        },
      });
      // Posted, so its draft goes.
      if (state.draftId) autosave.discard(state.draftId).catch(() => {});
      // The tab stays mounted behind the review page, so clear it for the
      // next log rather than leaving this one's answers filled in on back.
      dispatch({ type: "reset" });
      router.push(ROUTES.REVIEW_DETAIL(reviewId, { justLogged: true }));
    } catch (err) {
      if (!isWeb && me && isOfflineError(err)) return queue();
      track("log_failed", { reason: "server", status: err instanceof ApiError ? err.status : 0 });
      dispatch({ type: "setError", error: errorMessage(err, "Could not save your review") });
    }
  };

  // Back from signing up with a night filled in before: put it back on the
  // form and post it. If posting fails, it stays on the form with the error,
  // to fix and retry.
  const resuming = usePendingLogResume({
    ready: !!me && !needsOnboarding(me.username),
    formOpen: stage === "form",
    draft,
    restore: (log) => dispatch({ type: "openForm", draft: log.draft, lineup: log.lineup, source: log.source }),
    submit: () => void onSubmit(),
  });

  // Each time the poster form opens, wherever it was started from (not when
  // a night kept through sign-up comes back).
  useEffect(() => {
    if (stage !== "form") return;
    if (resumingDraft.current) {
      resumingDraft.current = false;
      return;
    }
    if (!source || resuming.current) return;
    track("log_started", { source });
  }, [stage, source, resuming]);

  if (prefill.isPending) {
    return (
      <Page title="Log a night" channel="CH 03 · Log">
        <View className="flex-1 items-center justify-center">
          <Text variant="display" className="text-xl text-paper/70">
            Filling in the night…
          </Text>
        </View>
      </Page>
    );
  }

  if (state.stage === "search") {
    return (
      <Page title="Log a night" channel="CH 03 · Log">
        {!!state.error && <Text className="mx-3 text-danger-dark">{state.error}</Text>}
        <FindTheNight
          drafts={!!savedDrafts?.length && <DraftsList drafts={savedDrafts} onResume={resumeDraft} />}
          matchingId={matchingId}
          onPickRA={(event) => matchRAEvent.mutate(event)}
          onPickEvent={(event) => startBlank(undefined, { type: "existing", event })}
          onStartBlank={startBlank}
        />
      </Page>
    );
  }

  return (
    <Page title="Log a night" channel="CH 03 · Log">
      <KeyboardScrollView ref={scrollRef} contentContainerStyle={contentStyle}>
        <View className="mt-1 flex-row items-center justify-between gap-3">
          <Pressable
            onPress={() => {
              // Kept as a draft, listed on the search.
              autosave.flush();
              setOpenedExtras(DEFAULT_EXTRAS);
              dispatch({ type: "reset" });
            }}
            hitSlop={8}
            accessibilityLabel="Back to search"
            className="flex-row items-center gap-1 active:opacity-70"
          >
            <Icon name="chevron-back" size={16} className="text-paper/70" />
            <Text variant="display" className="text-base text-paper/70">
              Search again
            </Text>
          </Pressable>
          {!!state.draftId && autosave.status !== "idle" && (
            <Text className="text-xs text-paper/60">{DRAFT_STATUS[autosave.status]}</Text>
          )}
        </View>
        {!!state.filledFrom && (
          <Text variant="label" size="sm" className="mt-3 text-paper/60">
            Filled from {state.filledFrom} · tap anything to fix it
          </Text>
        )}
        <View className="mt-2">
          <NightStub
            draft={draft}
            lineup={lineup}
            addingDj={state.addingDj}
            venueMissing={state.venueMissing}
            shake={shake}
            openExtras={openExtras}
            onEdit={(sheet) => dispatch({ type: "openSheet", sheet })}
            onAddDj={() => startAddingDj()}
            onToggleDj={(entry) =>
              entry.listed
                ? updateEntry(entry.key, { caught: !entry.caught })
                : dispatch({ type: "removeEntry", key: entry.key })
            }
            onReviewText={(reviewText) => updateDraft({ reviewText })}
            onOpenExtra={(extra) => setOpenedExtras((open) => [...open, extra])}
            djSearch={
              <ArtistSearchInput
                inputRef={djInputRef}
                value={state.djQuery}
                onChangeText={(query) => dispatch({ type: "setDjQuery", query })}
                onSelect={(pick) => dispatch({ type: "addToLineup", pick })}
                onCreate={() => dispatch({ type: "openArtistSheet", editingKey: null })}
                onCancel={() => dispatch({ type: "cancelAddingDj" })}
              />
            }
          />
        </View>

        {/* What the links under the stub's tear line open, on the wall below
            it: each shows once opened, or once it has something in it. */}
        {openExtras.includes("notes") && (
          <View className="mt-6 gap-3">
            <ExtraHeader label="Set notes" onRemove={() => void removeExtra("notes")} />
            {caught.length ? (
              caught.map((entry) => {
                const name = artistPickName(entry.pick);
                return (
                  <View key={entry.key} className="gap-1">
                    <Text variant="display" className="text-xl text-paper">
                      {name}
                    </Text>
                    <LinedInput
                      value={entry.reviewText}
                      onChangeText={(reviewText) => updateEntry(entry.key, { reviewText })}
                      placeholder={`How was ${name}'s set?`}
                      lines={2}
                      vocabulary={[name]}
                    />
                  </View>
                );
              })
            ) : (
              <Text className="text-sm text-paper/60">Add who played first, then say something about each set.</Text>
            )}
          </View>
        )}
        {openExtras.includes("tracks") && (
          <View className="mt-6 gap-3">
            <ExtraHeader
              label="Tracks that stuck with you"
              aside={trackCount ? `${trackCount} of ${MAX_TRACKS}` : undefined}
              onRemove={() => void removeExtra("tracks")}
            />
            <DraftTrackList
              tracks={draft.tracks}
              addLabel="Add a track"
              playedBy={(djKey) => {
                const entry = caught.find((e) => e.key === djKey);
                return entry && artistPickName(entry.pick);
              }}
              {...trackActions()}
            />
          </View>
        )}
        {openExtras.includes("tags") && (
          <View className="mt-6 gap-3">
            <ExtraHeader label="What it was like" onRemove={() => void removeExtra("tags")} />
            <TagPicker
              tags={draft.tags}
              onAdd={(tag) => updateDraft({ tags: [...draft.tags, tag] })}
              onRemove={(tag) => updateDraft({ tags: draft.tags.filter((t) => t !== tag) })}
            />
          </View>
        )}
        {openExtras.includes("friends") && (
          <View className="mt-6 gap-3">
            <ExtraHeader label="Who you went with" onRemove={() => void removeExtra("friends")} />
            {isSignedIn ? (
              <TagFriendsPicker
                taggedUsers={draft.taggedUsers}
                onAdd={(user) => updateDraft({ taggedUsers: [...draft.taggedUsers, user] })}
                onRemoveTaggedUser={(userId) =>
                  updateDraft({ taggedUsers: draft.taggedUsers.filter((u) => u.id !== userId) })
                }
              />
            ) : (
              // Friends come with an account; they can be tagged after posting.
              <Text className="text-sm text-paper/60">Sign in when you post, then tag who you went with.</Text>
            )}
          </View>
        )}
        <View className="mt-6 gap-3">
          {!!state.error && <Text className="text-danger-dark">{state.error}</Text>}
          <Button disabled={pending} onPress={onSubmit} className="flex-row gap-2 py-3">
            <Text variant="display" className="text-2xl text-paper">
              {pending ? "Posting…" : "Post it"}
            </Text>
            {!pending && <Icon name="arrow-forward" size={20} className="text-paper" />}
          </Button>
        </View>
      </KeyboardScrollView>

      {state.sheet === "event" && (
        <EventSheet
          current={draft.eventPick}
          onPick={(eventPick) => {
            updateDraft({ eventPick });
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
      {state.sheet === "date" && (
        <DateSheet
          value={draft.seenAt}
          dayNight={{
            isDay: draft.isDay,
            isNight: draft.isNight,
            onToggle: (field) => updateDraft({ [field]: !draft[field] }),
          }}
          onPick={(seenAt) => {
            updateDraft({ seenAt });
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
      {state.sheet === "venue" && (
        <VenueSheet
          current={draft.venuePick}
          initialQuery={state.venueSheetQuery}
          onPick={(venuePick) => {
            updateDraft({ venuePick });
            closeSheet();
          }}
          onClose={closeSheet}
        />
      )}
      {state.trackSheet && (
        <TrackSheet
          editing={editingTrack}
          djKey={state.trackSheet.djKey}
          lineup={caught}
          onSave={(track) => dispatch({ type: "saveTrack", track })}
          onClose={() => dispatch({ type: "closeTrackSheet" })}
        />
      )}
      {state.artistSheet && (
        <CreateArtistSheet
          initial={editingEntry?.pick.type === "new" ? editingEntry.pick.input : { name: state.djQuery.trim() }}
          onClose={() => dispatch({ type: "closeArtistSheet" })}
          onSave={(input) => dispatch({ type: "saveArtist", input })}
        />
      )}
    </Page>
  );
}

const DRAFT_STATUS = {
  saving: "Saving draft…",
  saved: "Draft saved",
  error: "Couldn't save the draft",
} as const;

// The header of an extra opened from under the stub: its label, an aside
// (a track count), and a remove button that takes it back off.
function ExtraHeader({ label, aside, onRemove }: { label: string; aside?: string; onRemove: () => void }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <FieldLabel>{label}</FieldLabel>
      </View>
      {!!aside && (
        <Text variant="label" size="sm" className="text-paper/50">
          {aside}
        </Text>
      )}
      <Pressable
        onPress={onRemove}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${label.toLowerCase()}`}
        className="flex-row items-center gap-1 active:opacity-60"
      >
        <Icon name="close" size={14} className="text-paper/60" />
        <Text variant="label" size="sm" className="text-paper/60">
          Remove
        </Text>
      </Pressable>
    </View>
  );
}
