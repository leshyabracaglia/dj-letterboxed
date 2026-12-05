import { router } from "expo-router";
import { Modal, Pressable, View } from "react-native";

import { ROUTES } from "@/lib/routes";
import { Button, Text } from "./ui";

// Shown when a signed-out user tries something that needs an account (the
// Profile tab, the web navbar's gated links, posting a night) instead of
// dumping them on a sign-in screen that replaces what they were doing.
export function SignInPromptModal({
  visible,
  onClose,
  title = "Sign in required",
  message = "Create an account or log in to do that.",
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} className="flex-1 items-center justify-center bg-ink/40 px-6">
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-sm rounded-2xl bg-surface-dark p-6 shadow-lg"
        >
          <Text className="text-center text-xl font-display text-paper">{title}</Text>
          <Text className="mt-2 text-center text-muted">{message}</Text>
          <View className="mt-5 flex-row gap-3">
            <Button
              onPress={() => {
                onClose();
                router.push(ROUTES.SIGN_UP);
              }}
              className="flex-1 py-3"
            >
              <Text className="text-center font-semibold text-paper">Sign up</Text>
            </Button>
            <Pressable
              onPress={() => {
                onClose();
                router.push(ROUTES.SIGN_IN);
              }}
              className="flex-1 rounded-xl border border-primary/30 py-3 active:opacity-80"
            >
              <Text className="text-center font-semibold text-paper">Log in</Text>
            </Pressable>
          </View>
          <Pressable onPress={onClose} className="mt-4">
            <Text className="text-center text-muted">Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
