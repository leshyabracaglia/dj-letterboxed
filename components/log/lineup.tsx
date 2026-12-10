import { useQuery } from "@tanstack/react-query";
import { type Ref, useState } from "react";
import { Pressable, ScrollView, TextInput, View, type TextInputInstance } from "react-native";

import { Avatar, Button, Icon, KEYBOARD_DISMISS_PROPS, Sheet, Skeleton, Text } from "@/components/ui";
import { useApi, unwrap } from "@/lib/api/client";
import { useDjSearch } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { CreateDjInput, Dj } from "@/lib/api/types";
import { artistPickName, type ArtistPick, type DraftLineupEntry } from "./draft";
import { CircleIcon, FieldLabel, INPUT_CLASS, LinedInput, NO_WEB_OUTLINE, SheetRow } from "./fields";

// The night's DJs: ticking off who you caught, adding artists, and a few
// words about each set.

// Fixed row height so the dropdown can cap itself at exactly five rows.
const RESULT_ROW_HEIGHT = 64;
const VISIBLE_RESULT_ROWS = 5;

// "Who did you catch?": every DJ on the log as a checklist. Listed DJs (from
// the night's lineup) tick on and off; unticking one you added takes them
// off. A ticked DJ can have a few words about their set, and a hand-made
// artist can be edited.
export function CaughtList({
  lineup,
  onToggle,
  onChange,
  onEdit,
}: {
  lineup: DraftLineupEntry[];
  onToggle: (entry: DraftLineupEntry) => void;
  onChange: (key: string, changes: Partial<DraftLineupEntry>) => void;
  onEdit: (entry: DraftLineupEntry) => (() => void) | undefined;
}) {
  if (!lineup.length) return null;
  return (
    <View className="border border-white/10 bg-zine-panel/90">
      {lineup.map((entry) => {
        const name = artistPickName(entry.pick);
        const edit = onEdit(entry);
        const writing = entry.reviewing || !!entry.reviewText;
        return (
          <View key={entry.key} className="border-b border-white/10 px-3 py-3">
            <View className="flex-row items-center gap-3">
              <Pressable
                onPress={() => onToggle(entry)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: entry.caught }}
                accessibilityLabel={name}
                className="flex-1 flex-row items-center gap-3 active:opacity-70"
              >
                <View
                  className={`h-6 w-6 items-center justify-center border-2 ${
                    entry.caught ? "border-primary bg-primary" : "border-paper/50"
                  }`}
                >
                  {entry.caught && <Icon name="checkmark" size={16} className="text-paper" />}
                </View>
                <Text numberOfLines={1} variant="display" className="flex-1 text-xl leading-6 text-paper">
                  {name}
                </Text>
              </Pressable>
              {!!edit && (
                <Pressable onPress={edit} hitSlop={8}>
                  <Text variant="display" className="text-sm text-paper underline">
                    Edit
                  </Text>
                </Pressable>
              )}
            </View>
            {entry.caught &&
              (writing ? (
                <View className="ml-9 mt-2">
                  <LinedInput
                    value={entry.reviewText}
                    onChangeText={(reviewText) => onChange(entry.key, { reviewText })}
                    placeholder={`How was ${name}'s set?`}
                    lines={2}
                    vocabulary={[name]}
                    autoFocus={entry.reviewing && !entry.reviewText}
                  />
                </View>
              ) : (
                <Pressable
                  onPress={() => onChange(entry.key, { reviewing: true })}
                  hitSlop={6}
                  className="ml-9 mt-1.5 flex-row items-center gap-1.5 self-start active:opacity-70"
                >
                  <Icon name="pencil" size={13} className="text-paper/60" />
                  <Text className="text-sm text-paper/60">Say something about their set</Text>
                </Pressable>
              ))}
          </View>
        );
      })}
    </View>
  );
}

// ---- Adding a DJ -------------------------------------------------------

const COMMUNITY_ADDED_LABEL = "Added by the community";

// Spotify-backed artists are the norm; only call out community-added ones.
function djSubtitle(dj: Dj) {
  const genres = dj.genres?.join(", ") ?? "";
  if (dj.spotifyId) return genres;
  return genres ? `${COMMUNITY_ADDED_LABEL} · ${genres}` : COMMUNITY_ADDED_LABEL;
}

function ArtistResultRow({
  name,
  imageUrl,
  subtitle,
  onPress,
}: {
  name: string;
  imageUrl?: string | null;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{ height: RESULT_ROW_HEIGHT }}
      className="flex-row items-center gap-3 border-b border-white/10 px-4 active:bg-primary/20"
    >
      <Avatar uri={imageUrl} name={name} size={40} />
      <View className="flex-1">
        <Text numberOfLines={1} variant="display" className="text-lg leading-5 text-paper">
          {name}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} variant="label" className="mt-0.5 text-[10px] text-paper/60">
            {subtitle}
          </Text>
        )}
      </View>
    </Pressable>
  );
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
        <View className="border-x-2 border-b-2 border-paper/80 bg-zine-panel">
          <ScrollView
            style={{ maxHeight: RESULT_ROW_HEIGHT * VISIBLE_RESULT_ROWS }}
            nestedScrollEnabled
            {...KEYBOARD_DISMISS_PROPS}
          >
            {showSkeleton && (
              <View
                style={{ height: RESULT_ROW_HEIGHT }}
                className="flex-row items-center gap-3 border-b border-white/10 px-4"
              >
                <Skeleton className="h-10 w-10" />
                <View>
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="mt-1.5 h-3 w-24" />
                </View>
              </View>
            )}
            {showNoResults && (
              <View style={{ height: RESULT_ROW_HEIGHT }} className="justify-center border-b border-white/10 px-4">
                <Text className="text-paper/60">No results found for &ldquo;{query}&rdquo;</Text>
              </View>
            )}
            {rows.map((row) =>
              row.type === "existing" ? (
                <ArtistResultRow
                  key={`local-${row.dj.id}`}
                  name={row.dj.name}
                  imageUrl={row.dj.imageUrl}
                  subtitle={djSubtitle(row.dj)}
                  onPress={() => onSelect(row)}
                />
              ) : (
                <ArtistResultRow
                  key={`spotify-${row.input.spotifyId}`}
                  name={row.input.name}
                  imageUrl={row.input.imageUrl}
                  subtitle={row.input.genres?.join(", ") ?? ""}
                  onPress={() => onSelect(row)}
                />
              ),
            )}
          </ScrollView>
          <SheetRow left={<CircleIcon name="add" />} title={`Create artist “${query}”`} plain onPress={onCreate} />
        </View>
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
