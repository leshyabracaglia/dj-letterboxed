import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { ListFormSheet } from "./ListFormSheet";
import { Avatar, Button, Icon, KEYBOARD_DISMISS_PROPS, SectionTitle, Sheet, Skeleton, Stamp, Text } from "./ui";
import { router } from "expo-router";

import { errorMessage, unwrap, useApi } from "@/lib/api/client";
import { useUserLists, useUserStats } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import { useCurrentUser } from "@/lib/auth";
import { plural } from "@/lib/format";
import type { Dj, UserStats } from "@/lib/api/types";
import { ROUTES } from "@/lib/routes";
import { colors } from "@/lib/colors";
import { track } from "@/lib/analytics";

export const DJ_RANKING_TYPES = {
  RECENT: "recent",
  MOST: "most",
};

type DjRankingType = (typeof DJ_RANKING_TYPES)[keyof typeof DJ_RANKING_TYPES];

const DJ_RANKING_TYPE_OPTIONS: { value: DjRankingType; label: string }[] = [
  { value: DJ_RANKING_TYPES.RECENT, label: "Recently seen" },
  { value: DJ_RANKING_TYPES.MOST, label: "Most seen" },
];

// The stats carry one row of DJs for each tab; the rest open in a sheet.
const DJS_PER_ROW = 4;

// "Sep 14", in the device's locale; "Sep 2024" for an earlier year.
function shortDate(iso: string) {
  const date = new Date(iso);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(
    undefined,
    thisYear ? { day: "numeric", month: "short" } : { month: "short", year: "numeric" },
  );
}

// A DJ's photo and name over a small label (`children`), a quarter of the
// row wide.
function DjTile({ dj, onPress, children }: { dj: Dj; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" className="w-1/4 items-center px-1">
      <Avatar uri={dj.imageUrl} name={dj.name} size={56} />
      <Text variant="display" className="mt-1 text-center text-base leading-5 text-paper" numberOfLines={1}>
        {dj.name}
      </Text>
      <Text variant="label" size="sm" className="mt-0.5 text-paper/50">
        {children}
      </Text>
    </Pressable>
  );
}

function TimesSeen({ count }: { count: number }) {
  return (
    <>
      Seen{" "}
      <Text variant="label" size="sm" className="text-paper">
        {count}
      </Text>
    </>
  );
}

/** Recently or most seen DJs, four to a row, under tabs, with all of them
 * in a sheet. Also the sign-up sheet's sample profile (`initial` "most"
 * there, and no `username`, so no See all). */
export function SeenDjs({
  stats,
  username,
  initial = DJ_RANKING_TYPES.RECENT,
}: {
  stats: UserStats;
  username?: string;
  initial?: DjRankingType;
}) {
  const [open, setOpen] = useState(false);
  const [selectedRankingType, setSelectedRankingType] = useState<DjRankingType>(initial);

  return (
    <View>
      <View className="flex-row items-center gap-4">
        {DJ_RANKING_TYPE_OPTIONS.map((rankOption) => {
          const isSelected = rankOption.value === selectedRankingType;
          return (
            <Pressable
              key={rankOption.value}
              onPress={() => setSelectedRankingType(rankOption.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              hitSlop={6}
            >
              <Text variant="display" className={`text-xl ${isSelected ? "text-paper underline" : "text-paper/40"}`}>
                {rankOption.label}
              </Text>
            </Pressable>
          );
        })}
        {!!username && stats.uniqueDjs > DJS_PER_ROW && (
          <Pressable
            onPress={() => setOpen(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="See all DJs"
            className="ml-auto"
          >
            <Text variant="label" size="md" className="text-paper/70 underline">
              See all
            </Text>
          </Pressable>
        )}
      </View>
      <View className="mt-2 flex-row">
        {selectedRankingType === DJ_RANKING_TYPES.RECENT &&
          stats.recentDjs.map(({ dj, lastSeenAt }) => (
            <DjTile key={dj.id} dj={dj} onPress={() => router.push(ROUTES.DJ(dj.slug))}>
              {shortDate(lastSeenAt)}
            </DjTile>
          ))}
        {selectedRankingType === DJ_RANKING_TYPES.MOST &&
          stats.topDjs.map(({ dj, timesSeen }) => (
            <DjTile key={dj.id} dj={dj} onPress={() => router.push(ROUTES.DJ(dj.slug))}>
              <TimesSeen count={timesSeen} />
            </DjTile>
          ))}
      </View>
      {open && !!username && (
        <SeenDjsSheet
          username={username}
          total={stats.uniqueDjs}
          rankingType={selectedRankingType}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}

// Every DJ they've seen, in the order of the tab it was opened from.
function SeenDjsSheet({
  username,
  total,
  rankingType,
  onClose,
}: {
  username: string;
  total: number;
  rankingType: DjRankingType;
  onClose: () => void;
}) {
  const api = useApi();
  const { data, error } = useQuery({
    queryKey: queryKeys.users.seenDjs(username),
    queryFn: () => unwrap(api.GET("/api/users/{username}/djs", { params: { path: { username } } })),
  });
  const isMost = rankingType === DJ_RANKING_TYPES.MOST;
  // They come most recent first, which also settles ties for most seen.
  const djs = isMost ? [...(data?.items ?? [])].sort((a, b) => b.timesSeen - a.timesSeen) : data?.items;
  const title = DJ_RANKING_TYPE_OPTIONS.find((option) => option.value === rankingType)?.label ?? "";

  return (
    <Sheet title={title} tag={plural(data?.items.length ?? total, "DJ")} onClose={onClose}>
      <FlatList
        className="shrink"
        contentContainerClassName="px-3 pb-4"
        columnWrapperClassName="mb-4"
        numColumns={DJS_PER_ROW}
        data={djs}
        keyExtractor={({ dj }) => dj.id}
        renderItem={({ item: { dj, timesSeen, lastSeenAt } }) => (
          <DjTile
            dj={dj}
            onPress={() => {
              onClose();
              router.push(ROUTES.DJ(dj.slug));
            }}
          >
            {isMost ? <TimesSeen count={timesSeen} /> : shortDate(lastSeenAt)}
          </DjTile>
        )}
        ListEmptyComponent={
          error ? (
            <Text className="px-1 text-danger-dark">{errorMessage(error, "Couldn't load their DJs")}</Text>
          ) : (
            <View className="flex-row flex-wrap gap-y-4">
              {Array.from({ length: Math.min(total, DJS_PER_ROW * 3) }).map((_, i) => (
                <View key={i} className="w-1/4 items-center gap-2">
                  <Skeleton className="h-14 w-14" />
                  <Skeleton className="h-4 w-16" />
                </View>
              ))}
            </View>
          )
        }
      />
    </Sheet>
  );
}

// Stamps land a little crooked, each its own way.
const PASSPORT_TILTS = [-8, 5, -3, 9, -6, 3];

type Visit = UserStats["passport"][number];

/** A passport stamp's accessible description: the venue and how they've been. */
function visitLabel(stamp: Visit): string {
  return `${stamp.name}: ${stamp.nights ? plural(stamp.nights, "night") : "checked in"}`;
}

/** The city a stamp's rim names: the first part of "Brooklyn, NY". */
function stampCity(stamp: Visit): string {
  return stamp.city?.split(",")[0] ?? "FRONT LEFT";
}

const MAX_FAVORITE_VENUES = 3;

// The clubs they've pinned, as big stamps; their own profile can pick them
// from their passport.
// Favorite clubs on the profile are switched off for now. Picks people
// already made stay saved (favorite_venues), so turning this back on shows
// them again.
const SHOW_FAVORITE_VENUES = false;

function FavoriteVenues({ stats, username, isSelf }: { stats: UserStats; username: string; isSelf: boolean }) {
  const [editing, setEditing] = useState(false);
  const favorites = stats.favoriteVenues;
  if (!favorites.length && !isSelf) return null;
  return (
    <View>
      <View className="flex-row items-center justify-between">
        <Text variant="display" className="text-xl text-paper/85">
          Favorite clubs
        </Text>
        {isSelf && !!stats.passport.length && (
          <Pressable onPress={() => setEditing(true)} hitSlop={8} accessibilityRole="button">
            <Text variant="display" className="text-base text-paper/70 underline">
              {favorites.length ? "Edit" : "Pick yours"}
            </Text>
          </Pressable>
        )}
      </View>
      {favorites.length ? (
        <View className="mt-2 flex-row gap-3">
          {favorites.map((stamp, i) => (
            <Pressable
              key={stamp.venueId}
              onPress={() => router.push(ROUTES.VENUE(stamp.venueId))}
              accessibilityRole="link"
              className="active:opacity-80"
            >
              <View className="w-[104px] items-center gap-2">
                <Stamp
                  star
                  rim={`${stamp.name} · ${stampCity(stamp)} · `}
                  size={100}
                  color={i % 2 ? "purple" : "red"}
                  rotate={PASSPORT_TILTS[i]}
                  backed
                  accessibilityLabel={`Favorite #${i + 1}, ${visitLabel(stamp)}`}
                />
                <Text variant="display" className="text-center text-base leading-5 text-paper" numberOfLines={2}>
                  {stamp.name}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text className="mt-1 text-sm text-paper/60">
          {stats.passport.length
            ? "Pin up to three clubs you love."
            : "Log a night or check in somewhere to pin your favorite clubs."}
        </Text>
      )}
      {editing && (
        <FavoriteVenuesSheet
          username={username}
          passport={stats.passport}
          current={favorites.map((stamp) => stamp.venueId)}
          onClose={() => setEditing(false)}
        />
      )}
    </View>
  );
}

// Picking favorite clubs from everywhere they've been: tap in the order to
// show them, tap again to unpin.
function FavoriteVenuesSheet({
  username,
  passport,
  current,
  onClose,
}: {
  username: string;
  passport: Visit[];
  current: string[];
  onClose: () => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const toggle = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < MAX_FAVORITE_VENUES ? [...prev, id] : prev,
    );

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const result = await unwrap(api.PATCH("/api/users/me/favorite-venues", { body: { venueIds: selected } }));
      track("favorite_venues_updated", { count: selected.length });
      queryClient.setQueryData<UserStats>(queryKeys.users.stats(username), (old) =>
        old ? { ...old, favoriteVenues: result.items } : old,
      );
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save your favorites"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title="Favorite clubs" tag={`${selected.length} of ${MAX_FAVORITE_VENUES}`} onClose={onClose}>
      <Text className="px-4 text-sm text-paper/60">Tap in the order you want them shown. Tap again to unpin.</Text>
      <ScrollView className="mt-3 shrink" {...KEYBOARD_DISMISS_PROPS}>
        {passport.map((stamp) => {
          const rank = selected.indexOf(stamp.venueId);
          return (
            <Pressable
              key={stamp.venueId}
              onPress={() => toggle(stamp.venueId)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rank !== -1 }}
              className={`flex-row items-center gap-3 border-b border-white/10 px-4 py-3 active:bg-zine-purple/20 ${
                rank !== -1 ? "bg-zine-purple/20" : ""
              }`}
            >
              <View className="flex-1">
                <Text variant="display" className="text-lg leading-5 text-paper">
                  {stamp.name}
                </Text>
                <Text className="text-xs text-paper/60">
                  {[stamp.city, stamp.nights ? plural(stamp.nights, "night") : "Checked in"]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              {rank !== -1 ? (
                <Text className="font-numeric text-xl text-paper">#{rank + 1}</Text>
              ) : (
                <Icon name="add" size={18} className="text-paper/50" />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      <View className="gap-2 px-4 pt-3">
        {!!error && <Text className="text-danger-dark">{error}</Text>}
        <Button onPress={save} disabled={saving} className="py-3">
          <Text variant="display" className="text-xl text-paper">
            {saving ? "Saving…" : "Save"}
          </Text>
        </Button>
      </View>
    </Sheet>
  );
}

// Their lists, each with a strip of the DJs on it; their own profile can
// start one.
function Lists({ username, isSelf }: { username: string; isSelf: boolean }) {
  const { data: lists } = useUserLists(username);
  const [creating, setCreating] = useState(false);
  // Nothing at all until there's a list (one's started from "+ List" on any
  // night); then the header, and New list on your own.
  if (!lists?.length) return null;
  return (
    <View>
      <SectionTitle
        meta={plural(lists.length, "list")}
        action={isSelf ? { label: "New list", onPress: () => setCreating(true) } : undefined}
      >
        Lists
      </SectionTitle>
      <View className="mt-2 gap-2">
        {lists.map((list) => (
          <Pressable
            key={list.id}
            onPress={() => router.push(ROUTES.LIST(list.id))}
            accessibilityRole="link"
            className="flex-row items-center gap-3 border border-white/10 bg-zine-panel/90 p-3 active:opacity-80"
          >
            <View className="flex-row">
              {list.coverImages.slice(0, 3).map((uri, i) => (
                <View key={uri} style={{ marginLeft: i ? -14 : 0 }}>
                  <Avatar uri={uri} name={list.title} size={36} />
                </View>
              ))}
              {!list.coverImages.length && <Icon name="list" size={28} className="text-paper/60" />}
            </View>
            <View className="flex-1">
              <Text variant="display" className="text-xl leading-6 text-paper" numberOfLines={1}>
                {list.title}
              </Text>
              <Text variant="label" size="sm" className="text-paper/50">
                {plural(list.itemCount, "entry", "entries")}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      {creating && (
        <ListFormSheet
          onSaved={(list) => {
            setCreating(false);
            router.push(ROUTES.LIST(list.id));
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </View>
  );
}

// How many of the newest passport stamps the profile shows; the rest open
// in a sheet.
const PASSPORT_SHOWN = 3;

// "08 NOV 26", the date inked on a passport stamp.
function stampDate(iso: string) {
  const date = new Date(iso);
  const month = date.toLocaleDateString(undefined, { month: "short" });
  const year = String(date.getFullYear() % 100).padStart(2, "0");
  return `${String(date.getDate()).padStart(2, "0")} ${month} ${year}`.toUpperCase();
}

// The inks a passport takes turns through, like a real one stamped at
// different borders: an outlined double ring, a violet box, a white seal, a
// dashed box and a violet seal, each landing at its own angle.
const STAMP_INKS = [
  { shape: "ring", tilt: -5 },
  { shape: "box", tilt: 4 },
  { shape: "seal", tilt: -3 },
  { shape: "dashed", tilt: 2 },
  { shape: "violet", tilt: -7 },
] as const;

const ROUND_STAMP_SIZE = 92;
const BOX_STAMP_WIDTH = 118;
const BOX_STAMP_HEIGHT = 74;

// One club's stamp, inked on the dark wall: its name, its city (so a
// passport from travelling reads where each club is), and the date of the
// first visit. `index` is its place in
// the passport, oldest first, so a stamp keeps its ink as new ones land.
// A stamp's ink and size from its place in the passport.
function stampInk(index: number) {
  const { shape, tilt } = STAMP_INKS[index % STAMP_INKS.length];
  const round = shape === "ring" || shape === "seal" || shape === "violet";
  return { shape, tilt, round, width: round ? ROUND_STAMP_SIZE : BOX_STAMP_WIDTH };
}

// `scale` shrinks it (and its type) to fit a narrow row.
function PassportStamp({
  stamp,
  index,
  onPress,
  scale = 1,
}: {
  stamp: Visit;
  index: number;
  onPress: () => void;
  scale?: number;
}) {
  const { shape, tilt, round, width: fullWidth } = stampInk(index);
  const width = fullWidth * scale;
  const height = (round ? ROUND_STAMP_SIZE : BOX_STAMP_HEIGHT) * scale;
  // White ink, but the violet box in a lighter violet that reads on black,
  // and the seal flipped to black on white so it stands apart from the ring.
  const ink = shape === "box" ? colors.accent : shape === "seal" ? colors.ink : colors.paper;
  const fill = shape === "seal" ? colors.paper : shape === "violet" ? colors.primary : "transparent";
  // Size the name so its longest word fits across the stamp (Jersey 10 runs
  // about half an em wide); longer names wrap onto a second line.
  const textWidth = width * (round ? 0.68 : 0.84);
  const longestWord = Math.max(1, ...stamp.name.split(/\s+/).map((word) => word.length));
  const nameSize = Math.max(11 * scale, Math.min(18 * scale, textWidth / (longestWord * 0.5)));
  const city = stamp.city ? stampCity(stamp) : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={visitLabel(stamp)}
      className="active:opacity-80"
      style={{ transform: [{ rotate: `${tilt}deg` }] }}
    >
      <View
        style={{
          width,
          height,
          borderRadius: round ? width / 2 : 0,
          borderWidth: shape === "seal" || shape === "violet" ? 0 : 2,
          borderStyle: shape === "dashed" ? "dashed" : "solid",
          borderColor: ink,
          backgroundColor: fill,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: (width - textWidth) / 2,
        }}
      >
        {round && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 5 * scale,
              left: 5 * scale,
              right: 5 * scale,
              bottom: 5 * scale,
              borderRadius: width,
              borderWidth: 1.5,
              borderColor: ink,
            }}
          />
        )}
        <Text
          variant="display"
          className="text-center uppercase"
          style={{ color: ink, fontSize: nameSize, lineHeight: nameSize * 1.05 }}
          numberOfLines={2}
        >
          {stamp.name}
        </Text>
        {!!city && (
          <Text
            variant="display"
            className="text-center uppercase"
            style={{ color: ink, fontSize: 10 * scale, lineHeight: 12 * scale }}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {city}
          </Text>
        )}
        <Text
          variant="display"
          className="text-center uppercase"
          style={{ color: ink, fontSize: 10 * scale, lineHeight: 12 * scale }}
          numberOfLines={1}
        >
          {stampDate(stamp.firstVisitAt)}
        </Text>
      </View>
    </Pressable>
  );
}

// Narrowest gap between stamps in a spread row.
const SPREAD_MIN_GAP = 8;

// A page of the passport: the stamps inked across the wall,
// newest first. `total` is how many stamps the whole passport has, so each
// keeps the ink of its place in it. `spread` sets them in one row across the
// full width with equal gaps (the profile's newest few), shrunk to fit a
// narrow phone, or from the left when there are only one or two; the full
// passport's rows line up from the left, so a short last row doesn't fly
// apart.
function PassportPage({
  stamps,
  total,
  onPress,
  spread = false,
}: {
  stamps: Visit[];
  total: number;
  onPress: (stamp: Visit) => void;
  spread?: boolean;
}) {
  const [rowWidth, setRowWidth] = useState(0);
  const index = (i: number) => total - 1 - i;

  if (spread) {
    const natural =
      stamps.reduce((sum, _, i) => sum + stampInk(index(i)).width, 0) + SPREAD_MIN_GAP * (stamps.length - 1);
    const scale = rowWidth ? Math.min(1, rowWidth / natural) : 1;
    return (
      <View
        onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
        // A full row spreads to the edges; one or two stamps line up from
        // the left like the full passport's rows.
        className={`flex-row items-center py-3 ${stamps.length > 2 ? "justify-between" : "gap-4"}`}
      >
        {stamps.map((stamp, i) => (
          <PassportStamp
            key={stamp.venueId}
            stamp={stamp}
            index={index(i)}
            scale={scale}
            onPress={() => onPress(stamp)}
          />
        ))}
      </View>
    );
  }

  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-5 py-3">
      {stamps.map((stamp, i) => (
        <PassportStamp key={stamp.venueId} stamp={stamp} index={index(i)} onPress={() => onPress(stamp)} />
      ))}
    </View>
  );
}

/** Every club they've been to (logged a night at or checked in at), as
 * passport entry stamps, newest first: the newest few on the profile, all
 * of them in a sheet (none with `seeAll` off, for a sample profile). */
export function Passport({ stamps, seeAll = true }: { stamps: UserStats["passport"]; seeAll?: boolean }) {
  const [open, setOpen] = useState(false);
  const newestFirst = [...stamps].reverse();
  const cities = new Set(stamps.map((stamp) => stamp.city?.split(",")[0].trim().toLowerCase()).filter(Boolean));
  const visit = (stamp: Visit) => {
    setOpen(false);
    router.push(ROUTES.VENUE(stamp.venueId));
  };
  return (
    <View>
      <SectionTitle
        meta={[plural(stamps.length, "club"), cities.size && plural(cities.size, "city", "cities")]
          .filter(Boolean)
          .join(" · ")}
        action={
          seeAll && stamps.length > PASSPORT_SHOWN ? { label: "See all", onPress: () => setOpen(true) } : undefined
        }
      >
        Passport
      </SectionTitle>
      <View className="mt-3">
        <PassportPage spread stamps={newestFirst.slice(0, PASSPORT_SHOWN)} total={stamps.length} onPress={visit} />
      </View>
      {open && (
        <Sheet title="Passport" tag={plural(stamps.length, "club")} onClose={() => setOpen(false)}>
          <ScrollView className="mt-3 shrink" contentContainerClassName="px-4 pb-4 pt-2">
            <PassportPage stamps={newestFirst} total={stamps.length} onPress={visit} />
          </ScrollView>
        </Sheet>
      )}
    </View>
  );
}

/** Profile stats below the counts row: recently/most seen DJs and the
 * passport of venues they've been to. The
 * optional `favorites` slot (FavoritesShowcase, currently unused) renders
 * above them. */
export function StatsSummary({ username, favorites }: { username: string; favorites?: ReactNode }) {
  const { data: stats } = useUserStats(username);
  const { me } = useCurrentUser();
  const isSelf = me?.username === username;

  if (!stats) {
    return (
      <View className="gap-6 border-t border-white/10 pt-3">
        {/* Favorite clubs: big round stamps. */}
        <View className="gap-2">
          <Skeleton className="h-5 w-32" />
          <View className="flex-row gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <View key={i} className="w-[104px] items-center gap-2">
                <Skeleton className="h-[100px] w-[100px] rounded-full" />
                <Skeleton className="h-4 w-20" />
              </View>
            ))}
          </View>
        </View>
        {/* The passport: a page of stamps. */}
        <View className="gap-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-[132px] w-full" />
        </View>
      </View>
    );
  }

  const hasDjs = !!stats.recentDjs?.length || !!stats.topDjs.length;
  if (!favorites && !hasDjs && !stats.passport.length && !isSelf) return null;

  return (
    <View className="border-t border-white/10 pt-3">
      {favorites}

      {hasDjs && (
        <View className={favorites ? "mt-3" : ""}>
          <SeenDjs stats={stats} username={username} />
        </View>
      )}

      {SHOW_FAVORITE_VENUES && (
        <View className="mt-3">
          <FavoriteVenues stats={stats} username={username} isSelf={isSelf} />
        </View>
      )}

      {!!stats.passport.length && (
        <View className="mt-3">
          <Passport stamps={stats.passport} />
        </View>
      )}

      <View className="mt-3">
        <Lists username={username} isSelf={isSelf} />
      </View>
    </View>
  );
}
