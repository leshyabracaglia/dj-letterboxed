import { useState } from "react";
import { Image, Pressable, View } from "react-native";

import { Button, Icon, Sheet, Text, type IconName } from "@/components/ui";

// Bump with new slides for a later release, along with the default of
// users.whats_new_seen (its own migration: 0030 for 1, 0036 for 2, 0043 for
// 3) so new accounts skip it.
export const WHATS_NEW_VERSION = 3;

// A slide shows its icon, or with `logo` the app's stamp.
type Slide = { title: string; body: string } & ({ icon: IconName; logo?: never } | { logo: true; icon?: never });

const SLIDES: Slide[] = [
  {
    logo: true,
    title: "Beatboxd is now Front Left",
    body: "New name, same app. Your nights, your passport and your friends are all where you left them. Named for the best spot on the floor.",
  },
  {
    icon: "heart-outline",
    title: "No more signing in every week",
    body: "You won't get logged out after 7 days anymore. Keeping you signed in costs me $25 a month, and I'm happy to pay it for you <3 If you like the app, tell a friend about it.",
  },
];

// The "What's new" walkthrough an existing user sees once on opening a new
// build, one slide per change. Closing it at any point counts as seen.
export function WhatsNewSheet({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  return (
    <Sheet title="What's new" tag={SLIDES.length > 1 ? `${index + 1}/${SLIDES.length}` : undefined} onClose={onClose}>
      <View className="gap-4 px-4">
        <View className="min-h-48 items-center justify-center gap-3 px-2">
          {slide.logo ? (
            <Image
              source={require("@/assets/logo-mark.png")}
              accessibilityIgnoresInvertColors
              style={{ width: 96, height: 96 }}
            />
          ) : (
            <Icon name={slide.icon} size={44} className="text-accent-text" />
          )}
          <Text variant="display" className="text-center text-3xl text-paper">
            {slide.title}
          </Text>
          <Text className="text-center text-paper/80">{slide.body}</Text>
        </View>

        {SLIDES.length > 1 && (
          <View className="flex-row justify-center gap-2">
            {SLIDES.map((s, i) => (
              <View key={s.title} className={`h-2 w-2 rounded-full ${i === index ? "bg-paper" : "bg-paper/25"}`} />
            ))}
          </View>
        )}

        <View className="flex-row gap-3">
          {index > 0 && (
            <Pressable
              onPress={() => setIndex(index - 1)}
              className="flex-1 items-center justify-center border border-paper/20 py-3 active:opacity-80"
            >
              <Text className="font-semibold text-paper">Back</Text>
            </Pressable>
          )}
          <Button onPress={isLast ? onClose : () => setIndex(index + 1)} className="flex-1 py-3">
            <Text className="font-semibold text-paper">{isLast ? "Got it" : "Next"}</Text>
          </Button>
        </View>

        {!isLast && (
          <Pressable onPress={onClose} className="self-center py-1">
            <Text className="text-sm text-muted">Skip</Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}
