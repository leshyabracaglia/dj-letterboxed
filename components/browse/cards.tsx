import type { ReactNode } from "react";
import { Link } from "expo-router";
import { Image, Pressable, View } from "react-native";

import { FollowButton } from "@/components/FollowButton";
import { PassportMark } from "@/components/PassportMark";
import {
  Card,
  type CardTint,
  EmptyState,
  FitText,
  GenreTags,
  Icon,
  Photo,
  Skeleton,
  skeletonTone,
  Stamp,
  Text,
} from "@/components/ui";
import type { Dj, EventSummary, User, VenueSummary } from "@/lib/api/types";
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
          {!!venue.city && (
            <View className="flex-row items-center gap-1">
              <Icon name="location-sharp" size={11} className="text-primary-dark" />
              <Text variant="label" className="text-[10px] text-primary-dark" numberOfLines={1}>
                {venue.city}
              </Text>
            </View>
          )}
          <FitText fontSize={30} numberOfLines={2} className="uppercase text-paper" headline>
            {venue.name}
          </FitText>
          {!!street && street !== venue.name && (
            <Text variant="label" className="text-[10px] text-paper/45" numberOfLines={1}>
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
          accessibilityLabel={`${plural(venue.reviewCount, "night")} logged at ${venue.name}`}
        />
      </View>
    </Card>
  );
}

// An event ("Innervisions NY") with its totals across every night of it,
// and its flyer when it was logged from Resident Advisor.
export function EventCard({ event }: { event: EventSummary }) {
  return (
    <Card href={ROUTES.EVENT(event.slug)} tint="accent">
      <View className="flex-row items-center gap-3">
        {!!event.imageUrl && <Photo uri={event.imageUrl} width={64} height={72} framed rotate={-2} />}
        <View className="flex-1">
          <Text variant="display" className="text-3xl leading-8 text-paper">
            {event.name}
          </Text>
          <Text variant="display" className="mt-1 text-base text-zine-red-ink">
            {plural(event.reviewCount, "night")} logged
          </Text>
        </View>
        <Stamp
          star
          rim="LOGGED · BEATBOXD · "
          size={52}
          accessibilityLabel={`${plural(event.reviewCount, "night")} logged`}
        />
      </View>
    </Card>
  );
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
            <View className="flex-row items-baseline gap-2">
              <Text variant="display" className="shrink text-[22px] leading-[22px] text-paper" numberOfLines={1}>
                @{user.username}
              </Text>
              {!!user.city && (
                <View className="shrink-0 flex-row items-center gap-0.5">
                  <Icon name="location-sharp" size={11} className="text-primary-dark" />
                  <Text variant="display" className="text-base leading-4 text-primary-dark" numberOfLines={1}>
                    {user.city}
                  </Text>
                </View>
              )}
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

export function Hairline() {
  return <View className="h-px bg-paper/[0.12]" />;
}

// `stamp` for venues: a stamp on the right instead of a photo on the left.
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
