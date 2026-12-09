import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Sheet, Text, type IconName } from "@/components/ui";

// Bump with new slides for a later release, along with the default of
// users.whats_new_seen (its own migration: 0030 for 1, 0036 for 2) so new
// accounts skip it.
export const WHATS_NEW_VERSION = 2;

const SLIDES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "calendar-outline",
    title: "Discover",
    body: "A new tab with the next two weeks of nights near you. The top ones are picked from the DJs and clubs you've logged and what your friends saw, each with why.",
  },
  {
    icon: "mic-outline",
    title: "Say it instead",
    body: "Tap the mic on any review box and talk. Your phone types it out, DJ names from the lineup included.",
  },
  {
    icon: "document-text-outline",
    title: "Finish it later",
    body: "A night you start logging saves as you go. Pick it back up from the log tab, on any device.",
  },
  {
    icon: "albums-outline",
    title: "Flyers",
    body: "Log a night from Resident Advisor and its flyer goes up on the event's page.",
  },
  {
    icon: "people-outline",
    title: "Friends of friends",
    body: "Browse > People starts with people your friends follow, so you can find who you were out with.",
  },
  {
    icon: "notifications-outline",
    title: "Sunday reminder",
    body: "Went out and didn't log it? You'll get one nudge on Sunday afternoon. Turn it off under Reminders in Settings.",
  },
];

// The "What's new" walkthrough an existing user sees once on opening a new
// build, one slide per change. Closing it at any point counts as seen.
export function WhatsNewSheet({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  return (
    <Sheet title="What's new" tag={`${index + 1}/${SLIDES.length}`} onClose={onClose}>
      <View className="gap-4 px-4">
        <View className="min-h-48 items-center justify-center gap-3 px-2">
          <Icon name={slide.icon} size={44} className="text-accent-text" />
          <Text variant="display" className="text-center text-3xl text-paper">
            {slide.title}
          </Text>
          <Text className="text-center text-paper/80">{slide.body}</Text>
        </View>

        <View className="flex-row justify-center gap-2">
          {SLIDES.map((s, i) => (
            <View key={s.title} className={`h-2 w-2 rounded-full ${i === index ? "bg-paper" : "bg-paper/25"}`} />
          ))}
        </View>

        <View className="flex-row gap-3">
          {index > 0 && (
            <Pressable
              onPress={() => setIndex(index - 1)}
              className="flex-1 items-center justify-center rounded-lg border border-paper/20 py-3 active:opacity-80"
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
