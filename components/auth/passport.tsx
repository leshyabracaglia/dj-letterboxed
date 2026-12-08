import { Image, Pressable, View } from "react-native";

import { Icon, Tape, Text } from "@/components/ui";
import type { UsernameCheck } from "@/lib/api/types";
import { FieldLabel } from "./parts";

// Pieces of onboarding's passport page.

// Under the username: the rule while it doesn't fit it, then whether it's
// free once the check comes back.
export function UsernameStatus({
  username,
  typed,
  valid,
  result,
}: {
  username: string;
  typed: boolean;
  valid: boolean;
  result?: UsernameCheck;
}) {
  if (!typed) return null;
  if (!valid) {
    return <Text className="text-xs text-danger-dark">3-32 characters: lowercase letters, numbers, underscores.</Text>;
  }
  if (!result) return <Text className="text-xs text-paper/50">Checking…</Text>;
  if (!result.valid) return <Text className="text-xs text-danger-dark">That username isn&apos;t allowed.</Text>;
  if (!result.available) return <Text className="text-xs text-danger-dark">@{username} is taken</Text>;
  return (
    <View className="flex-row items-center gap-1">
      <Icon name="checkmark" size={13} className="text-zine-red-ink" />
      <Text className="text-xs text-zine-red-ink">{username} is free</Text>
    </View>
  );
}

// The passport photo: a dashed, taped-on slot to add one, or the photo
// picked.
export function PhotoSlot({
  uri,
  uploading,
  onPress,
}: {
  uri: string | null;
  uploading: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={uploading}
      accessibilityRole="button"
      accessibilityLabel={uri ? "Change photo" : "Add a photo"}
      className={`h-32 w-[104px] items-center justify-center gap-1.5 bg-well active:opacity-80 ${
        uri ? "border-4 border-paper" : "border-2 border-dashed border-paper/40"
      }`}
    >
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" style={{ width: "100%", height: "100%" }} />
      ) : (
        <>
          <Icon name="camera-outline" size={26} className="text-paper" />
          <FieldLabel className="text-[10px] text-paper">{uploading ? "Uploading…" : "Add photo"}</FieldLabel>
        </>
      )}
      <Tape width={60} rotate={-5} style={{ top: -10, left: 20 }} />
    </Pressable>
  );
}

// The machine-readable strip along a passport's foot: the username, then
// the month joined, padded out with chevrons.
export function machineLines(username: string): string[] {
  const pad = (s: string) => (s + "<".repeat(40)).slice(0, 40);
  const now = new Date();
  const joined = now.toLocaleDateString("en-US", { month: "short" }).toUpperCase() + String(now.getFullYear()).slice(2);
  return [pad(`P<BBX<<${username.toUpperCase()}`), pad(`${joined}<<BEATBOXD`)];
}

// "NOV" over "2026" for the joined stamp.
export function joinedLabel(): string[] {
  const now = new Date();
  return [now.toLocaleDateString("en-US", { month: "short" }).toUpperCase(), String(now.getFullYear())];
}
