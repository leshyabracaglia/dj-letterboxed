import { Link, useLocalSearchParams } from "expo-router";
import { FlatList, Linking, Pressable, View } from "react-native";

import { DetailPage } from "@/components/DetailPage";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import {
  Avatar,
  EmptyState,
  FadeInView,
  FitText,
  Icon,
  PaperCardSeparator,
  PlaceLabel,
  SectionTitle,
  Skeleton,
  Stamp,
  Stat,
  StampSlot,
  Text,
  usePageContentStyle,
} from "@/components/ui";
import { useVenueDetail } from "@/lib/api/hooks";
import type { VenueDetail } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { track } from "@/lib/analytics";

// The club's name in Anton under where it is, its street in small print,
// and Google's credit when the details came from Places.
function VenueHeading({ venue }: { venue: VenueDetail["venue"] }) {
  const street = venue.address?.split(",")[0]?.trim();
  return (
    <View className="gap-1.5">
      <PlaceLabel size="md">{venue.city ?? "Venue"}</PlaceLabel>
      <FitText fontSize={60} numberOfLines={3} className="uppercase text-paper" headline>
        {venue.name}
      </FitText>
      {!!street && street !== venue.name && (
        <Text variant="label" size="md" className="text-paper/55" numberOfLines={2}>
          {venue.address}
        </Text>
      )}
      <MapsButton venue={venue} />
      {/* Google's terms require crediting Places data wherever it's shown. */}
      {!!venue.googlePlaceId && (
        <Text variant="label" size="xs" className="text-paper/30">
          Venue details from Google Maps
        </Text>
      )}
    </View>
  );
}

// The venue in Google Maps (the app when it's installed): the exact place
// for one picked from Google Places, else a search for its name and address.
// Left out for a typed-in venue with no address, where a search would guess.
function mapsUrl(venue: VenueDetail["venue"]): string | null {
  if (!venue.googlePlaceId && !venue.address) return null;
  const query = encodeURIComponent([venue.name, venue.address ?? venue.city].filter(Boolean).join(", "));
  const place = venue.googlePlaceId ? `&query_place_id=${encodeURIComponent(venue.googlePlaceId)}` : "";
  return `https://www.google.com/maps/search/?api=1&query=${query}${place}`;
}

function MapsButton({ venue }: { venue: VenueDetail["venue"] }) {
  const url = mapsUrl(venue);
  if (!url) return null;
  return (
    <Pressable
      onPress={() => {
        track("link_opened", { to: "google_maps" });
        void Linking.openURL(url);
      }}
      accessibilityRole="link"
      className="mt-2 flex-row items-center gap-2 self-start border-2 border-paper/80 px-3 py-2 active:bg-paper/10"
    >
      <Icon name="location-sharp" size={14} className="text-paper" />
      <Text variant="label" size="md" className="text-paper">
        View in Google Maps
      </Text>
      <Icon name="arrow-forward" size={13} className="text-paper/70" />
    </Pressable>
  );
}

function VenueStats({ data }: { data: VenueDetail }) {
  return (
    <View className="mt-4 flex-row border-y border-paper/15 py-2.5">
      <Stat value={data.venue.reviewCount} label={data.venue.reviewCount === 1 ? "Night" : "Nights"} />
      <Stat value={data.checkIns.people} label="Checked in" />
    </View>
  );
}

// Whether this club is in your passport (signed in only): its stamp, inked,
// with how many times you've been, or an empty slot waiting for one.
function YourPassport({ venue }: { venue: VenueDetail["venue"] }) {
  const visits = venue.yourVisits;
  if (visits === undefined) return null;
  return (
    <View
      className={`mt-4 flex-row items-center gap-3 border-2 px-3 py-2.5 ${visits ? "border-primary bg-primary/10" : "border-dashed border-paper/20"}`}
    >
      {visits ? (
        <Stamp
          label={String(visits)}
          rim={`${venue.name} · ${venue.city ? `${venue.city} · ` : ""}`}
          size={52}
          accessibilityLabel={`In your passport, ${plural(visits, "night")}`}
        />
      ) : (
        <StampSlot label="?" size={52} />
      )}
      <View className="flex-1 gap-0.5">
        <Text variant="display" className="text-xl leading-6 text-paper">
          {visits ? "In your passport" : "Not in your passport yet"}
        </Text>
        <Text variant="label" size="sm" className="leading-4 text-paper/55">
          {visits ? `You've been ${visits === 1 ? "once" : `${visits} times`}` : "Check in or log a night to stamp it"}
        </Text>
      </View>
    </View>
  );
}

// Your friends who've checked in here, by face and name (only friends are
// named; see GET /api/venues/{id}).
function FriendsHere({ friends }: { friends: VenueDetail["checkIns"]["friends"] }) {
  if (!friends.length) return null;
  return (
    <View className="mt-6 gap-2.5">
      <SectionTitle meta={plural(friends.length, "friend")}>Friends who&apos;ve been</SectionTitle>
      <View className="flex-row flex-wrap gap-4">
        {friends.map((friend) => (
          <Link key={friend.id} href={ROUTES.USER(friend.username)} asChild>
            <Pressable className="items-center gap-1.5 active:opacity-80" accessibilityLabel={`@${friend.username}`}>
              <Avatar uri={friend.avatarUrl} name={friend.username} size={48} />
              <Text variant="label" size="xs" className="max-w-16 text-paper/70" numberOfLines={1}>
                @{friend.username}
              </Text>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

function VenueSkeleton() {
  const contentStyle = usePageContentStyle("roomy");

  return (
    <View style={contentStyle}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-3 h-14 w-60" />
      <Skeleton className="mt-3 h-3 w-40" />
      <Skeleton className="mt-4 h-[56px] w-full" />
      <View className="mt-6" />
      <ReviewCardSkeleton count={2} />
    </View>
  );
}

export default function VenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useVenueDetail(id);

  return (
    <DetailPage
      underHeader
      query={query}
      title={(data) => data.venue.name}
      skeleton={<VenueSkeleton />}
      missing="This venue isn't on Beatboxd."
    >
      {(data) => <VenueDetailList data={data} />}
    </DetailPage>
  );
}

function VenueDetailList({ data }: { data: VenueDetail }) {
  const contentStyle = usePageContentStyle("roomy");
  const { venue } = data;

  return (
    <FlatList
      contentContainerStyle={contentStyle}
      data={data.recentReviews}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => <ReviewCard review={item} index={index} />}
      ItemSeparatorComponent={PaperCardSeparator}
      ListHeaderComponent={
        <View>
          <FadeInView>
            <VenueHeading venue={venue} />
            <VenueStats data={data} />
            <YourPassport venue={venue} />
          </FadeInView>
          <FriendsHere friends={data.checkIns.friends} />
          {!!data.recentReviews.length && (
            <View className="mt-6">
              <SectionTitle>Recent nights</SectionTitle>
            </View>
          )}
          <View className="h-4" />
        </View>
      }
      ListEmptyComponent={
        <View className="mt-10">
          <EmptyState message="No nights logged at this venue yet." />
        </View>
      }
    />
  );
}
