import { Link, useLocalSearchParams } from "expo-router";
import { FlatList, Pressable, View } from "react-native";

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
      {/* Google's terms require crediting Places data wherever it's shown. */}
      {!!venue.googlePlaceId && (
        <Text variant="label" className="text-[9px] text-paper/30">
          Venue details from Google Maps
        </Text>
      )}
    </View>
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
      <Stat value={data.events.length} label={data.events.length === 1 ? "Event" : "Events"} />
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

// The named events people have logged here, as rows split by hairlines.
function EventsHere({ events }: { events: VenueDetail["events"] }) {
  if (!events.length) return null;
  return (
    <View className="mt-8 gap-1">
      <SectionHead title="Events here" meta={plural(events.length, "event")} />
      <View>
        {events.map((item, index) => (
          <FadeInView key={item.event.id} index={index}>
            <Link href={ROUTES.EVENT(item.event.slug)} asChild>
              <Pressable
                accessibilityLabel={`${item.event.name}, ${plural(item.reviewCount, "night")} logged here`}
                className={`flex-row items-center gap-3 py-3.5 active:opacity-70 ${index ? "border-t border-paper/10" : ""}`}
              >
                <Text variant="display" className="flex-1 text-2xl leading-7 text-paper" numberOfLines={2}>
                  {item.event.name}
                </Text>
                <Text variant="label" className="text-[10px] text-paper/50">
                  {plural(item.reviewCount, "night")}
                </Text>
                <Icon name="chevron-forward" size={16} className="text-paper/40" />
              </Pressable>
            </Link>
          </FadeInView>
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
          <EventsHere events={data.events} />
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
