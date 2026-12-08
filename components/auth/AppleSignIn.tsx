import { useSignInWithApple } from "@clerk/expo/apple";
import * as AppleAuthentication from "expo-apple-authentication";
import { Link, router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { FormMessage, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import { clerkErrorMessage } from "@/lib/clerk";
import { isIos } from "@/lib/platform";
import { ROUTES } from "@/lib/routes";

/** Sign in with Apple, on the iPhone app only: one tap to sign in, or to
 * make an account (which then picks a username in onboarding like any
 * other). Signing up this way skips the sign-up form's checkboxes, so the
 * line under the button says what continuing agrees to. Renders nothing
 * elsewhere. Followed by an "or" above the email form. Signing in heads to
 * the feed, or with `onDone` (from the sign-up prompt) calls that instead,
 * leaving them where they were. */
export function AppleSignIn({ buttonStyle, onDone }: { buttonStyle: "white" | "black"; onDone?: () => void }) {
  if (!isIos) return null;
  return <AppleSignInButton buttonStyle={buttonStyle} onDone={onDone} />;
}

function AppleSignInButton({ buttonStyle, onDone }: { buttonStyle: "white" | "black"; onDone?: () => void }) {
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPress = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    track("apple_auth_started");
    try {
      const { createdSessionId, setActive, signUp } = await startAppleAuthenticationFlow();
      // Cancelled in Apple's sheet.
      if (!createdSessionId || !setActive) return;
      // A new account's session comes from the sign-up; an existing one's
      // from the sign-in it was handed to.
      track(signUp?.createdSessionId === createdSessionId ? "signup_completed" : "signed_in", { method: "apple" });
      await setActive({ session: createdSessionId });
      if (onDone) onDone();
      else router.dismissTo(ROUTES.FEED);
    } catch (err) {
      setError(clerkErrorMessage(err, "Couldn't sign in with Apple. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-3">
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          buttonStyle === "white"
            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={0}
        style={{ height: 48, opacity: busy ? 0.6 : 1 }}
        onPress={onPress}
      />
      <Text className="text-xs text-paper/70">
        By continuing with Apple you confirm you&apos;re 16 or older and agree to the{" "}
        <Link href={ROUTES.TERMS} asChild>
          <Text className="text-xs text-primary-dark underline">Terms</Text>
        </Link>{" "}
        and{" "}
        <Link href={ROUTES.PRIVACY} asChild>
          <Text className="text-xs text-primary-dark underline">Privacy Policy</Text>
        </Link>
        .
      </Text>
      <FormMessage>{error}</FormMessage>
      <View className="flex-row items-center gap-3">
        <View className="h-px flex-1 bg-paper/25" />
        <Text className="text-xs uppercase text-paper/60">or with email</Text>
        <View className="h-px flex-1 bg-paper/25" />
      </View>
    </View>
  );
}
