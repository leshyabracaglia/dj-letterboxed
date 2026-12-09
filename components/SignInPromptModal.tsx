import { router } from "expo-router";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppleSignIn } from "@/components/auth/AppleSignIn";
import { track } from "@/lib/analytics";
import { ROUTES } from "@/lib/routes";
import { Button, Icon, type IconName, StampSlot, Text } from "./ui";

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

// What a signed-out user tapped that needs an account, for analytics: which
// prompts turn into accounts.
export type SignInTrigger = "log_post" | "profile_tab" | "web_nav" | "like" | "follow" | "comment" | "report" | "discover";

type SignInPrompt = {
  trigger: SignInTrigger;
  // The headline can change to fit what they tapped.
  title?: string;
  message?: string;
};

const SignInPromptContext = createContext<((prompt: SignInPrompt) => void) | null>(null);

// Mounts the one sign-in prompt for the whole app. Sits inside AuthProvider.
export function SignInPromptProvider({ children }: { children: ReactNode }) {
  // The prompt stays set while the sheet slides away, so its text doesn't
  // change as it closes.
  const [prompt, setPrompt] = useState<SignInPrompt>({ trigger: "web_nav" });
  const [visible, setVisible] = useState(false);
  const open = useCallback((next: SignInPrompt) => {
    setPrompt(next);
    setVisible(true);
  }, []);

  return (
    <SignInPromptContext.Provider value={open}>
      {children}
      <SignInPromptModal visible={visible} onClose={() => setVisible(false)} {...prompt} />
    </SignInPromptContext.Provider>
  );
}

// Shown when a signed-out user tries something that needs an account (the
// Profile tab, the web navbar's gated links, posting a night, liking,
// following, commenting, reporting) instead of dumping them on a sign-in
// screen that replaces what they were doing:
// `promptSignIn({ trigger: "like" })`.
export function usePromptSignIn() {
  const open = useContext(SignInPromptContext);
  if (!open) throw new Error("usePromptSignIn must be used inside <SignInPromptProvider>");
  return open;
}

// A bottom sheet that sells the account: an empty passport, what you get, and
// Sign in with Apple right there.
function SignInPromptModal({
  visible,
  trigger,
  onClose,
  title = "You had to be there.",
  message = "An account keeps a record of where you've been and what you heard.",
}: SignInPrompt & {
  visible: boolean;
  onClose: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  useEffect(() => {
    if (visible) track("signup_prompt_shown", { trigger });
  }, [visible, trigger]);
  const go = (route: typeof ROUTES.SIGN_UP) => {
    onClose();
    router.push(route);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} className="flex-1 bg-ink/60" accessibilityLabel="Close" />
      <View className="max-h-[90%] w-full max-w-[520px] self-center bg-zine-panel pt-3">
        <View className="h-1 w-10 self-center rounded-full bg-paper/25" />
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 16 + bottom, gap: 18 }}>
          <View className="flex-row gap-2.5">
            {SLOTS.map((slot, i) => (
              <StampSlot key={i} label={slot} size={56} highlight={!i} />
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
