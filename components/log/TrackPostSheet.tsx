import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { TrackRow } from "@/components/TrackRow";
import { Button, KEYBOARD_DISMISS_PROPS, Sheet, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import { invalidateTrackPosts } from "@/lib/api/cache";
import { errorMessage, unwrap, useApi } from "@/lib/api/client";
import type { TrackMatch } from "@/lib/api/types";
import { success } from "@/lib/haptics";
import { FieldLabel, INPUT_CLASS, LinedInput } from "./fields";
import { FindTrack } from "./TrackSheet";

// The track being posted: one found on a music service, or typed in.
type Picked = { match: TrackMatch } | { title: string };

// Posting a track on its own, not on a night: one you love or have had on
// repeat. Find it (search, or paste a Spotify/SoundCloud/Apple Music/Shazam
// link, or type it in), say why if you like, and post it to your profile
// and your followers' feeds.
export function TrackPostSheet({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const [picked, setPicked] = useState<Picked>();
  return (
    <Sheet title="Log a track" tag="What's on repeat" onClose={onClose}>
      {picked ? (
        <TrackPostDetails
          picked={picked}
          onBack={() => setPicked(undefined)}
          onPosted={() => {
            onPosted();
            onClose();
          }}
        />
      ) : (
        <FindTrack
          allowUnknown={false}
          onPick={({ match, title }) => setPicked(match ? { match } : { title: title ?? "" })}
        />
      )}
    </Sheet>
  );
}

function TrackPostDetails({ picked, onBack, onPosted }: { picked: Picked; onBack: () => void; onPosted: () => void }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const match = "match" in picked ? picked.match : undefined;
  const [title, setTitle] = useState("title" in picked ? picked.title : "");
  const [artist, setArtist] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();

  const post = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/track-posts", {
          body: match
            ? {
                source: match.source,
                externalId: match.externalId,
                url: match.url ?? undefined,
                title: match.title,
                artist: match.artist || undefined,
                artworkUrl: match.artworkUrl ?? undefined,
                note: note.trim() || undefined,
              }
            : {
                source: "manual",
                title: title.trim(),
                artist: artist.trim() || undefined,
                note: note.trim() || undefined,
              },
        }),
      ),
    onSuccess: (posted) => {
      track("track_posted", { source: posted.source, withNote: !!posted.note });
      success();
      invalidateTrackPosts(queryClient);
      onPosted();
    },
    onError: (err) => setError(errorMessage(err, "Couldn't post it")),
  });

  const submit = () => {
    if (!match && !title.trim()) {
      setError("Give it a title");
      return;
    }
    setError(undefined);
    post.mutate();
  };

  return (
    <ScrollView className="shrink" contentContainerClassName="gap-4 px-4 pb-2" {...KEYBOARD_DISMISS_PROPS}>
      {match ? (
        <TrackRow track={{ ...match, artist: match.artist || null, note: null }} showNote={false} />
      ) : (
        <>
          <View className="gap-1">
            <FieldLabel>Track</FieldLabel>
            <TextInput placeholder="Title" value={title} onChangeText={setTitle} className={INPUT_CLASS} />
          </View>
          <View className="gap-1">
            <FieldLabel>Artist (optional)</FieldLabel>
            <TextInput placeholder="Who made it" value={artist} onChangeText={setArtist} className={INPUT_CLASS} />
          </View>
        </>
      )}
      <View className="gap-1">
        <FieldLabel>Why this one (optional)</FieldLabel>
        <LinedInput
          value={note}
          onChangeText={setNote}
          placeholder="Where you first heard it, what it does to you"
          lines={3}
        />
      </View>
      {!!error && <Text className="text-danger-dark">{error}</Text>}
      <Button onPress={submit} disabled={post.isPending} className="py-3">
        <Text variant="display" className="text-xl text-paper">
          {post.isPending ? "Posting…" : "Post it"}
        </Text>
      </Button>
      <Pressable
        onPress={onBack}
        disabled={post.isPending}
        hitSlop={6}
        accessibilityRole="button"
        className="self-center active:opacity-70"
      >
        <Text variant="display" className="text-base text-paper/70 underline">
          Pick a different track
        </Text>
      </Pressable>
    </ScrollView>
  );
}
