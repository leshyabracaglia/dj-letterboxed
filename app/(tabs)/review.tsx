import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, type ScrollViewInstance, type TextInputInstance } from "react-native";

import {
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
import { FieldLabel, LinedInput, SectionHeading } from "@/components/log/fields";
import { FindTheNight } from "@/components/log/FindTheNight";
import { ArtistSearchInput, CaughtList, CreateArtistSheet } from "@/components/log/lineup";
import { NightPoster, PosterCaption } from "@/components/log/NightPoster";
import { DraftsList } from "@/components/log/DraftsList";
import { useDraftAutosave, useSavedDrafts, withAvailableClips, type SavedDraft } from "@/components/log/savedDrafts";
import { DateSheet, EventSheet, VenueSheet } from "@/components/log/sheets";
import { DraftTrackList, TrackSheet } from "@/components/log/TrackSheet";
import { TagPicker } from "@/components/log/TagPicker";
import { useLogForm } from "@/components/log/useLogForm";
import { useLogNight } from "@/components/log/useLogNight";
import { savePendingLog, usePendingLogResume } from "@/components/log/pendingLog";
import { SignInPromptModal } from "@/components/SignInPromptModal";
import { TagFriendsPicker } from "@/components/TagFriendsPicker";
import { Button, Card, Icon, KeyboardScrollView, Page, Text, usePageContentStyle } from "@/components/ui";
import { track } from "@/lib/analytics";
import { ApiError, errorMessage, useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { RAEvent } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { isWeb } from "@/lib/platform";
import { needsOnboarding } from "@/lib/user";

// The log tab: find the night, then fill in its poster, the sets and tracks
// you caught, and what you thought of it. The
// form's pieces (and its state, useLogForm) live in components/log/.
export default function CreateReviewScreen() {
  const api = useApi();
  const queryClient = useQueryClient();
  const contentStyle = usePageContentStyle();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const djInputRef = useRef<TextInputInstance>(null);
  const [shake] = useState(() => new Animated.Value(0));

  const { me, isSignedIn } = useCurrentUser();
  // Signed out and tried to post: asked to make an account, with the night
  // kept for after (see pendingLog).
  const [askToSignUp, setAskToSignUp] = useState(false);
  const { logNight, pending } = useLogNight();
  const { state, dispatch, caught, listedLineup, editingEntry, editingTrack } = useLogForm();
  const { draft, lineup } = state;
  const { data: savedDrafts } = useSavedDrafts();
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
  const { fromReview, fromCheckInVenue, fromCheckInAt } = useLocalSearchParams<{
    fromReview?: string;
    fromCheckInVenue?: string;
    fromCheckInAt?: string;
  }>();

  const updateDraft = (changes: Partial<ReviewDraft>) => dispatch({ type: "updateDraft", changes });
  const updateEntry = (key: string, changes: Partial<DraftLineupEntry>) =>
    dispatch({ type: "updateEntry", key, changes });
  const closeSheet = () => dispatch({ type: "closeSheet" });
  // Adding, editing and removing tracks; the tracks of the DJs caught, or the
  // night's, count towards the limit.
  const trackCount = trackInputCount(draft.tracks, caught);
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

  // Fill the poster from an RA night: its DJs matched to Beatboxd/Spotify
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
      setAskToSignUp(true);
      return;
    }

    try {
      const reviewId = await logNight(draft, caught, {
        sourceReviewId: state.sourceReviewId,
        source: state.source,
        onDjSaved: (key, dj) => updateEntry(key, { pick: { type: "existing", dj } }),
      });
      // Posted, so its draft goes.
      if (state.draftId) autosave.discard(state.draftId).catch(() => {});
      // The tab stays mounted behind the review page, so clear it for the
      // next log rather than leaving this one's answers filled in on back.
      dispatch({ type: "reset" });
      router.push(ROUTES.REVIEW_DETAIL(reviewId, { justLogged: true }));
    } catch (err) {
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
        {!!state.error && <Text className="mx-3 text-stamp-red">{state.error}</Text>}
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
        <View className="mt-2">
          <NightPoster
            draft={draft}
            lineup={lineup.map((e) => ({ name: artistPickName(e.pick), dim: !e.caught }))}
            username={me?.username}
            venueMissing={state.venueMissing}
            shake={shake}
            onEdit={(sheet) => dispatch({ type: "openSheet", sheet })}
            onAddDj={() => startAddingDj()}
            onToggle={(field) => updateDraft({ [field]: !draft[field] })}
          />
          <View className="-mt-2" />
          <PosterCaption draft={draft} username={me?.username} filledFrom={state.filledFrom} />
        </View>

        <View className="mt-8 gap-4">
          <SectionHeading
            number="01"
            title="Who did you catch?"
            numberClassName="text-stamp-red"
            aside={listedLineup.length ? `${caught.length} of ${lineup.length}` : undefined}
          />
          <CaughtList
            lineup={lineup}
            onToggle={(entry) =>
              entry.listed
                ? updateEntry(entry.key, { caught: !entry.caught })
                : dispatch({ type: "removeEntry", key: entry.key })
            }
            onChange={updateEntry}
            // Only hand-made artists (not yet saved, not from Spotify) are editable.
            onEdit={(entry) =>
              entry.pick.type === "new" && !entry.pick.input.spotifyId
                ? () => dispatch({ type: "openArtistSheet", editingKey: entry.key })
                : undefined
            }
          />
          {state.addingDj ? (
            <ArtistSearchInput
              inputRef={djInputRef}
              value={state.djQuery}
              onChangeText={(query) => dispatch({ type: "setDjQuery", query })}
              onSelect={(pick) => dispatch({ type: "addToLineup", pick })}
              onCreate={() => dispatch({ type: "openArtistSheet", editingKey: null })}
              onCancel={() => dispatch({ type: "cancelAddingDj" })}
            />
          ) : (
            <Pressable
              onPress={() => startAddingDj()}
              className="flex-row items-center gap-2 border border-dashed border-paper/50 bg-black/30 px-4 py-3 active:opacity-70"
            >
              <Icon name="add" size={18} className="text-paper/80" />
              <Text variant="display" className="text-xl text-paper/80">
                {lineup.length ? "Add another DJ you saw" : "Add a DJ you saw"}
              </Text>
            </Pressable>
          )}
        </View>

        <View className="mt-8 gap-4">
          <SectionHeading
            number="02"
            title="The tracks"
            numberClassName="text-primary-dark"
            aside={trackCount ? `${trackCount} of ${MAX_TRACKS}` : undefined}
          />
          <Card tint="accent" className="gap-3">
            <Text className="text-zine-red-ink">The ones that stuck with you, known or request an ID.</Text>
            <DraftTrackList
              tracks={draft.tracks}
              addLabel="Add a track"
              playedBy={(djKey) => {
                const entry = caught.find((e) => e.key === djKey);
                return entry && artistPickName(entry.pick);
              }}
              {...trackActions()}
            />
          </Card>
        </View>

        <View className="mt-8 gap-4">
          <SectionHeading number="03" title="The night overall" numberClassName="text-stamp-red" />
          <Card tint="neutral" className="gap-5 pb-5">
            <View className="gap-1">
              <FieldLabel>Review</FieldLabel>
              <LinedInput
                value={draft.reviewText}
                onChangeText={(reviewText) => updateDraft({ reviewText })}
                placeholder="How was the night?"
                lines={3}
              />
            </View>
            {/* Friends come with an account; they can be tagged after posting. */}
            {isSignedIn && (
              <View className="gap-2">
                <FieldLabel>Who you went with</FieldLabel>
                <TagFriendsPicker
                  taggedUsers={draft.taggedUsers}
                  onAdd={(user) => updateDraft({ taggedUsers: [...draft.taggedUsers, user] })}
                  onRemoveTaggedUser={(userId) =>
                    updateDraft({ taggedUsers: draft.taggedUsers.filter((u) => u.id !== userId) })
                  }
                />
              </View>
            )}
            <View className="gap-2">
              <FieldLabel>What was it like</FieldLabel>
              <TagPicker
                tags={draft.tags}
                onAdd={(tag) => updateDraft({ tags: [...draft.tags, tag] })}
                onRemove={(tag) => updateDraft({ tags: draft.tags.filter((t) => t !== tag) })}
              />
            </View>
          </Card>
        </View>

        <View className="mt-6 gap-3">
          {!!state.error && <Text className="text-danger-dark">{state.error}</Text>}
          <Button disabled={pending} onPress={onSubmit} className="flex-row gap-2 py-3">
            <Text variant="display" className="text-2xl text-paper">
              {pending ? "Pinning it up…" : "Pin it to the wall"}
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
      <SignInPromptModal
        visible={askToSignUp}
        trigger="log_post"
        onClose={() => setAskToSignUp(false)}
        title="Your night's ready to go up"
        message="Make an account and it posts straight away, with the club stamped in your passport. It's saved till then."
      />
    </Page>
  );
}

const DRAFT_STATUS = {
  saving: "Saving draft…",
  saved: "Draft saved",
  error: "Couldn't save the draft",
} as const;
