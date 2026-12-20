import { skipToken, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { DetailPage } from "@/components/DetailPage";
import { EditNight } from "@/components/review/EditNight";
import { Skeleton, Text } from "@/components/ui";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import { useCurrentUser } from "@/lib/auth";

export default function EditReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const { me } = useCurrentUser();
  // Fresh from the server, not a list's copy: the form starts from it.
  const query = useQuery({
    queryKey: [...queryKeys.reviews.byId(id ?? ""), "edit"],
    queryFn: id ? () => unwrap(api.GET("/api/reviews/{id}", { params: { path: { id } } })) : skipToken,
    gcTime: 0,
  });

  return (
    <DetailPage
      underHeader
      query={query}
      title={() => "Edit night"}
      skeleton={
        <View className="gap-3 p-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
        </View>
      }
      missing="This night has been deleted."
    >
      {(review) =>
        review.userId === me?.id ? (
          <EditNight review={review} />
        ) : (
          <Text className="p-4 text-paper/70">Only whoever logged a night can edit it.</Text>
        )
      }
    </DetailPage>
  );
}
