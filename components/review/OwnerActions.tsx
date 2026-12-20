import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ActivityIndicator, Pressable } from "react-native";

import { Icon, Text } from "@/components/ui";
import { invalidateReviewLists } from "@/lib/api/cache";
import { errorMessage, useApi, unwrap } from "@/lib/api/client";
import { colors } from "@/lib/colors";
import { confirmDestructive, showAlert } from "@/lib/dialog";
import { ROUTES } from "@/lib/routes";
import { track } from "@/lib/analytics";

// What only a review's author can do to it: edit what they said about it
// (the party, club, date and lineup stay as logged), or delete it.

// Opens the edit screen.
export function EditReviewButton({ reviewId }: { reviewId: string }) {
  return (
    <Pressable
      onPress={() => router.push(ROUTES.REVIEW_EDIT(reviewId))}
      className="flex-row items-center justify-center gap-2 self-center border border-dashed border-paper/60 px-4 py-2 active:opacity-70"
    >
      <Icon name="pencil" size={16} className="text-paper" />
      <Text variant="display" className="text-lg leading-5 text-paper">
        Edit your night
      </Text>
    </Pressable>
  );
}

// Deletes the whole night out, with every DJ review in it.
export function DeleteReviewButton({ reviewId }: { reviewId: string }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/reviews/{id}", { params: { path: { id: reviewId } } })),
    onSuccess: () => {
      track("review_deleted");
      invalidateReviewLists(queryClient);
      if (router.canGoBack()) router.back();
      else router.replace(ROUTES.FEED);
    },
    onError: (err) => showAlert("Could not delete review", errorMessage(err, "Please try again.")),
  });

  const onPress = async () => {
    const confirmed = await confirmDestructive({
      title: "Delete review",
      message: "This deletes your review of the night and every DJ in it. This can't be undone.",
    });
    if (confirmed) remove.mutate();
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={remove.isPending}
      className="flex-row items-center gap-1.5 self-center px-3 py-2 active:opacity-70"
    >
      {remove.isPending ? (
        <ActivityIndicator size="small" color={colors.paper} />
      ) : (
        <Icon name="trash-outline" size={16} className="text-paper/60" />
      )}
      <Text variant="display" className="text-lg text-paper/60">
        Delete review
      </Text>
    </Pressable>
  );
}
