import { useState } from "react";
import { RefreshControl } from "react-native";

import { colors } from "@/lib/colors";
import { tap } from "@/lib/haptics";

/** Pull-to-refresh for a screen's list: pass the result as its
 * `refreshControl`. Every scrolling screen that shows data from the server
 * should have one, so pulling down past the top does something (a light tap
 * and the spinner) instead of showing bare wall. `refetch` reloads
 * everything the screen shows; the spinner stays until it settles. */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    tap();
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  return {
    refresh: onRefresh,
    control: (
      <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.paper} colors={[colors.chrome]} />
    ),
  };
}
