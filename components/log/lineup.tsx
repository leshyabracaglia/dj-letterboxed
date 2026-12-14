import { useQuery } from "@tanstack/react-query";
import { type Ref, useState } from "react";
import { Pressable, ScrollView, TextInput, View, type TextInputInstance } from "react-native";

import {
  Avatar,
  Button,
  Icon,
  KEYBOARD_DISMISS_PROPS,
  SearchDropdown,
  SearchDropdownMessage,
  SearchDropdownRow,
  SearchDropdownSkeleton,
  Sheet,
  Text,
} from "@/components/ui";
import { useApi, unwrap } from "@/lib/api/client";
import { useDjSearch } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { CreateDjInput, Dj } from "@/lib/api/types";
import type { ArtistPick } from "./draft";
import { CircleIcon, FieldLabel, INPUT_CLASS, NO_WEB_OUTLINE, SheetRow } from "./fields";

// The night's DJs: ticking off who you caught, adding artists, and a few
// words about each set.

// ---- Adding a DJ -------------------------------------------------------

const COMMUNITY_ADDED_LABEL = "Added by the community";

// Spotify-backed artists are the norm; only call out community-added ones.
function djSubtitle(dj: Dj) {
  const genres = dj.genres?.join(", ") ?? "";
  if (dj.spotifyId) return genres;
  return genres ? `${COMMUNITY_ADDED_LABEL} · ${genres}` : COMMUNITY_ADDED_LABEL;
}

export function ArtistSearchInput({
  value,
  onChangeText,
  onSelect,
  onCreate,
  onCancel,
  inputRef,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSelect: (pick: ArtistPick) => void;
  onCreate: () => void;
  onCancel: () => void;
  inputRef: Ref<TextInputInstance>;
}) {
  const api = useApi();
  const query = value.trim();
  const enabled = query.length > 1;

  const { data: localResults, isFetching: isLocalFetching } = useDjSearch(query, { enabled });
  const { data: spotifyResults, isFetching: isSpotifyFetching } = useQuery({
    queryKey: queryKeys.djs.spotifySearch(query),
    queryFn: () => unwrap(api.GET("/api/djs/spotify-search", { params: { query: { q: query } } })),
    enabled,
  });

  // Spotify results lead, in Spotify's relevance order. One someone already
  // added resolves to its existing Beatboxd DJ (so it isn't listed twice or
  // re-created); community-added DJs with no Spotify match go last.
  const locals = localResults ?? [];
  const localBySpotifyId = new Map(locals.filter((dj) => dj.spotifyId).map((dj) => [dj.spotifyId, dj]));
  const rows: ArtistPick[] = (spotifyResults ?? []).map((artist) => {
    const dj = localBySpotifyId.get(artist.spotifyId);
    return dj
      ? { type: "existing", dj }
      : { type: "new", input: { ...artist, imageUrl: artist.imageUrl ?? undefined } };
  });
  const listedDjIds = new Set(rows.flatMap((row) => (row.type === "existing" ? [row.dj.id] : [])));
  const remaining = locals.filter((dj) => !listedDjIds.has(dj.id));
  rows.push(
    ...remaining.filter((dj) => dj.spotifyId).map((dj) => ({ type: "existing" as const, dj })),
    ...remaining.filter((dj) => !dj.spotifyId).map((dj) => ({ type: "existing" as const, dj })),
  );
  // Skeleton only until the first rows land; once both searches settle with
  // nothing, say so instead of leaving an empty dropdown.
  const isFetching = isLocalFetching || isSpotifyFetching;
  const showSkeleton = isFetching && !rows.length;
  const showNoResults = !isFetching && !rows.length;

  return (
    <View>
      <View className="flex-row items-center gap-2 border-2 border-paper/80 bg-ink px-3">
        <Icon name="search" size={16} className="text-paper/70" />
        <TextInput
          ref={inputRef}
          autoFocus
          placeholder="Search Spotify for a DJ"
          value={value}
          onChangeText={onChangeText}
          className="flex-1 py-3 font-sans text-paper placeholder:text-paper/40"
          style={NO_WEB_OUTLINE}
        />
        <Pressable onPress={onCancel} hitSlop={8} accessibilityLabel="Stop adding a DJ">
          <Icon name="close" size={18} className="text-paper/70" />
        </Pressable>
      </View>
      {enabled && (
        <SearchDropdown
          footer={
            <SheetRow left={<CircleIcon name="add" />} title={`Create artist “${query}”`} plain onPress={onCreate} />
          }
        >
          {showSkeleton && <SearchDropdownSkeleton />}
          {showNoResults && <SearchDropdownMessage>No results found for &ldquo;{query}&rdquo;</SearchDropdownMessage>}
          {rows.map((row) =>
            row.type === "existing" ? (
              <SearchDropdownRow
                key={`local-${row.dj.id}`}
                leading={<Avatar uri={row.dj.imageUrl} name={row.dj.name} size={36} />}
                title={row.dj.name}
                subtitle={djSubtitle(row.dj)}
                onPress={() => onSelect(row)}
              />
            ) : (
              <SearchDropdownRow
                key={`spotify-${row.input.spotifyId}`}
                leading={<Avatar uri={row.input.imageUrl} name={row.input.name} size={36} />}
                title={row.input.name}
                subtitle={row.input.genres?.join(", ") ?? ""}
                onPress={() => onSelect(row)}
              />
            ),
          )}
        </SearchDropdown>
      )}
    </View>
  );
}

export function CreateArtistSheet({
  initial,
  onClose,
  onSave,
}: {
  initial: CreateDjInput;
  onClose: () => void;
  onSave: (draft: CreateDjInput) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [imageUrl, setImageUrl] = useState(initial.imageUrl ?? undefined);
  const [genresText, setGenresText] = useState(initial.genres?.join(", ") ?? "");
  const [bio, setBio] = useState(initial.bio);
  const [error, setError] = useState<string>();

  const trimmedImageUrl = imageUrl?.trim();

  const save = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Artist name is required");
      return;
    }
    if (trimmedImageUrl && !/^https?:\/\//i.test(trimmedImageUrl)) {
      setError("Image link should start with http:// or https://");
      return;
    }
    onSave({
      name: trimmedName,
      imageUrl: trimmedImageUrl || undefined,
      bio: bio?.trim() || undefined,
      genres: genresText
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean),
    });
  };

  return (
    <Sheet title="Add an artist" onClose={onClose}>
      <ScrollView className="shrink" contentContainerClassName="gap-3 px-4" {...KEYBOARD_DISMISS_PROPS}>
        <Text className="text-xs text-paper/60">They&apos;ll be added to Beatboxd when you save your log.</Text>
        <View className="mt-1 items-center">
          <Avatar uri={trimmedImageUrl || null} name={name || "?"} size={88} />
        </View>

        <View className="mt-1 gap-1">
          <FieldLabel>Name</FieldLabel>
          <TextInput placeholder="Artist name" value={name} onChangeText={setName} className={INPUT_CLASS} />
        </View>

        <View className="gap-1">
          <FieldLabel>Image link (optional)</FieldLabel>
          <TextInput
            placeholder="https://…"
            value={imageUrl}
            onChangeText={setImageUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            className={INPUT_CLASS}
          />
        </View>

        <View className="gap-1">
          <FieldLabel>Genres (optional)</FieldLabel>
          <TextInput
            placeholder="techno, house, dubstep"
            value={genresText}
            onChangeText={setGenresText}
            autoCapitalize="none"
            className={INPUT_CLASS}
          />
        </View>

        <View className="gap-1">
          <FieldLabel>Quick bio (optional)</FieldLabel>
          <TextInput
            placeholder="A sentence or two about them"
            value={bio}
            onChangeText={setBio}
            multiline
            numberOfLines={3}
            className={`min-h-20 ${INPUT_CLASS}`}
          />
        </View>

        {!!error && <Text className="text-danger-dark">{error}</Text>}
        <Button onPress={save} className="mt-1 py-3">
          <Text variant="display" className="text-xl text-paper">
            Add artist
          </Text>
        </Button>
      </ScrollView>
    </Sheet>
  );
}
