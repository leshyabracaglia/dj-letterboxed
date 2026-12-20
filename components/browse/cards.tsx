import type { ReactNode } from "react";
import { Link, router } from "expo-router";
import { ActivityIndicator, Image, Pressable, View } from "react-native";

import { FollowButton } from "@/components/FollowButton";
import { SpotifyMark } from "@/components/SpotifyMark";
import { PassportMark } from "@/components/PassportMark";
import {
  BentoTitle,
  Card,
  type CardTint,
  EmptyState,
  FitText,
  FlyerArt,
  GenreTags,
  Photo,
  PlaceLabel,
  PressScale,
  Skeleton,
  skeletonTone,
  Stamp,
  Text,
} from "@/components/ui";
import { track } from "@/lib/analytics";
import { errorMessage } from "@/lib/api/client";
import { useDjFromSpotify } from "@/lib/api/hooks";
import type { Dj, EventSummary, SpotifyArtist, User, VenueSummary } from "@/lib/api/types";
import { colors } from "@/lib/colors";
import { showAlert } from "@/lib/dialog";
import { plural } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

// The rows on Browse's tabs, and what a tab shows while loading or empty.

export function DjCard({ dj }: { dj: Dj }) {
  return (
    <Card href={ROUTES.DJ(dj.slug)} tint="primary">
      <View className="flex-row items-center gap-4">
        <Photo uri={dj.imageUrl} width={64} height={72} framed rotate={-2} />
        <View className="flex-1">
          <Text variant="display" className="text-3xl leading-8 text-paper" numberOfLines={2}>
            {dj.name}
          </Text>
          {!!dj.genres?.length && (
            <View className="mt-1.5">
              <GenreTags genres={dj.genres} limit={3} />
            </View>
          )}
        </View>
      </View>
    </Card>
  );
}

// A Spotify artist who isn't on Front Left yet, in the same frame as a DJ:
// opening them adds them (from Spotify's own data) and goes to their page.
export function SpotifyDjCard({ artist }: { artist: SpotifyArtist }) {
  const fromSpotify = useDjFromSpotify();
  const open = () =>
    fromSpotify.mutate(artist.spotifyId, {
      onSuccess: (dj) => {
        track("dj_opened_from_spotify");
        router.push(ROUTES.DJ(dj.slug));
      },
      onError: (err) => showAlert("Couldn't open this artist", errorMessage(err, "Try again in a moment.")),
    });
  return (
    <PressScale
      onPress={open}
      disabled={fromSpotify.isPending}
      accessibilityRole="link"
      accessibilityLabel={`${artist.name}, on Spotify`}
    >
      <Card tint="primary">
        <View className="flex-row items-center gap-4">
          <Photo uri={artist.imageUrl} width={64} height={72} framed rotate={-2} />
          <View className="flex-1">
            <Text variant="display" className="text-3xl leading-8 text-paper" numberOfLines={2}>
              {artist.name}
            </Text>
            {!!artist.genres.length && (
              <View className="mt-1.5">
                <GenreTags genres={artist.genres} limit={3} />
              </View>
            )}
            <View className="mt-2 flex-row items-center gap-1.5">
              <SpotifyMark size={14} />
              <Text variant="label" size="sm" className="text-paper/70">
                On Spotify · not logged yet
              </Text>
            </View>
          </View>
          {fromSpotify.isPending && <ActivityIndicator color={colors.paper} />}
        </View>
      </Card>
    </PressScale>
  );
}

// A club as a ticket: its name big in Anton, where it is in small print
// (and, signed in, whether it's in your passport), and
// a passport stamp with its name round the rim and how many nights people
// have logged there in the middle.
export function VenueCard({ venue }: { venue: VenueSummary }) {
  const street = venue.address?.split(",")[0]?.trim();
  return (
    <Card href={ROUTES.VENUE(venue.id)}>
      <View className="flex-row items-center gap-4">
        <View className="flex-1 gap-1.5">
          {!!venue.city && <PlaceLabel>{venue.city}</PlaceLabel>}
          <FitText fontSize={30} numberOfLines={2} className="uppercase text-paper" headline>
            {venue.name}
          </FitText>
          {!!street && street !== venue.name && (
            <Text variant="label" size="sm" className="text-paper/45" numberOfLines={1}>
              {street}
            </Text>
          )}
          {!!venue.yourVisits && (
            <View className="mt-1">
              <PassportMark visits={venue.yourVisits} />
            </View>
          )}
        </View>
        <Stamp
          label={[String(venue.reviewCount), venue.reviewCount === 1 ? "night" : "nights"]}
          rim={`${venue.name} · ${venue.city ? `${venue.city} · ` : ""}`}
          size={66}
          rotate={-8}
          backed
          accessibilityLabel={`${plural(venue.reviewCount, "night")} logged at ${venue.name}`}
        />
      </View>
    </Card>
  );
}

// An event ("Innervisions NY") with its totals across every night of it,
// and its flyer when it was logged from Resident Advisor.
export function EventCard({ event }: { event: EventSummary }) {
  const nights = plural(event.reviewCount, "night");
  return (
    <Card href={ROUTES.EVENT(event.slug)} tint="accent">
      <View className="flex-row items-center gap-4">
        {!!event.imageUrl && <Photo uri={event.imageUrl} width={56} height={72} framed />}
        <View className="flex-1 gap-1.5">
          {!!event.topVenue && <PlaceLabel>{event.topVenue}</PlaceLabel>}
          <FitText fontSize={30} numberOfLines={2} className="uppercase text-paper" headline>
            {event.name}
          </FitText>
          {!!event.lastSeenAt && (
            <Text variant="label" size="sm" className="text-paper/45" numberOfLines={1}>
              Last logged {lastLogged(event.lastSeenAt)}
            </Text>
          )}
        </View>
        <Stamp
          label={[String(event.reviewCount), event.reviewCount === 1 ? "night" : "nights"]}
          rim={`${event.name} · `}
          size={66}
          rotate={-8}
          backed
          accessibilityLabel={`${nights} logged`}
        />
      </View>
    </Card>
  );
}

// Every event with nothing searched, as a wall of flyers in two columns,
// like a club's noticeboard: each flyer framed in white with how many nights
// of it were logged stamped over its corner, its name printed under it. The
// flyers alternate tall and square, so the columns fall out of step.
const WALL_RATIOS = [3 / 4, 1, 4 / 5, 3 / 4, 1, 5 / 6];

function EventPoster({ event, index }: { event: EventSummary; index: number }) {
  return (
    <PressScale
      onPress={() => router.push(ROUTES.EVENT(event.slug))}
      accessibilityRole="link"
      accessibilityLabel={event.name}
    >
      <View className="border-[3px] border-paper bg-paper shadow-md shadow-black/50">
        <View style={{ aspectRatio: WALL_RATIOS[index % WALL_RATIOS.length] }} className="overflow-hidden">
          <FlyerArt uri={event.imageUrl} title={event.name} index={index} size={72} />
        </View>
      </View>
      <View className="absolute -right-2" style={{ top: -10 }}>
        <Stamp
          label={[String(event.reviewCount), event.reviewCount === 1 ? "night" : "nights"]}
          rim={`${event.name} · `}
          size={52}
          rotate={index % 2 ? 8 : -8}
          backed
          accessibilityLabel={`${plural(event.reviewCount, "night")} logged`}
        />
      </View>
      <View className="mt-2 gap-0.5">
        <BentoTitle size={19}>{event.name}</BentoTitle>
        {!!event.topVenue && <PlaceLabel>{event.topVenue}</PlaceLabel>}
        {!!event.lastSeenAt && (
          <Text variant="label" size="xs" className="text-paper/45" numberOfLines={1}>
            Last logged {lastLogged(event.lastSeenAt)}
          </Text>
        )}
      </View>
    </PressScale>
  );
}

export function EventWall({ events }: { events: EventSummary[] }) {
  const columns = [0, 1].map((col) =>
    events.map((event, index) => ({ event, index })).filter(({ index }) => index % 2 === col),
  );
  return (
    <View className="flex-row gap-4 pt-2">
      {columns.map((column, col) => (
        <View key={col} className="flex-1 gap-6">
          {column.map(({ event, index }) => (
            <EventPoster key={event.id} event={event} index={index} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function EventWallSkeleton() {
  return (
    <View className="flex-row gap-4 pt-2">
      {[0, 1].map((col) => (
        <View key={col} className="flex-1 gap-6">
          {[0, 1, 2].map((row) => (
            <View key={row} className="gap-2">
              <View style={{ aspectRatio: WALL_RATIOS[(row * 2 + col) % WALL_RATIOS.length] }}>
                <Skeleton className="h-full w-full" />
              </View>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

// "8 Nov" this year, "Nov 2025" before.
function lastLogged(iso: string): string {
  const date = new Date(iso);
  return date.getFullYear() === new Date().getFullYear()
    ? `${date.getDate()} ${date.toLocaleDateString(undefined, { month: "short" })}`
    : date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

const ROW_PHOTO = 62;

// A person as a row straight on the wall (the list splits rows with
// hairlines): their photo, their name with where they're based beside it, a
// line of their bio and, for a suggestion, who you know that follows them.
// Not one Link around the row: a pressable (the follow button) nested in a
// Link would trigger both, so only the photo/name side navigates.
export function UserRow({ user, isSelf, followedBy }: { user: User; isSelf: boolean; followedBy?: string }) {
  return (
    <View className="flex-row items-center gap-3 py-3.5">
      <Link href={ROUTES.USER(user.username)} asChild>
        <Pressable className="flex-1 flex-row items-center gap-3.5 active:opacity-80">
          {/* Framed like the photo on their profile: square, white border,
              their initial in pixel type when there's no picture. */}
          <View className="border-[3px] border-paper bg-zine-panel shadow-md shadow-black/50">
            {user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={{ width: ROW_PHOTO, height: ROW_PHOTO }}
                resizeMode="cover"
              />
            ) : (
              <View className="items-center justify-center" style={{ width: ROW_PHOTO, height: ROW_PHOTO }}>
                <Text variant="display" className="text-4xl uppercase text-paper/70">
                  {user.username.slice(0, 1)}
                </Text>
              </View>
            )}
          </View>
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <Text variant="display" className="shrink text-[22px] leading-[22px] text-paper" numberOfLines={1}>
                @{user.username}
              </Text>
              {!!user.city && <PlaceLabel>{user.city}</PlaceLabel>}
            </View>
            {!!user.bio && (
              <Text className="text-[13px] leading-[18px] text-paper/80" numberOfLines={1}>
                {user.bio}
              </Text>
            )}
            {!!followedBy && (
              <Text className="text-xs text-paper/55" numberOfLines={1}>
                {followedBy}
              </Text>
            )}
          </View>
        </Pressable>
      </Link>
      {!isSelf && <FollowButton userId={user.id} />}
    </View>
  );
}

// `stamp` for venues and events: a stamp on the right instead of a photo on
// the left.
export function BrowseCardSkeleton({ tint, stamp = false }: { tint: CardTint; stamp?: boolean }) {
  const tone = skeletonTone(tint);
  return (
    <View className="gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} blank tint={tint}>
          <View className="flex-row items-center gap-4">
            {tint !== "accent" && !stamp && <Skeleton tone={tone} className="h-[72px] w-16" />}
            <View className="flex-1">
              <Skeleton tone={tone} className="h-7 w-40" />
              <Skeleton tone={tone} className="mt-2 h-4 w-28" />
            </View>
            {stamp && <Skeleton tone={tone} className="h-[66px] w-[66px] rounded-full" />}
          </View>
        </Card>
      ))}
    </View>
  );
}

// What a list shows with no rows: its skeleton while loading, else a message.
export function ListEmpty({ loading, skeleton, message }: { loading: boolean; skeleton: ReactNode; message: string }) {
  if (loading) return skeleton;
  return (
    <View className="mt-10">
      <EmptyState message={message} />
    </View>
  );
}

export function SuggestionsLabel({ label }: { label: string }) {
  return (
    <Text variant="display" className="text-xl text-paper/80">
      {label}
    </Text>
  );
}
