import { skipToken, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { User } from "@/lib/api/types";
import { formatFollowedBy } from "@/lib/format";

export type PersonRow = { user: User; followedBy?: string };

// With nothing typed, a signed-in person's suggestions start with friends of
// friends (people followed by those they follow, most shared connections
// first, each saying who), then the most-followed people they don't already
// see above. A search shows just the matches.
export function useSuggestedPeople(
  users: User[] | undefined,
  suggesting: boolean,
  meId: string | undefined,
): PersonRow[] | undefined {
  const api = useApi();
  const { data: network, isError } = useQuery({
    queryKey: queryKeys.users.suggested(),
    queryFn: suggesting && meId ? () => unwrap(api.GET("/api/users/me/suggested", {})) : skipToken,
  });
  return useMemo(() => {
    // Wait for both, so the list doesn't reorder under someone's thumb.
    if (!users || (suggesting && meId && !network && !isError)) return undefined;
    const rows: PersonRow[] = users.map((user) => ({ user }));
    if (!suggesting || !network?.length) return rows;
    const seen = new Set(network.map((s) => s.user.id));
    return [
      ...network.map((s) => ({ user: s.user, followedBy: formatFollowedBy(s.followedBy, s.followedByCount) })),
      ...rows.filter((r) => !seen.has(r.user.id) && r.user.id !== meId),
    ];
  }, [users, network, isError, suggesting, meId]);
}
