import { skipToken, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";

import { peopleCount, UserList } from "@/components/UserListScreen";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";

export default function ReviewLikesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const {
    data: likers,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.reviews.likes(id ?? ""),
    queryFn: id ? () => unwrap(api.GET("/api/reviews/{id}/likes", { params: { path: { id } } })) : skipToken,
  });
  return (
    <UserList
      title="Likes"
      meta={likers?.length ? peopleCount(likers.length) : ""}
      users={likers}
      empty="No likes yet."
      onRetry={isError ? () => void refetch() : undefined}
    />
  );
}
