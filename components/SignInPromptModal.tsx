import { router } from "expo-router";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppleSignIn } from "@/components/auth/AppleSignIn";
import { colors } from "@/lib/colors";
import { ROUTES } from "@/lib/routes";
import { Button, Icon, type IconName, Text, TornEdge } from "./ui";

const REASONS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "document-text-outline",
    title: "The record",
    body: "Write about the night and each set. Your profile becomes proof of your taste.",
  },
  {
    icon: "disc-outline",
    title: "The passport",
    body: "Every club you go to gets a stamp. Check in and see which friends are there.",
  },
  {
    icon: "musical-notes-outline",
    title: "Track IDs",
    body: "Post a track you couldn't name and other people suggest what it is.",
  },
];

// The empty stamps on a new passport, waiting for the first club.
const SLOTS = ["You", "Club", "Club", "City"];

// Shown when a signed-out user tries something that needs an account (the
// Profile tab, the web navbar's gated links, posting a night) instead of
// dumping them on a sign-in screen that replaces what they were doing. A
// bottom sheet that sells the account: an empty passport, what you get, and
// Sign in with Apple right there. The headline can change to fit what they
// tapped.
export function SignInPromptModal({
  visible,
  onClose,
  title = "You had to be there.",
  message = "An account keeps a record of where you've been and what you heard.",
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
}) {
  const { bottom } = useSafeAreaInsets();
  const go = (route: typeof ROUTES.SIGN_UP) => {
    onClose();
    router.push(route);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} className="flex-1 bg-ink/60" accessibilityLabel="Close" />
      <View className="max-h-[90%] w-full max-w-[520px] self-center bg-zine-panel pt-3">
        <TornEdge color={colors.zine.panel} side="top" height={12} />
        <View className="h-1 w-10 self-center rounded-full bg-paper/25" />
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 16 + bottom, gap: 18 }}>
          <View className="flex-row gap-2.5">
            {SLOTS.map((slot, i) => (
              <View
                key={i}
                className={`h-14 w-14 items-center justify-center rounded-full border-2 border-dashed ${
                  i ? "border-paper/25" : "border-primary"
                }`}
              >
                <Text variant="display" className={`text-sm ${i ? "text-paper/45" : "text-zine-red-ink"}`}>
                  {slot}
                </Text>
              </View>
            ))}
          </View>
          <View className="gap-2">
            <Text variant="display" className="text-4xl leading-9 text-paper">
              {title}
            </Text>
            <Text className="text-[15px] leading-[22px] text-paper/85">{message}</Text>
          </View>
          <View className="gap-3.5">
            {REASONS.map((reason) => (
              <View key={reason.title} className="flex-row items-start gap-3">
                <Icon name={reason.icon} size={22} className="text-primary-dark" />
                <View className="flex-1">
                  <Text className="font-bold text-paper">{reason.title}</Text>
                  <Text className="mt-0.5 text-sm leading-5 text-paper/75">{reason.body}</Text>
                </View>
              </View>
            ))}
          </View>
          <View className="gap-3">
            <AppleSignIn buttonStyle="white" onDone={onClose} />
            <Button onPress={() => go(ROUTES.SIGN_UP)} className="w-full rounded-none py-3">
              <Text variant="display" className="text-2xl text-paper">
                Sign up with email
              </Text>
            </Button>
          </View>
          <View className="flex-row justify-center gap-1.5">
            <Text className="text-sm text-paper/75">Have an account?</Text>
            <Pressable onPress={() => go(ROUTES.SIGN_IN)} hitSlop={8}>
              <Text className="text-sm text-primary-dark underline">Log in</Text>
            </Pressable>
            <Text className="text-sm text-paper/75">·</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text className="text-sm text-primary-dark underline">Not now</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
