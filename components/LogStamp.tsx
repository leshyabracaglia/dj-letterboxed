import { View } from "react-native";

import { Icon, Text } from "@/components/ui";

const GLOW = "0 0 8px 0 rgba(91,61,245,0.3)";

// The key for logging a night. With a label, the logo's seal as a pill for
// the desktop web nav ("LOG +"). Bare, the phone tab bar's middle key: a
// flat violet square with a +, sitting in the bar like the cards sit on the
// wall (square edges, no glow).
export function LogStamp({ label }: { label?: string }) {
  if (label) {
    return (
      <View className="rounded-full bg-zine-purple p-[3px]" style={{ boxShadow: GLOW }}>
        <View className="flex-row items-center gap-1 rounded-full border-2 border-paper px-4 py-0.5">
          <Text variant="display" className="text-xl leading-6 text-paper">
            {label}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View className="h-11 w-11 items-center justify-center bg-primary">
      <Icon name="add" size={24} className="text-paper" />
    </View>
  );
}
