import { Link, useLocalSearchParams } from "expo-router";
import { FlatList, Linking, Pressable, View } from "react-native";

import { DetailPage } from "@/components/DetailPage";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import { SectionHead } from "@/components/SectionHead";
import {
  Avatar,
  EmptyState,
  FadeInView,
  FitText,
  Icon,
  PaperCardSeparator,
  Skeleton,
  Stamp,
  StampSlot,
  Text,
  usePageContentStyle,
} from "@/components/ui";
import { useVenueDetail } from "@/lib/api/hooks";
import type { VenueDetail } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

// The club's name in Anton under where it is, its street in small print,
// and Google's credit when the details came from Places.
function VenueHeading({ venue }: { venue: VenueDetail["venue"] }) {
  const street = venue.address?.split(",")[0]?.trim();
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-1">
        <Icon name="location-sharp" size={12} className="text-primary-dark" />
        <Text variant="label" className="text-[11px] text-primary-dark" numberOfLines={1}>
          {venue.city ?? "Venue"}
        </Text>
      </View>
      <FitText fontSize={60} numberOfLines={3} className="uppercase text-paper" headline>
        {venue.name}
      </FitText>
      {!!street && street !== venue.name && (
        <Text variant="label" className="text-[11px] text-paper/55" numberOfLines={2}>
          {venue.address}
        </Text>
      )}
      <MapsButton venue={venue} />
      {/* Google's terms require crediting Places data wherever it's shown. */}
      {!!venue.googlePlaceId && (
        <Text variant="label" className="text-[9px] text-paper/30">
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
      onPress={() => void Linking.openURL(url)}
      accessibilityRole="link"
      className="mt-2 flex-row items-center gap-2 self-start border-2 border-paper/80 px-3 py-2 active:bg-paper/10"
    >
      <Icon name="location-sharp" size={14} className="text-paper" />
      <Text variant="label" className="text-[11px] text-paper">
        View in Google Maps
      </Text>
      <Icon name="arrow-forward" size={13} className="text-paper/70" />
    </Pressable>
  );
}

// One of the counts across the page: the number over its printed label.
function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View className="flex-1 items-center">
      <Text className="pt-1.5 font-numeric text-[40px] leading-[42px] text-paper">{value}</Text>
      <Text variant="label" className="text-[10px] text-paper/50">
        {label}
      </Text>
    </View>
  );
}

function VenueStats({ data }: { data: VenueDetail }) {
  return (
    <View className="mt-6 flex-row border-y border-paper/15 py-3">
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
      className={`mt-6 flex-row items-center gap-4 border-2 p-4 ${visits ? "border-primary bg-primary/10" : "border-dashed border-paper/20"}`}
    >
      {visits ? (
        <Stamp
          label={[String(visits), visits === 1 ? "night" : "nights"]}
          rim={`${venue.name} · ${venue.city ? `${venue.city} · ` : ""}`}
          size={72}
          accessibilityLabel={`In your passport, ${plural(visits, "night")}`}
        />
      ) : (
        <StampSlot label="?" size={72} />
      )}
      <View className="flex-1 gap-1">
        <Text variant="display" className="text-2xl leading-7 text-paper">
          {visits ? "In your passport" : "Not in your passport yet"}
        </Text>
        <Text variant="label" className="text-[10px] leading-4 text-paper/55">
          {visits
            ? `You've been ${visits === 1 ? "once" : `${visits} times`}`
            : "Check in or log a night here to stamp it"}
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
    <View className="mt-8 gap-3">
      <SectionHead title="Friends who've been" meta={plural(friends.length, "friend")} />
      <View className="flex-row flex-wrap gap-4">
        {friends.map((friend) => (
          <Link key={friend.id} href={ROUTES.USER(friend.username)} asChild>
            <Pressable className="items-center gap-1.5 active:opacity-80" accessibilityLabel={`@${friend.username}`}>
              <Avatar uri={friend.avatarUrl} name={friend.username} size={48} />
              <Text variant="label" className="max-w-16 text-[9px] text-paper/70" numberOfLines={1}>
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
      <Skeleton className="mt-6 h-[72px] w-full" />
      <View className="mt-8" />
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
            <View className="mt-8">
              <SectionHead title="Recent nights" />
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
