import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon, Text } from "./ui";
import { useUnreadNotificationCount } from "@/lib/api/hooks";
import { ROUTES } from "@/lib/routes";

const MAX_UNREAD_NOTIFICATIONS = 20;

/** Opens the notifications list, with a count of unread ones: a stamp seal
 * (black, white ring, like the nights' date stamps) with the count as a
 * violet tab on its rim. Signed-in only: callers leave it out for signed-out
 * visitors. */
export function NotificationsBell() {
  const numUnreadNotifs = useUnreadNotificationCount();
  return (
    <Pressable
      onPress={() => router.push(ROUTES.NOTIFICATIONS)}
      accessibilityLabel={numUnreadNotifs ? `Notifications, ${numUnreadNotifs} unread` : "Notifications"}
      hitSlop={8}
      className="h-11 w-11 items-center justify-center rounded-full border-2 border-paper bg-ink active:opacity-80"
    >
      <Icon name={numUnreadNotifs ? "notifications" : "notifications-outline"} size={20} className="text-paper" />
      {!!numUnreadNotifs && (
        <View className="absolute -right-2 -top-2 h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-ink bg-primary px-1">
          <Text className="font-display text-[17px] leading-[18px] text-paper">
            {numUnreadNotifs > MAX_UNREAD_NOTIFICATIONS ? `${MAX_UNREAD_NOTIFICATIONS}+` : numUnreadNotifs}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
