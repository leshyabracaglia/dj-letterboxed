import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Linking, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Button,
  Card,
  CardSeparator,
  FadeInView,
  FitText,
  Icon,
  LoadingFade,
  paperAt,
  Photo,
  SectionTitle,
  Skeleton,
  Stamp,
  Text,
  useIsDesktopWeb,
  usePageContentStyle,
  usePageGutter,
} from "@/components/ui";
import { DetailPage } from "@/components/DetailPage";
import { NightStamp } from "@/components/NightStamp";
import { SpotifyMark } from "@/components/SpotifyMark";
import { ReviewTags } from "@/components/ReviewTags";
import { TrackRow } from "@/components/TrackRow";
import { unwrap, useApi } from "@/lib/api/client";
import { useDjDetail } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import { parseDateInputValue, plural, toDateInputValue } from "@/lib/format";
import { shortDayLabel } from "@/components/log/draft";
import type { DjDetail, RAEvent, Review } from "@/lib/api/types";
import { getNightTitle, nightDateParts } from "@/lib/review";
import { ROUTES } from "@/lib/routes";
import { colors } from "@/lib/colors";
import { track } from "@/lib/analytics";

const HERO_HEIGHT = 280;

function BackButton() {
  const { top } = useSafeAreaInsets();
  const gutter = usePageGutter();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.BROWSE))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      className="absolute z-10 h-14 w-14 items-center justify-center bg-black/85 active:opacity-80"
      style={{ top: top + 12, left: gutter }}
    >
      <Icon name="chevron-back" size={24} className="text-paper" />
    </Pressable>
  );
}

function Hero({ imageUrl, showBack }: { imageUrl: string | null; showBack: boolean }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ height: HERO_HEIGHT + top }}>
      <LinearGradient colors={[colors.photo["hero-from"], colors.photo["hero-to"]]} style={StyleSheet.absoluteFill} />
      <Photo uri={imageUrl} placeholderClassName="bg-transparent" silhouetteClassName="text-photo-silhouette" />
      {showBack && <BackButton />}
    </View>
  );
}

const BIO_LINES = 3;
const BIO_LINE_HEIGHT = 24; // leading-6

// The bio clamped to a few lines, with a "Read more" toggle when it runs
// longer. Overflow is found by measuring an invisible unclamped copy, since
// onTextLayout doesn't fire on web.
// `source` credits where it's from when it isn't the DJ's own (RA's
// description of them), linking to their page there.
function DjBio({ bio, source }: { bio: string; source?: { name: string; url: string | null } }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  return (
    <View className="pr-28">
      <View>
        <Text
          className="pointer-events-none absolute left-0 right-0 text-base leading-6 text-paper opacity-0"
          onLayout={(e) => setOverflows(e.nativeEvent.layout.height > BIO_LINES * BIO_LINE_HEIGHT + 1)}
          aria-hidden
        >
          {bio}
        </Text>
        <Text className="text-base leading-6 text-paper" numberOfLines={expanded ? undefined : BIO_LINES}>
          {bio}
        </Text>
      </View>
      {overflows && (
        <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8} className="mt-1 self-start active:opacity-70">
          <Text variant="display" className="text-lg text-zine-red-ink">
            {expanded ? "Show less" : "Read more"}
          </Text>
        </Pressable>
      )}
      {!!source && (
        <Pressable
          onPress={() => {
            if (!source.url) return;
            track("link_opened", { to: "ra_artist" });
            void Linking.openURL(source.url);
          }}
          disabled={!source.url}
          accessibilityRole={source.url ? "link" : undefined}
          hitSlop={8}
          className="mt-1.5 self-start active:opacity-70"
        >
          <Text variant="label" size="sm" className="text-paper/60">
            From {source.name}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// A DJ's Resident Advisor gigs and RA's short description of them: one
// request, shared by the name band and the Gigs card.
function useDjGigs(slug: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.djs.gigs(slug),
    queryFn: () => unwrap(api.GET("/api/djs/{slug}/gigs", { params: { path: { slug } } })),
    staleTime: 30 * 60 * 1000,
  });
}

function SpotifyLink({ spotifyId }: { spotifyId: string }) {
  return (
    <Pressable
      onPress={() => {
        track("link_opened", { to: "spotify_artist" });
        void Linking.openURL(`https://open.spotify.com/artist/${spotifyId}`);
      }}
      accessibilityRole="link"
      className="mt-3 flex-row items-center gap-2 self-start active:opacity-70"
    >
      <SpotifyMark />
      <Text variant="display" className="text-lg text-paper">
        Listen on Spotify
      </Text>
    </Pressable>
  );
}

function NameBand({ data }: { data: DjDetail }) {
  const gutter = usePageGutter();
  const { data: ra } = useDjGigs(data.dj.slug);
  return (
    <View className="z-10 bg-zine-red pb-8 pt-4" style={{ paddingHorizontal: gutter }}>
      <FitText fontSize={72} numberOfLines={3} className="text-paper">
        {data.dj.name}
      </FitText>
      {!!data.dj.genres?.length && (
        <Text variant="display" className="mt-2 text-xl text-zine-red-ink">
          {data.dj.genres.slice(0, 3).join(" · ")}
        </Text>
      )}
      {data.dj.bio ? (
        <>
          <View className="mt-2" />
          <DjBio bio={data.dj.bio} />
        </>
      ) : (
        !!ra?.about && (
          <>
            <View className="mt-2" />
            <DjBio bio={ra.about} source={{ name: "Resident Advisor", url: ra.artistUrl }} />
          </>
        )
      )}
      {!!data.dj.spotifyId && <SpotifyLink spotifyId={data.dj.spotifyId} />}
      <View className="absolute -bottom-12" style={{ right: gutter - 8 }}>
        <Stamp
          label={String(data.timesSeen)}
          rim="SEEN · FRONT LEFT · "
          size={124}
          color="purple"
          rotate={-4}
          accessibilityLabel={`Seen ${plural(data.timesSeen, "time")}`}
        />
      </View>
    </View>
  );
}

// How people describe the DJ's sets, in a few sentences Claude wrote from
// everyone's write-ups of them (once at least two people have written about
// them). Made in the background: while the server answers "pending" this
// asks again, and until it's ready nothing shows.
function useDjSummary(slug: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.djs.summary(slug),
    queryFn: () => unwrap(api.GET("/api/djs/{slug}/summary", { params: { path: { slug } } })),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
  });
}

function DjSummary({ summary, setsRead }: { summary: string; setsRead: number }) {
  return (
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="display" className="text-base text-paper/70">
          How people describe their sets
        </Text>
        <Text variant="label" size="xs" className="text-paper/50">
          AI · from {plural(setsRead, "write-up")}
        </Text>
      </View>
      <Text className="text-base leading-6 text-paper">{summary}</Text>
    </View>
  );
}

// How people describe the DJ, from what they've logged: a summary of what
// people wrote about their sets, the most-liked words about one of them,
// where they're seen most, and the tags on their nights. Nothing shows until
// someone's logged them.
function Portrait({ portrait, slug }: { portrait: DjDetail["portrait"]; slug: string }) {
  const { pullQuote, venues, descriptors } = portrait;
  const { data: summary } = useDjSummary(slug);
  const summaryText = summary?.status === "ready" ? summary.summary : null;
  if (!summaryText && !pullQuote && !venues.length && !descriptors.length) return null;
  return (
    <Card tint="accent" className="gap-4">
      {!!summaryText && <DjSummary summary={summaryText} setsRead={summary?.setsRead ?? 0} />}
      {!!pullQuote && (
        <Pressable onPress={() => router.push(ROUTES.REVIEW_DETAIL(pullQuote.reviewId))} className="active:opacity-80">
          <Text className="text-xl italic leading-7 text-paper">“{pullQuote.text}”</Text>
          <Text variant="display" className="mt-1 text-base text-zine-red-ink">
            — @{pullQuote.user.username}
          </Text>
        </Pressable>
      )}
      {!!venues.length && (
        <View className="gap-1">
          <Text variant="display" className="text-base text-paper/70">
            Seen most at
          </Text>
          <Text variant="display" className="text-xl leading-6 text-paper">
            {venues.map((venue, i) => (
              <Text key={venue.venueId}>
                {!!i && " · "}
                <Text onPress={() => router.push(ROUTES.VENUE(venue.venueId))} className="underline">
                  {venue.name}
                </Text>
              </Text>
            ))}
          </Text>
        </View>
      )}
      {!!descriptors.length && (
        <View className="gap-2">
          <Text variant="display" className="text-base text-paper/70">
            How people describe their nights
          </Text>
          <ReviewTags tags={descriptors.map((d) => d.name)} />
        </View>
      )}
    </Card>
  );
}

// How many gigs each way (coming up, just played) the card lists before
// leaving the rest to RA.
const GIGS_SHOWN = 5;

// Where the DJ is playing and just played, a month either side of today,
// from Resident Advisor (found by their name). Nothing shows when RA has no
// gigs for them.
function Gigs({ slug }: { slug: string }) {
  const { data } = useDjGigs(slug);
  if (!data?.gigs.length) return null;
  const today = toDateInputValue(new Date());
  const upcoming = data.gigs.filter((gig) => gig.date >= today).slice(0, GIGS_SHOWN);
  const past = data.gigs
    .filter((gig) => gig.date < today)
    .reverse()
    .slice(0, GIGS_SHOWN);
  const artistUrl = data.artistUrl;
  return (
    <Card className="gap-4 bg-zine-panel">
      <Text variant="display" className="text-xl text-paper/70">
        Gigs
      </Text>
      {!!upcoming.length && <GigGroup title="Coming up" gigs={upcoming} />}
      {!!past.length && <GigGroup title="Last month" gigs={past} />}
      {!!artistUrl && (
        <Pressable
          onPress={() => {
            track("link_opened", { to: "ra_artist" });
            void Linking.openURL(artistUrl);
          }}
          accessibilityRole="link"
          className="self-start active:opacity-70"
        >
          <Text variant="label" size="sm" className="text-paper/70 underline">
            All gigs on Resident Advisor
          </Text>
        </Pressable>
      )}
    </Card>
  );
}

function GigGroup({ title, gigs }: { title: string; gigs: RAEvent[] }) {
  return (
    <View className="gap-3">
      <Text variant="label" size="md" className="text-zine-red-ink">
        {title}
      </Text>
      {gigs.map((gig) => {
        const day = parseDateInputValue(gig.date);
        const place = [gig.venue.name, gig.venue.area].filter(Boolean).join(" · ");
        return (
          <Pressable
            key={gig.id}
            onPress={() => {
              track("link_opened", { to: "ra_event" });
              void Linking.openURL(gig.url);
            }}
            accessibilityRole="link"
            className="flex-row gap-3 active:opacity-70"
          >
            <Text variant="label" size="sm" className="w-20 pt-1 text-paper/70">
              {day ? shortDayLabel(day) : gig.date}
            </Text>
            <View className="flex-1">
              <Text variant="display" className="text-lg leading-6 text-paper" numberOfLines={2}>
                {place || gig.title}
              </Text>
              {!!place && !!gig.title && (
                <Text className="text-sm text-paper/60" numberOfLines={1}>
                  {gig.title}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// The tracks people highlighted from the DJ's sets, most picked first and
// numbered; until anyone has, a nudge to be the first.
function TopTracks({ tracks, name }: { tracks: DjDetail["topTracks"]; name: string }) {
  return (
    <Card className="gap-4 bg-zine-panel">
      <Text variant="display" className="text-xl text-paper/70">
        Tracks people loved
      </Text>
      {!tracks.length && (
        <Text className="text-sm text-paper/60">
          Nobody&apos;s picked a track from {name}&apos;s sets yet. Add the ones that stuck with you when you log a
          night.
        </Text>
      )}
      {tracks.map(({ track, picks }, i) => (
        <View key={track.id} className="flex-row items-center gap-3">
          <Text variant="display" className="w-6 text-[28px] leading-8 text-zine-red-ink">
            {i + 1}
          </Text>
          <View className="flex-1">
            <TrackRow
              track={track}
              noteLines={2}
              trailing={
                picks > 1 && (
                  <Text
                    variant="display"
                    className="text-lg text-paper/70"
                    accessibilityLabel={`Picked on ${picks} nights`}
                  >
                    ×{picks}
                  </Text>
                )
              }
            />
          </View>
        </View>
      ))}
    </Card>
  );
}

// A night the DJ was on the lineup of: what the reviewer said about the
// DJ's set, or - when they only wrote about the night as a whole - the
// night's.
function DjNightRow({ review, djId, index }: { review: Review; djId: string; index: number }) {
  const where = getNightTitle(review);
  const set = review.lineup.find((entry) => entry.dj.id === djId && !!entry.reviewText);
  const reviewText = set ? set.reviewText : review.reviewText;
  const meta = [...(review.user ? [`@${review.user.username}`] : []), ...nightDateParts(review, { wholeNight: !set })];
  const paper = paperAt(index);
  return (
    <Card href={ROUTES.REVIEW_DETAIL(review.id, { tint: paper.tint })} tint={paper.tint}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <Text variant="display" className={`text-3xl leading-9 ${paper.textClassName}`} numberOfLines={1}>
            {where}
          </Text>
          <Text variant="label" size="md" className={paper.inkClassName}>
            {meta.join(" · ")}
          </Text>
        </View>
        <NightStamp review={review} size={52} />
      </View>
      {!!reviewText && (
        <Text className={`mt-2 text-base leading-6 ${paper.textClassName}`} numberOfLines={4}>
          {reviewText}
        </Text>
      )}
      {!!review.tags.length && (
        <View className="mt-3">
          <ReviewTags tags={review.tags} limit={3} light={paper.light} />
        </View>
      )}
    </Card>
  );
}

// A DJ nobody's logged yet (opened from a Spotify search, say): the page is
// theirs to start.
function FirstLog({ dj }: { dj: DjDetail["dj"] }) {
  return (
    <Card blank tint="accent" className="items-center gap-3 py-6">
      <Text variant="display" className="text-center text-2xl leading-7 text-paper">
        Nobody&apos;s logged {dj.name} yet
      </Text>
      <Text className="text-center text-sm text-paper/70">
        Seen them play? Log the night and this page starts with you.
      </Text>
      <Button onPress={() => router.push(ROUTES.REVIEW_WITH_DJ(dj.slug))} className="mt-1 px-5 py-3">
        <Text variant="display" className="text-xl text-paper">
          Log a night with {dj.name}
        </Text>
      </Button>
    </Card>
  );
}

function DjProfileSkeleton() {
  const contentStyle = usePageContentStyle();
  const gutter = usePageGutter();
  const isDesktopWeb = useIsDesktopWeb();
  return (
    <>
      <Hero imageUrl={null} showBack={!isDesktopWeb} />
      {/* The name band, already its own near-black, with the seen stamp. */}
      <LoadingFade className="z-10 bg-zine-red pb-8 pt-4" style={{ paddingHorizontal: gutter }}>
        <Skeleton className="h-16 w-56" />
        <Skeleton className="mt-3 h-5 w-40" />
        <Skeleton className="mt-3 h-4 w-3/4" />
        <Skeleton className="mt-2 h-4 w-1/2" />
        <View className="absolute -bottom-12" style={{ right: gutter - 8 }}>
          <Skeleton className="h-[112px] w-[112px] rounded-full" />
        </View>
      </LoadingFade>
      <View style={[contentStyle, { paddingTop: 72 }]} className="gap-4">
        {/* How people describe them. */}
        <Card blank tint="accent" className="gap-3">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="mt-1 h-4 w-28" />
        </Card>
        {/* Tracks people loved. */}
        <Card blank className="gap-4">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 3 }).map((_, i) => (
            <View key={i} className="flex-row items-center gap-3">
              <Skeleton className="h-7 w-5" />
              <Skeleton className="h-12 w-12" />
              <View className="flex-1 gap-1.5">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
              </View>
            </View>
          ))}
        </Card>
      </View>
    </>
  );
}

export default function DjProfileScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useDjDetail(slug);
  const isDesktopWeb = useIsDesktopWeb();

  // Desktop web keeps its top navbar (the stack header); phones lose the
  // header so the photo runs full-bleed, with a floating back key instead.
  // The not-found state keeps the header, for its back button.
  const fullBleed = !isDesktopWeb && !query.error;
  return (
    <DetailPage
      fullBleed={fullBleed}
      screenOptions={{ headerShown: !fullBleed }}
      query={query}
      title={(data) => data.dj.name}
      skeleton={<DjProfileSkeleton />}
      missing="This DJ isn't on Front Left."
    >
      {(data) => <DjProfileList data={data} />}
    </DetailPage>
  );
}

function DjProfileList({ data }: { data: DjDetail }) {
  const contentStyle = usePageContentStyle();
  const isDesktopWeb = useIsDesktopWeb();

  return (
    <FlatList
      data={data.recentReviews}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <>
          <Hero imageUrl={data.dj.imageUrl} showBack={!isDesktopWeb} />
          <FadeInView className="z-10">
            <NameBand data={data} />
          </FadeInView>
          <View style={[contentStyle, { paddingTop: 72, paddingBottom: 0 }]} className="gap-4">
            <Portrait portrait={data.portrait} slug={data.dj.slug} />
            <TopTracks tracks={data.topTracks} name={data.dj.name} />
            <Gigs slug={data.dj.slug} />
            <SectionTitle>Recent logs</SectionTitle>
          </View>
          <View className="h-2" />
        </>
      }
      renderItem={({ item, index }) => (
        <View style={{ paddingHorizontal: contentStyle.paddingHorizontal }}>
          <DjNightRow review={item} djId={data.dj.id} index={index} />
        </View>
      )}
      ItemSeparatorComponent={CardSeparator}
      ListFooterComponent={<View style={{ height: contentStyle.paddingBottom }} />}
      ListEmptyComponent={
        <View className="mt-2" style={{ paddingHorizontal: contentStyle.paddingHorizontal }}>
          <FirstLog dj={data.dj} />
        </View>
      }
    />
  );
}
