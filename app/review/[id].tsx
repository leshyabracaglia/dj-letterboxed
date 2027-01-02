import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useRef } from "react";
import { Pressable, type TextInputInstance, View } from "react-native";

import {
  Button,
  Icon,
  KeyboardScrollView,
  paperFor,
  type Paper,
  Text,
  useIsDesktopWeb,
  usePageContentStyle,
} from "@/components/ui";
import { DetailPage } from "@/components/DetailPage";
import { ModerationButton } from "@/components/ModerationSheet";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import { AddToListButton } from "@/components/review/AddToListButton";
import { CommentButton, CommentSection } from "@/components/review/Comments";
import { LikeButton } from "@/components/review/LikeButton";
import { DeleteReviewButton, EditReviewButton } from "@/components/review/OwnerActions";
import { ShareStoryButton } from "@/components/review/ShareStoryButton";
import { TrackIdRequest } from "@/components/review/TrackIdRequest";
import { findCachedReview } from "@/lib/api/cache";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Review, ReviewDetail } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { isIos } from "@/lib/platform";
import { reviewSubject, soloSet } from "@/lib/review";
import { ROUTES } from "@/lib/routes";

// Shown to someone tagged in this night who hasn't logged it themselves:
// one tap opens the log tab filled in with the night.
function LogItTooPrompt({ review }: { review: ReviewDetail }) {
  return (
    <View className="w-full flex-row items-center gap-3 border border-accent/60 bg-accent/10 p-3">
      <Text className="flex-1 text-sm text-paper">
        @{review.user.username} tagged you here. Log the night and the sets you caught.
      </Text>
      <Button onPress={() => router.push(ROUTES.REVIEW_FROM(review.id))} className="px-3 py-2">
        <Text className="text-sm font-semibold text-paper">Log this night</Text>
      </Button>
    </View>
  );
}

// Opens the list of who liked it. Its own line, since the heart above likes it.
function LikedBy({ review }: { review: ReviewDetail }) {
  const { id, likeCount } = review;
  return (
    <Link href={ROUTES.REVIEW_LIKES(id)} asChild>
      <Pressable hitSlop={8} className="flex-row items-center gap-1 self-start hover:opacity-80 active:opacity-60">
        <Text variant="label" size="md" className="text-paper/70">
          Liked by {likeCount} {likeCount === 1 ? "person" : "people"}
        </Text>
        <Icon name="chevron-forward" size={12} className="text-paper/50" />
      </Pressable>
    </Link>
  );
}

// Space above the review card: more than a plain page's, since the card's
// tape pokes up above it.
const REVIEW_TOP = 36;

function ReviewDetailSkeleton({ tint }: { tint: string | undefined }) {
  const contentStyle = usePageContentStyle("roomy");
  return (
    <View style={[contentStyle, { paddingTop: REVIEW_TOP, alignItems: "center" }]}>
      <View className="w-full max-w-xl">
        <ReviewCardSkeleton paper={paperFor(tint)} />
      </View>
    </View>
  );
}

// A review fetched by id always says who posted it (only lists leave that
// off), so the page can count on it.
function withAuthor(review: Review): ReviewDetail {
  if (!review.user) throw new Error("This review is missing who posted it.");
  return { ...review, user: review.user };
}

// Titled after the night, or the DJ when it's just their review.
function reviewTitle(review: ReviewDetail): string {
  return reviewSubject(review, soloSet(review)).name;
}

export default function ReviewDetailScreen() {
  const { id, justLogged, tint } = useLocalSearchParams<{ id: string; justLogged?: string; tint?: string }>();
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.reviews.byId(id ?? ""),
    queryFn: id ? () => unwrap(api.GET("/api/reviews/{id}", { params: { path: { id } } })).then(withAuthor) : skipToken,
    placeholderData: () => findCachedReview(queryClient, id ?? ""),
  });

  return (
    <DetailPage
      underHeader
      query={query}
      title={reviewTitle}
      skeleton={<ReviewDetailSkeleton tint={tint} />}
      missing="This review has been deleted."
    >
      {(review) => (
        <ReviewDetailBody
          review={review}
          isPlaceholderData={query.isPlaceholderData}
          // The color of the card it was opened from (purple when opened
          // from anywhere else, like a notification or a shared link).
          paper={paperFor(tint)}
          justLogged={justLogged === "1"}
        />
      )}
    </DetailPage>
  );
}

function ReviewDetailBody({
  review,
  isPlaceholderData,
  paper,
  justLogged,
}: {
  review: ReviewDetail;
  isPlaceholderData: boolean;
  paper: Paper;
  justLogged: boolean;
}) {
  const contentStyle = usePageContentStyle("roomy");
  const wide = useIsDesktopWeb();
  const { me } = useCurrentUser();
  const commentInput = useRef<TextInputInstance>(null);
  // A list's copy of the review shows at once, but what you can do with it
  // waits for the real one.
  const loaded = !isPlaceholderData;
  const isAuthor = loaded && me?.id === review.userId;
  const isSomeoneElses = loaded && me?.id !== review.userId;

  const card = (
    <ReviewCard
      review={review}
      index={0}
      paper={paper}
      expanded
      trackExtra={(track) => loaded && <TrackIdRequest review={review} track={track} />}
    />
  );

  // What you can do with the night: like it, read and add comments, list it,
  // log it yourself if you were tagged, and the author's own tools.
  const side = (
    <View className="w-full gap-4">
      <View className="flex-row gap-2">
        <LikeButton
          reviewId={review.id}
          likeCount={review.likeCount}
          isLiked={review.isLikedByMe}
          disabled={isPlaceholderData}
        />
        <CommentButton reviewId={review.id} fallback={review.commentCount} inputRef={commentInput} />
        {loaded && !!me && <AddToListButton review={review} labelled={wide} />}
      </View>
      {!!review.likeCount && <LikedBy review={review} />}

      {loaded && review.viewerLoggedNight === false && <LogItTooPrompt review={review} />}
      {isAuthor && <EditReviewButton reviewId={review.id} />}

      {/* Story sharing hands the image to Instagram via the OS share sheet,
          which only works well from the native iOS app. */}
      {isIos && isAuthor && <ShareStoryButton review={review} paper={paper} justLogged={justLogged} />}

      <CommentSection reviewId={review.id} inputRef={commentInput} />
      {isAuthor && <DeleteReviewButton reviewId={review.id} />}
      {isSomeoneElses && (
        <ModerationButton user={review.user} target={{ reviewId: review.id }} label="Report or block" />
      )}
    </View>
  );

  return (
    <KeyboardScrollView contentContainerStyle={[contentStyle, { paddingTop: REVIEW_TOP }]}>
      {wide ? (
        // Desktop web: the card on the left, everything else beside it.
        <View className="flex-row items-start gap-6">
          <View className="flex-[1.35]">{card}</View>
          <View className="flex-1">{side}</View>
        </View>
      ) : (
        <View className="w-full max-w-xl self-center">
          {card}
          {/* Clear of the passport stamp hanging off a DJ card's corner. */}
          <View className="mt-4" />
          {side}
        </View>
      )}
    </KeyboardScrollView>
  );
}
