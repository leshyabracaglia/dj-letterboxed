import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";

/** A dashed box that asks you to do something ("Where do you go out?",
 * "Out right now? Check in"): its title in display type, a line on what it
 * does, an optional icon on the left, and a chevron on the right unless
 * `trailing` replaces it (a spinner while it works; null for nothing). */
export function PromptCard({
  title,
  message,
  icon,
  trailing,
  onPress,
  disabled,
  className = "",
}: {
  title: string;
  message?: string;
  icon?: IconName;
  trailing?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className={`flex-row items-center gap-3 border border-dashed border-paper/50 p-4 active:opacity-70 ${className}`}
    >
      {!!icon && <Icon name={icon} size={22} className="text-paper" />}
      <View className="flex-1">
        <Text variant="display" className="text-xl leading-6 text-paper">
          {title}
        </Text>
        {!!message && <Text className="text-sm text-paper/60">{message}</Text>}
      </View>
      {trailing === undefined ? <Icon name="chevron-forward" size={18} className="text-paper/60" /> : trailing}
    </Pressable>
  );
}
