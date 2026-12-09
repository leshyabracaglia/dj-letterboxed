import { View } from "react-native";

import { Icon, Text } from "@/components/ui";

const GLOW = "0 0 8px 0 rgba(91,61,245,0.3)";

// The key for logging a night, drawn as the logo's seal: violet with a white
// ring inside. Logging a night is stamping it. Bare, it's the + disc raised
// over the phone tab bar (cut out of the bar by a black border); with a
// label, a pill for the desktop web nav ("LOG +").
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
    <View className="h-[72px] w-[72px] rounded-full border-4 border-ink bg-zine-purple p-1" style={{ boxShadow: GLOW }}>
      <View className="flex-1 items-center justify-center rounded-full border-2 border-paper">
        <Icon name="add" size={28} className="text-paper" />
      </View>
    </View>
  );
}
