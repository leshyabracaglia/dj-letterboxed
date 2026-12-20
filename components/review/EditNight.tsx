import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import {
  artistPickName,
  type DraftLineupEntry,
  type DraftTrack,
  editableFromReview,
  editedTracks,
  MAX_TRACKS,
} from "@/components/log/draft";
import { FieldLabel, LinedInput } from "@/components/log/fields";
import { DayNightToggle } from "@/components/log/sheets";
import { TagPicker } from "@/components/log/TagPicker";
import { DraftTrackList, TrackSheet } from "@/components/log/TrackSheet";
import { TagFriendsPicker } from "@/components/TagFriendsPicker";
import { Button, KeyboardScrollView, Text, usePageContentStyle } from "@/components/ui";
import { track } from "@/lib/analytics";
import { patchCachedReview } from "@/lib/api/cache";
import { errorMessage, unwrap, useApi } from "@/lib/api/client";
import { useUploadTrackClip } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Review, User } from "@/lib/api/types";
import { showAlert } from "@/lib/dialog";
import { formatCardDate } from "@/lib/format";
import { success } from "@/lib/haptics";

// Editing a posted night: what you said about it and each set, day or
// night, the tracks, tags and who you went with. The party, club, date and
// lineup are what the night is, so they stay as logged.
export function EditNight({ review }: { review: Review }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const uploadClip = useUploadTrackClip();
  const contentStyle = usePageContentStyle();

  const [initial] = useState(() => editableFromReview(review));
  const [isDay, setIsDay] = useState(review.isDay);
  const [isNight, setIsNight] = useState(review.isNight);
  const [reviewText, setReviewText] = useState(review.reviewText ?? "");
  const [lineup, setLineup] = useState<DraftLineupEntry[]>(initial.lineup);
  const [tracks, setTracks] = useState<DraftTrack[]>(initial.tracks);
  const [tags, setTags] = useState(review.tags);
  const [tagged, setTagged] = useState<User[]>(review.taggedUsers);
  // The track sheet: adding one (from the night, no DJ) or editing one.
  const [trackSheet, setTrackSheet] = useState<{ editingKey?: string }>();
  const editingTrack = tracks.find((t) => t.key === trackSheet?.editingKey);

  const djId = (entry: DraftLineupEntry) => (entry.pick.type === "existing" ? entry.pick.dj.id : "");

  const save = useMutation({
    mutationFn: async () => {
      const edited = editedTracks(tracks, lineup);
      let post = await unwrap(
        api.PATCH("/api/reviews/{id}", {
          params: { path: { id: review.id } },
          body: {
            isDay,
            isNight,
            reviewText: reviewText.trim(),
            lineup: lineup.map((entry) => ({ djId: djId(entry), reviewText: entry.reviewText.trim() })),
            tracks: edited.map(({ input }) => input),
            tags,
            taggedUserIds: tagged.map((u) => u.id),
          },
        }),
      );
      // A recording on a new ID goes up once its track exists (the tracks
      // come back in the order sent), as when logging.
      let clipFailed = false;
      for (const [i, { track: draft }] of edited.entries()) {
        const saved = post.tracks[i];
        if (draft.savedId || !draft.clip || !saved || saved.title) continue;
        try {
          post = await uploadClip(saved.id, draft.clip.uri, draft.clip.durationMs);
        } catch {
          clipFailed = true;
        }
      }
      return { post, clipFailed };
    },
    onSuccess: ({ post, clipFailed }) => {
      track("review_edited", { tracks: post.tracks.length, tags: post.tags.length, friends: post.taggedUsers.length });
      success();
      // Every list holding the night shows the new version; the pages that
      // roll up what's written about its DJs and event refetch.
      patchCachedReview(queryClient, review.id, (old) => ({ ...old, ...post, user: old.user ?? post.user }));
      const stale = [
        ...post.lineup.map(({ dj }) => queryKeys.djs.bySlug(dj.slug)),
        ...(post.event ? [queryKeys.events.bySlug(post.event.slug)] : []),
        ["tags"],
      ];
      for (const queryKey of stale) queryClient.invalidateQueries({ queryKey });
      if (clipFailed) showAlert("A clip didn't upload", "Your changes are saved. You can record the clip again.");
      router.back();
    },
  });

  const toggleDayNight = (field: "isDay" | "isNight") => {
    const next = { isDay, isNight, [field]: !{ isDay, isNight }[field] };
    // At least one: turning both off leaves it a night.
    setIsDay(next.isDay);
    setIsNight(next.isNight || !next.isDay);
  };
  const playedBy = (djKey: string) => {
    const entry = lineup.find((e) => e.key === djKey);
    return entry && artistPickName(entry.pick);
  };
  const names = lineup.map((e) => artistPickName(e.pick));

  return (
    <>
      <KeyboardScrollView contentContainerStyle={contentStyle}>
        <View className="gap-1">
          <Text variant="display" className="text-2xl text-paper">
            {review.event?.name ?? review.venue ?? "Your night"}
          </Text>
          <Text variant="label" size="sm" className="text-paper/60">
            {[review.event && review.venue, formatCardDate(review.seenAt)].filter(Boolean).join(" · ")}
          </Text>
          <Text className="mt-1 text-xs text-paper/60">The party, club, date and lineup stay as you logged them.</Text>
        </View>

        <View className="mt-6 gap-3">
          <FieldLabel>When you went</FieldLabel>
          <DayNightToggle isDay={isDay} isNight={isNight} onToggle={toggleDayNight} />
        </View>

        <View className="mt-6 gap-3">
          <FieldLabel>How was it</FieldLabel>
          <LinedInput
            value={reviewText}
            onChangeText={setReviewText}
            placeholder="What made the night"
            vocabulary={names}
          />
        </View>

        {!!lineup.length && (
          <View className="mt-6 gap-3">
            <FieldLabel>Set notes</FieldLabel>
            {lineup.map((entry) => {
              const name = artistPickName(entry.pick);
              return (
                <View key={entry.key} className="gap-1">
                  <Text variant="display" className="text-xl text-paper">
                    {name}
                  </Text>
                  <LinedInput
                    value={entry.reviewText}
                    onChangeText={(text) =>
                      setLineup((all) => all.map((e) => (e.key === entry.key ? { ...e, reviewText: text } : e)))
                    }
                    placeholder={`How was ${name}'s set?`}
                    lines={2}
                    vocabulary={[name]}
                  />
                </View>
              );
            })}
          </View>
        )}

        <View className="mt-6 gap-3">
          <View className="flex-row items-center justify-between gap-3">
            <FieldLabel>Tracks that stuck with you</FieldLabel>
            {!!tracks.length && (
              <Text variant="label" size="sm" className="text-paper/50">
                {tracks.length} of {MAX_TRACKS}
              </Text>
            )}
          </View>
          <DraftTrackList
            tracks={tracks}
            addLabel="Add a track"
            playedBy={playedBy}
            canAdd={tracks.length < MAX_TRACKS}
            onAdd={() => setTrackSheet({})}
            onEdit={(key) => setTrackSheet({ editingKey: key })}
            onRemove={(key) => setTracks((all) => all.filter((t) => t.key !== key))}
          />
          {tracks.some((t) => t.savedId && !t.match && !t.title.trim()) && (
            <Text className="text-xs text-paper/60">
              Removing an ID removes its clip and what people suggested it was.
            </Text>
          )}
        </View>

        <View className="mt-6 gap-3">
          <FieldLabel>What it was like</FieldLabel>
          <TagPicker
            tags={tags}
            onAdd={(tag) => setTags((all) => [...all, tag])}
            onRemove={(tag) => setTags((all) => all.filter((t) => t !== tag))}
          />
        </View>

        <View className="mt-6 gap-3">
          <FieldLabel>Who you went with</FieldLabel>
          <TagFriendsPicker
            taggedUsers={tagged}
            onAdd={(user) => setTagged((all) => [...all, user])}
            onRemoveTaggedUser={(userId) => setTagged((all) => all.filter((u) => u.id !== userId))}
          />
        </View>

        <View className="mt-6 gap-3">
          {save.isError && (
            <Text className="text-danger-dark">{errorMessage(save.error, "Couldn't save. Try again.")}</Text>
          )}
          <Button disabled={save.isPending} onPress={() => save.mutate()} className="py-3">
            <Text variant="display" className="text-2xl text-paper">
              {save.isPending ? "Saving…" : "Save changes"}
            </Text>
          </Button>
        </View>
      </KeyboardScrollView>

      {!!trackSheet && (
        <TrackSheet
          editing={editingTrack}
          lineup={lineup}
          onSave={(saved) => {
            setTracks((all) =>
              all.some((t) => t.key === saved.key)
                ? all.map((t) => (t.key === saved.key ? saved : t))
                : [...all, saved],
            );
            setTrackSheet(undefined);
          }}
          onClose={() => setTrackSheet(undefined)}
        />
      )}
    </>
  );
}
