import { View } from "react-native";

import { FollowCount, ProfileIdentity } from "@/components/ProfileHeader";
import { DJ_RANKING_TYPES, Passport, SeenDjs } from "@/components/StatsSummary";
import { Photo, Stat } from "@/components/ui";
import type { Dj, UserStats } from "@/lib/api/types";

// A profile a year of nights out in, drawn with the profile's own pieces, so
// someone signed out sees what theirs becomes: the sign-up sheet's
// "Get your passport", from the Profile tab.

const PHOTO_SIZE = 112;
const JOINED = "2026-01-10T12:00:00Z";

function sampleDj(name: string): Dj {
  const slug = name.toLowerCase().replace(/\s+/g, "-");
  return {
    id: slug,
    slug,
    name,
    bio: null,
    genres: [],
    imageUrl: null,
    spotifyId: null,
    createdByUserId: null,
    createdAt: JOINED,
    updatedAt: JOINED,
  };
}

// First visit first, as the API sends a passport: the last three show.
const VISITS: [name: string, city: string, firstVisitAt: string][] = [
  ["Nowadays", "Brooklyn, NY", "2026-01-17"],
  ["Good Room", "Brooklyn, NY", "2026-02-07"],
  ["Elsewhere", "Brooklyn, NY", "2026-02-28"],
  ["Berghain", "Berlin, Germany", "2026-03-21"],
  ["://about blank", "Berlin, Germany", "2026-03-22"],
  ["Public Records", "Brooklyn, NY", "2026-04-11"],
  ["Phonox", "London, UK", "2026-05-02"],
  ["Basing House", "London, UK", "2026-05-03"],
  ["Knockdown Center", "Queens, NY", "2026-05-30"],
  ["Fabric", "London, UK", "2026-06-13"],
  ["Tresor", "Berlin, Germany", "2026-10-10"],
  ["Basement", "Queens, NY", "2026-11-08"],
];

const STATS: UserStats = {
  totalReviews: 31,
  uniqueDjs: 48,
  favoriteVenues: [],
  passport: VISITS.map(([name, city, firstVisitAt]) => ({
    venueId: name,
    name,
    city,
    firstVisitAt: `${firstVisitAt}T22:00:00Z`,
    nights: 1,
  })),
  topDjs: [
    { dj: sampleDj("Honey Dijon"), timesSeen: 6 },
    { dj: sampleDj("Joy Orbison"), timesSeen: 4 },
    { dj: sampleDj("Ben UFO"), timesSeen: 4 },
    { dj: sampleDj("Objekt"), timesSeen: 3 },
  ],
  recentDjs: [],
};

/** A filled-in profile to look at, not use: nothing in it is tappable. */
export function SampleProfile() {
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel="A sample profile: 31 nights, 48 DJs and 12 clubs, with a passport of club stamps"
    >
      <View className="flex-row items-center gap-4">
        <View className="border-4 border-paper bg-zine-panel">
          <Photo width={PHOTO_SIZE} />
        </View>
        <View className="flex-1 items-start gap-1.5">
          <ProfileIdentity username="yourname" city="Brooklyn" createdAt={JOINED} />
          <View className="flex-row flex-wrap items-center gap-x-4">
            <FollowCount count={64} word="followers" />
            <FollowCount count={52} word="following" />
          </View>
        </View>
      </View>
      <View className="mt-4 flex-row border-t border-paper/15 pb-0.5 pt-1.5">
        <Stat value={STATS.totalReviews} label="nights" />
        <Stat value={STATS.uniqueDjs} label="DJs" />
        <Stat value={STATS.passport.length} label="clubs" />
      </View>
      <View className="mt-3 border-t border-white/10 pt-3">
        <SeenDjs stats={STATS} initial={DJ_RANKING_TYPES.MOST} />
        <View className="mt-3" />
        <Passport stamps={STATS.passport} seeAll={false} />
      </View>
    </View>
  );
}
