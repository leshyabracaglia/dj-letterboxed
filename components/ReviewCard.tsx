import { Link, router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import {
  Avatar,
  Card,
  FadeInView,
  FitText,
  Icon,
  paperAt,
  PAPER_CARD_GAP,
  type Paper,
  Photo,
  Skeleton,
  skeletonTone,
  Tape,
  Text,
} from "./ui";

import type { LineupEntry, Review, ReviewTrack, User } from "@/lib/api/types";
import { formatReviewNumber, formatWhenInWeek, pluralWord } from "@/lib/format";
import { reviewedSets, reviewSubject, soloSet, tracksFrom } from "@/lib/review";
import { ROUTES } from "@/lib/routes";
import { NightStamp } from "./NightStamp";
import { ReviewTags } from "./ReviewTags";
import { TrackRow } from "./TrackRow";

// How many lineup photos a night card shows before "+N more".
const LINEUP_SHOWN = 3;
// How many DJ reviews a night card in a list shows before "+N more".
const SETS_SHOWN = 3;
// How many of a set's (or the night's) tracks a card in a list shows.
const TRACKS_SHOWN = 1;

// Tracks highlighted from a set or the night: on a list card the first
// TRACKS_SHOWN (note clamped) and a count of the rest; on the review's own
// page all of them, in full.
function Tracks({
  tracks,
  paper,
  expanded,
  trackExtra,
}: {
  tracks: ReviewTrack[];
  paper: Paper;
  expanded: boolean;
  trackExtra?: (track: ReviewTrack) => ReactNode;
}) {
  if (!tracks.length) return null;
  const shown = expanded ? tracks : tracks.slice(0, TRACKS_SHOWN);
  const hidden = tracks.length - shown.length;
  return (
    <View className="mt-2 gap-2">
      {shown.map((track) => (
        <View key={track.id}>
          {/* A named track on its own panel; an open ID boxed apart, so it
              stands out as a question. */}
          <View className={`p-2 ${track.title ? paper.trackClassName : paper.idClassName}`}>
            <TrackRow track={track} noteLines={expanded ? undefined : 2} light={paper.light || !track.title} />
          </View>
          {expanded && trackExtra?.(track)}
        </View>
      ))}
      {!!hidden && (
        <Text variant="label" size="md" className={paper.inkClassName}>
          +{hidden} more {pluralWord(hidden, "track")}
        </Text>
      )}
    </View>
  );
}

function PopularMark({ paper }: { paper: Paper }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name="flame" size={11} className={paper.textClassName} />
      <Text variant="label" size="md" className={paper.textClassName}>
        Popular
      </Text>
    </View>
  );
}

// The reviewer checked in at the venue that night (the review is verified).
function VerifiedMark({ paper }: { paper: Paper }) {
  return (
    <View
      accessible
      accessibilityLabel="Verified: checked in at the venue"
      className="flex-row items-center gap-1"
      testID="verified-mark"
    >
      <Icon name="checkmark-circle" size={12} className="text-primary" />
      <Text variant="label" size="md" className={paper.light ? "text-primary" : "text-paper"}>
        Verified
      </Text>
    </View>
  );
}

// The row printed across the top of a stub: its number across the app, and
// on the right whether it's verified, popular, or both. The date is on the
// night's stamp, and when in the week over the night's name.
function NumberRow({ review, paper }: { review: Review; paper: Paper }) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      <Text variant="label" size="md" className={`flex-1 ${paper.inkClassName}`}>
        {formatReviewNumber(review.number)}
      </Text>
      {review.isPopular && <PopularMark paper={paper} />}
      {review.verified && <VerifiedMark paper={paper} />}
    </View>
  );
}

// A full-width rule across the stub.
function Rule({ paper }: { paper: Paper }) {
  return <View className={`h-px ${paper.ruleClassName}`} />;
}

// The tear line above a stub's footer. React Native draws a one-sided dashed
// border unevenly, so it's a dashed box with all but its top edge clipped off.
function TearLine({ paper }: { paper: Paper }) {
  return (
    <View className="h-px overflow-hidden">
      <View className={`h-1 border border-dashed ${paper.light ? "border-ink/40" : "border-paper/30"}`} />
    </View>
  );
}

// Like and comment counts, read-only: liking and commenting happen on the
// review's own page.
function EngagementCounts({ review, paper }: { review: Review; paper: Paper }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-row items-center gap-1">
        <Icon name={review.isLikedByMe ? "heart" : "heart-outline"} size={14} className={paper.inkClassName} />
        <Text variant="label" className={`text-xs ${paper.inkClassName}`}>
          {review.likeCount}
        </Text>
      </View>
      <View className="flex-row items-center gap-1">
        <Icon name="chatbubble-outline" size={13} className={paper.inkClassName} />
        <Text variant="label" className={`text-xs ${paper.inkClassName}`}>
          {review.commentCount}
        </Text>
      </View>
    </View>
  );
}

// The review's tags, above the stub.
function CardTags({ review, paper, expanded }: { review: Review; paper: Paper; expanded: boolean }) {
  if (!review.tags.length) return null;
  return (
    <View className="mt-3">
      <ReviewTags tags={review.tags} limit={expanded ? undefined : 3} light={paper.light} />
    </View>
  );
}

// The stub's footer, under the tear line: who wrote it (linked to their
// profile) and who they were with, and on a list card the like and comment
// counts. Liking and commenting happen under the card on its own page.
function Stub({
  review,
  paper,
  expanded,
  clearStamp = false,
}: {
  review: Review;
  paper: Paper;
  expanded: boolean;
  // Leave room on the right for a stamp over the footer's corner.
  clearStamp?: boolean;
}) {
  return (
    <View>
      <TearLine paper={paper} />
      <View className={`flex-row items-center justify-between gap-3 py-3 pl-4 ${clearStamp ? "pr-24" : "pr-4"}`}>
        {review.user && <Reviewer user={review.user} tagged={review.taggedUsers} paper={paper} />}
        {!expanded && <EngagementCounts review={review} paper={paper} />}
      </View>
    </View>
  );
}

const AVATAR_SIZE = 22;

// Who wrote it: a small avatar and their @name, and who they tagged as
// being there.
function Reviewer({ user, tagged, paper }: { user: User; tagged: User[]; paper: Paper }) {
  return (
    <Pressable
      hitSlop={4}
      className="flex-1 flex-row items-center gap-2 active:opacity-80"
      onPress={(e) => {
        e.stopPropagation();
        router.push(ROUTES.USER(user.username));
      }}
    >
      <View className="overflow-hidden rounded-full" style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}>
        <Avatar uri={user.avatarUrl} name={user.username} size={AVATAR_SIZE} />
      </View>
      <View className="flex-1 flex-row items-baseline gap-2">
        <Text className={`font-mono font-bold text-xs ${paper.handleClassName}`} numberOfLines={1}>
          @{user.username}
        </Text>
        {!!tagged.length && (
          <Text className={`flex-1 font-mono text-xs ${paper.inkClassName}`} numberOfLines={1}>
            with {tagged.map((u) => `@${u.username}`).join(", ")}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

// Text that links to `href` on the review's own page; on a list card the
// whole card is already a link to the review, so it stays plain.
function MaybeLink({ href, expanded, children }: { href: Href | null; expanded: boolean; children: ReactNode }) {
  if (!expanded || !href) return <>{children}</>;
  return (
    <Link href={href} asChild>
      <Pressable className="active:opacity-80">{children}</Pressable>
    </Link>
  );
}

// "Event — Venue — Saturday night" printed above a DJ's name, each part linked on the
// review's page.
function WhereLine({
  review,
  set,
  paper,
  expanded,
}: {
  review: Review;
  set: LineupEntry;
  paper: Paper;
  expanded: boolean;
}) {
  const where = reviewSubject(review, set).where;
  const when = formatWhenInWeek(review);
  const className = `text-[11px] leading-4 ${paper.inkClassName}`;
  if (!expanded) {
    return (
      <Text variant="label" className={className}>
        {[...where, when].join(" — ")}
      </Text>
    );
  }
  const hrefFor = (part: string): Href | null =>
    review.event && part === review.event.name
      ? ROUTES.EVENT(review.event.slug)
      : review.venueId && part === review.venue
        ? ROUTES.VENUE(review.venueId)
        : null;
  return (
    <Text variant="label" className={className}>
      {where.map((part) => {
        const href = hrefFor(part);
        return (
          <Text key={part}>
            {href ? (
              <Link href={href}>
                <Text className="underline">{part}</Text>
              </Link>
            ) : (
              part
            )}
            {" — "}
          </Text>
        );
      })}
      {when}
    </Text>
  );
}

type CardProps = {
  review: Review;
  paper: Paper;
  expanded: boolean;
  // Under each track on the review's own page (its ID request).
  trackExtra?: (track: ReviewTrack) => ReactNode;
};

const POLAROID_PHOTO = 96;

// The DJ's photo, in a white border, taped onto the stub.
function Polaroid({ uri, paper }: { uri?: string | null; paper: Paper }) {
  return (
    <View className="mt-2 border-4 border-paper shadow-lg shadow-black/50">
      <Photo
        uri={uri}
        width={POLAROID_PHOTO}
        placeholderClassName={paper.photoPlaceholderClassName}
        silhouetteClassName={paper.photoSilhouetteClassName}
      />
      <Tape style={{ top: -12, left: 18 }} width={60} rotate={-5} />
    </View>
  );
}

// What was said, in the stub's body type: bigger on the review's own page.
function ReviewBody({
  text,
  paper,
  expanded,
  lines,
}: {
  text: string;
  paper: Paper;
  expanded: boolean;
  lines: number;
}) {
  return (
    <Text
      className={`font-medium ${paper.textClassName} ${expanded ? "text-lg leading-7" : "text-base leading-6"}`}
      numberOfLines={expanded ? undefined : lines}
    >
      {text}
    </Text>
  );
}

// One DJ's set (light or dark stub, see paperAt), for a post that's just that
// DJ's review (see soloSet): where it was printed over the DJ's big name,
// their photo taped on the right, and the night's passport stamp over the
// footer's corner.
function DjReviewCard({ review, set, paper, expanded, trackExtra }: CardProps & { set: LineupEntry }) {
  const subject = reviewSubject(review, set);
  return (
    <Card flush href={expanded ? undefined : ROUTES.REVIEW_DETAIL(review.id, { tint: paper.tint })} tint={paper.tint}>
      <NumberRow review={review} paper={paper} />
      <Rule paper={paper} />
      <View className="px-4 pb-4 pt-3">
        <View className="flex-row gap-3">
          <View className="flex-1">
            <WhereLine review={review} set={set} paper={paper} expanded={expanded} />
            <View className="mt-1.5">
              <MaybeLink href={subject.href} expanded={expanded}>
                <FitText fontSize={46} numberOfLines={3} className={paper.textClassName} headline>
                  {subject.name}
                </FitText>
              </MaybeLink>
            </View>
          </View>
          {/* Opens the DJ's page from a list card too, unlike MaybeLink. */}
          <Pressable
            disabled={!subject.href}
            className="active:opacity-80"
            onPress={(e) => {
              e.stopPropagation();
              if (subject.href) router.push(subject.href);
            }}
          >
            <Polaroid uri={subject.imageUrl} paper={paper} />
          </Pressable>
        </View>
        {!!set.reviewText && (
          <View className="mt-3">
            <ReviewBody text={set.reviewText} paper={paper} expanded={expanded} lines={4} />
          </View>
        )}
        <Tracks tracks={tracksFrom(review, set.dj.id)} paper={paper} expanded={expanded} trackExtra={trackExtra} />
        <CardTags review={review} paper={paper} expanded={expanded} />
      </View>
      <Stub review={review} paper={paper} expanded={expanded} clearStamp />
      <View className="absolute -bottom-5 right-1">
        <NightStamp review={review} size={84} />
      </View>
    </Card>
  );
}

// One row per DJ reviewed on a night out: photo, name, what was said and
// their tracks. A list card shows the first SETS_SHOWN.
function SetReviews({
  review,
  sets,
  paper,
  expanded,
  trackExtra,
}: {
  review: Review;
  sets: LineupEntry[];
  paper: Paper;
  expanded: boolean;
  trackExtra?: (track: ReviewTrack) => ReactNode;
}) {
  const shown = expanded ? sets : sets.slice(0, SETS_SHOWN);
  const hidden = sets.length - shown.length;
  return (
    <View>
      {shown.map((set) => (
        <View key={set.dj.id} className={`mt-3 flex-row gap-3 border-t pt-3 ${paper.borderClassName}`}>
          <MaybeLink href={ROUTES.DJ(set.dj.slug)} expanded={expanded}>
            <Photo
              uri={set.dj.imageUrl}
              width={44}
              height={44}
              placeholderClassName={paper.photoPlaceholderClassName}
              silhouetteClassName={paper.photoSilhouetteClassName}
            />
          </MaybeLink>
          <View className="flex-1">
            <MaybeLink href={ROUTES.DJ(set.dj.slug)} expanded={expanded}>
              <Text
                variant="display"
                className={`text-xl leading-7 ${paper.textClassName}`}
                numberOfLines={expanded ? undefined : 1}
              >
                {set.dj.name}
              </Text>
            </MaybeLink>
            {!!set.reviewText && (
              <Text
                className={`${paper.textClassName} ${expanded ? "text-base leading-6" : "text-sm leading-5"}`}
                numberOfLines={expanded ? undefined : 2}
              >
                {set.reviewText}
              </Text>
            )}
            <Tracks tracks={tracksFrom(review, set.dj.id)} paper={paper} expanded={expanded} trackExtra={trackExtra} />
          </View>
        </View>
      ))}
      {!!hidden && (
        <Text variant="label" size="md" className={`mt-2 ${paper.inkClassName}`}>
          +{hidden} more {pluralWord(hidden, "set")}
        </Text>
      )}
    </View>
  );
}

// A whole night out (light or dark stub): its number across the top, the
// venue and when in the week printed over the night's name (or, with no
// event name, its lineup), its
// passport stamp, the review and tracks from the night, then each DJ
// reviewed on it - or, with none, its lineup as a row of photos - and who
// posted it under the tear line.
function NightReviewCard({ review, paper, expanded, trackExtra }: CardProps) {
  const sets = reviewedSets(review);
  const lineup = review.lineup.map((entry) => entry.dj);
  // Everyone without a section of their own: a set with only a track from it
  // still has one, so it isn't "also saw" too.
  const unreviewed = review.lineup.filter((entry) => !sets.includes(entry)).map((entry) => entry.dj);
  // The review's own page shows the whole lineup, LINEUP_SHOWN to a row.
  const shown = !sets.length ? (expanded ? lineup : lineup.slice(0, LINEUP_SHOWN)) : [];
  const hidden = sets.length ? 0 : lineup.length - shown.length;
  const subject = reviewSubject(review);
  // A night with no event name is headlined by who played (linking to a
  // solo DJ's page), with the venue printed above it.
  const djTitle = !review.event && !!lineup.length;
  const title = djTitle ? lineup.map((dj) => dj.name).join(" · ") : subject.name;
  const titleHref = djTitle ? (lineup.length === 1 ? ROUTES.DJ(lineup[0].slug) : null) : subject.href;
  const venue = review.venue && review.venue !== title ? review.venue : null;
  const venueHref = review.venueId ? ROUTES.VENUE(review.venueId) : null;
  const rows = Array.from({ length: Math.ceil(shown.length / LINEUP_SHOWN) }, (_, i) =>
    shown.slice(i * LINEUP_SHOWN, (i + 1) * LINEUP_SHOWN),
  );

  return (
    <Card flush href={expanded ? undefined : ROUTES.REVIEW_DETAIL(review.id, { tint: paper.tint })} tint={paper.tint}>
      <NumberRow review={review} paper={paper} />
      <Rule paper={paper} />
      <View className="px-4 pb-4 pt-3">
        <View className="pr-24">
          <Text variant="label" size="md" className={`leading-4 ${paper.inkClassName}`}>
            {!!venue &&
              (expanded && venueHref ? (
                <Link href={venueHref}>
                  <Text className="underline">{venue}</Text>
                </Link>
              ) : (
                venue
              ))}
            {!!venue && " — "}
            {formatWhenInWeek(review)}
          </Text>
          <View className="mt-1.5">
            <MaybeLink href={titleHref} expanded={expanded}>
              <FitText fontSize={44} numberOfLines={3} className={paper.textClassName} headline>
                {title}
              </FitText>
            </MaybeLink>
          </View>
        </View>
        <View className="absolute right-3 top-3">
          <NightStamp review={review} size={84} rotate={-10} />
        </View>
        {rows.map((row, r) => (
          <View key={r} className="mt-3 flex-row gap-3">
            {row.map((dj) => (
              <View key={dj.id} className="flex-1">
                <MaybeLink href={ROUTES.DJ(dj.slug)} expanded={expanded}>
                  <View className="aspect-[1.25]">
                    <Photo
                      uri={dj.imageUrl}
                      placeholderClassName={paper.photoPlaceholderClassName}
                      silhouetteClassName={paper.photoSilhouetteClassName}
                    />
                  </View>
                  <Text variant="display" className={`mt-1 text-lg leading-6 ${paper.textClassName}`} numberOfLines={1}>
                    {dj.name}
                  </Text>
                </MaybeLink>
              </View>
            ))}
            {/* Keep tiles the same width when the row is short. */}
            {Array.from({ length: LINEUP_SHOWN - row.length }).map((_, i) => (
              <View key={`pad-${i}`} className="flex-1" />
            ))}
          </View>
        ))}
        {!!hidden && (
          <Text variant="label" size="md" className={`mt-1.5 ${paper.inkClassName}`}>
            +{hidden} more on the lineup
          </Text>
        )}
        {!!review.reviewText && (
          <View className="mt-3">
            <ReviewBody text={review.reviewText} paper={paper} expanded={expanded} lines={3} />
          </View>
        )}
        <Tracks tracks={tracksFrom(review, null)} paper={paper} expanded={expanded} trackExtra={trackExtra} />
        {!!sets.length && (
          <SetReviews review={review} sets={sets} paper={paper} expanded={expanded} trackExtra={trackExtra} />
        )}
        {!!sets.length && !!unreviewed.length && (
          <Text variant="label" size="md" className={`mt-3 leading-4 ${paper.inkClassName}`}>
            Also saw {unreviewed.map((dj) => dj.name).join(", ")}
          </Text>
        )}
        <CardTags review={review} paper={paper} expanded={expanded} />
      </View>
      <Stub review={review} paper={paper} expanded={expanded} />
    </Card>
  );
}

// `index` is the card's position in its list: purple and red alternate.
// The review's own page renders the same card `expanded` - not a link, the
// full text, tags and lineup, its DJ/event/venue linked - on the `paper` it
// was opened from, without the counts (its actions sit under the card).
export function ReviewCard({
  review,
  index,
  paper = paperAt(index),
  expanded = false,
  trackExtra,
}: {
  review: Review;
  index: number;
  paper?: Paper;
  expanded?: boolean;
  trackExtra?: (track: ReviewTrack) => ReactNode;
}) {
  const props = { review, paper, expanded, trackExtra };
  // A night out is one post. Only one that's really a single DJ's review
  // (nothing said about the night itself, see soloSet) gets the DJ card.
  const set = soloSet(review);
  return (
    <FadeInView index={index}>
      {set ? <DjReviewCard {...props} set={set} /> : <NightReviewCard {...props} />}
    </FadeInView>
  );
}

// Line widths vary a little per row so a list of skeletons doesn't read as
// one block stamped out repeatedly.
const SKELETON_WIDTHS = [
  { label: "w-32", name: "w-40", where: "w-44", line: "w-4/5" },
  { label: "w-28", name: "w-32", where: "w-36", line: "w-3/5" },
  { label: "w-36", name: "w-48", where: "w-32", line: "w-2/3" },
];

// Loading placeholder shaped like the DJ review card — label, big name,
// subline, photo on the right, two lines of text, footer chips and the stamp
// in the corner — on blank paper, so it reads as "not printed yet" rather
// than a half-rendered card. Pass `count` to fill a list.
export function ReviewCardSkeleton({ count = 1, paper }: { count?: number; paper?: Paper }) {
  return (
    <View className={PAPER_CARD_GAP}>
      {Array.from({ length: count }).map((_, i) => {
        const w = SKELETON_WIDTHS[i % SKELETON_WIDTHS.length];
        const tint = (paper ?? paperAt(i)).tint;
        const tone = skeletonTone(tint);
        return (
          <Card key={i} blank tint={tint}>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Skeleton tone={tone} className={`h-4 ${w.label}`} />
                <Skeleton tone={tone} className={`mt-3 h-12 ${w.name}`} />
                <Skeleton tone={tone} className={`mt-2 h-5 ${w.where}`} />
              </View>
              {/* The DJ's photo in its white border. */}
              <Skeleton tone={tone} className="mt-2 h-[116px] w-[116px]" />
            </View>
            <View className="pr-16">
              <Skeleton tone={tone} className="mt-4 h-3.5 w-full" />
              <Skeleton tone={tone} className={`mt-2.5 h-3.5 ${w.line}`} />
            </View>
            <View className="mt-4 flex-row gap-1.5">
              <Skeleton tone={tone} className="h-6 w-16" />
              <Skeleton tone={tone} className="h-6 w-14" />
            </View>
            {/* The stub: a rule, then the reviewer. */}
            <View className="mt-4 h-px bg-paper/20" />
            <View className="mt-3 flex-row items-center gap-2">
              <Skeleton tone={tone} className="h-[30px] w-[30px] rounded-full" />
              <Skeleton tone={tone} className="h-4 w-28" />
            </View>
            <View className="absolute -bottom-5 right-1">
              <Skeleton tone={tone} className="h-[76px] w-[76px] rounded-full" />
            </View>
          </Card>
        );
      })}
    </View>
  );
}
