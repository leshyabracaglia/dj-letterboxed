import { isClerkAPIResponseError, useClerk } from "@clerk/expo";
import { useSignInWithApple } from "@clerk/expo/apple";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import * as AppleAuthentication from "expo-apple-authentication";
import { Link, router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { FormMessage, Text } from "@/components/ui";
import { captureError, track } from "@/lib/analytics";
import { authErrorCode, clerkErrorMessage } from "@/lib/clerk";
import { useInstallSource } from "@/lib/installSource";
import { isIos } from "@/lib/platform";
import { ROUTES } from "@/lib/routes";

/** Sign in with Apple, on the iPhone app only: one tap to sign in, or to
 * make an account (which then picks a username in onboarding like any
 * other). Signing up this way skips the sign-up form's checkboxes, so the
 * line under the button says what continuing agrees to. Renders nothing
 * elsewhere. Followed by an "or" above the email form. Signing in heads to
 * the feed, or with `onDone` (from the sign-up prompt) calls that instead,
 * leaving them where they were. */
// "user_" and 8 letters and digits, like the server's fallback username.
function placeholderUsername() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  return `user_${Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("")}`;
}

// What went wrong, for analytics: a thrown error's message, cut short.
// Nothing here was typed by anyone (Apple's sheet, Clerk and the native
// module write these), so unlike the email forms it's safe to send.
function appleFailureReason(err: unknown): string {
  if (isClerkAPIResponseError(err)) return "";
  return err instanceof Error ? err.message.slice(0, 120) : "";
}

// What to tell them. Clerk's errors say what to fix; Apple's own (the sheet
// failing before it opens, as it does on a phone with no Apple Account
// signed in, like App Review's) only say "unknown reason", so point them at
// what usually causes it and at email instead.
function appleErrorMessage(err: unknown): string {
  if (isClerkAPIResponseError(err)) return clerkErrorMessage(err, "Couldn't sign in with Apple. Try again.");
  const code = authErrorCode(err);
  const sheetFailed =
    code.startsWith("ERR_") || (err instanceof Error && err.message.includes("not available on this device"));
  return sheetFailed
    ? "Sign in with Apple didn't open. Check you're signed in to your Apple Account in Settings, or sign up with email instead."
    : "Couldn't sign in with Apple. Try again, or sign up with email instead.";
}

export function AppleSignIn({ buttonStyle, onDone }: { buttonStyle: "white" | "black"; onDone?: () => void }) {
  const install = useInstallSource();
  if (!isIos) return null;
  // Sign in with Apple has never worked from a TestFlight install (App
  // Review's phones count as one too): Apple's sheet fails at once with its
  // "unknown reason" error, while App Store installs sign in fine. So testers
  // and App Review get email only, which Apple allows since there's no other
  // company's sign-in on offer. Hidden until the source is read, so it
  // doesn't flash up and vanish.
  if (!install.loaded || install.source === "testflight") return null;
  return <AppleSignInButton buttonStyle={buttonStyle} onDone={onDone} />;
}

function AppleSignInButton({ buttonStyle, onDone }: { buttonStyle: "white" | "black"; onDone?: () => void }) {
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const clerk = useClerk();
  // The attempts in progress before a tap, to tell a cancelled Apple sheet
  // (nothing new started) from a sign-up or sign-in left unfinished.
  const { signIn: signInBefore } = useSignIn();
  const { signUp: signUpBefore } = useSignUp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPress = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    track("apple_auth_started");
    const before = { signIn: signInBefore?.id, signUp: signUpBefore?.id };
    try {
      const { createdSessionId, setActive, signIn, signUp } = await startAppleAuthenticationFlow();
      let sessionId = createdSessionId;
      // A new account comes back unfinished when the Clerk instance wants
      // something the Apple token doesn't carry. Agreeing to the Terms is the
      // one we expect (the line under the button says continuing agrees, as
      // the email form's checkboxes do), so record it and finish.
      // A username, if the Clerk instance requires one, is a placeholder in
      // the server's fallback shape, so onboarding still has them pick theirs
      // straight after (see needsOnboarding).
      if (!sessionId && signUp?.status === "missing_requirements") {
        const missing = signUp.missingFields;
        const fill = {
          ...(missing.includes("legal_accepted") ? { legalAccepted: true } : {}),
          ...(missing.includes("username") ? { username: placeholderUsername() } : {}),
        };
        if (Object.keys(fill).length) {
          const updated = await signUp.update(fill);
          sessionId = updated.createdSessionId ?? signUp.createdSessionId;
        }
      }
      if (!sessionId || !setActive) {
        // Cancelled in Apple's sheet: no sign-up or sign-in was started.
        // Recorded all the same: if this ever isn't really a cancel, it's the
        // tap that does nothing, which otherwise leaves no trace.
        if (signUp?.id === before.signUp && signIn?.id === before.signIn) {
          track("apple_auth_cancelled");
          return;
        }
        // Anything else left unfinished would otherwise leave them on this
        // screen with nothing happening. Which fields (names only) goes to
        // analytics, so a Clerk setting the app doesn't cover shows up.
        track("auth_failed", {
          method: "apple",
          step: signUp?.status ?? signIn?.status ?? "unknown",
          missing: signUp?.missingFields?.join(",") ?? "",
        });
        throw new Error(
          signUp?.status === "missing_requirements"
            ? `Apple sign-up needs: ${signUp.missingFields.join(", ")}`
            : `Apple sign-in stopped at: ${signIn?.status ?? signUp?.status}`,
        );
      }
      // A new account's session comes from the sign-up; an existing one's
      // from the sign-in it was handed to.
      track(signUp?.createdSessionId === sessionId ? "signup_completed" : "signed_in", { method: "apple" });
      await setActive({ session: sessionId });
      if (onDone) onDone();
      else router.dismissTo(ROUTES.FEED);
    } catch (err) {
      console.warn("Sign in with Apple failed", err);
      captureError(err, { flow: "apple_sign_in" });
      track("auth_failed", {
        method: "apple",
        step: "error",
        code: authErrorCode(err),
        reason: appleFailureReason(err),
      });
      setError(appleErrorMessage(err));
      // An Apple attempt that got as far as Clerk leaves its sign-up or
      // sign-in in progress on the client, and the email form would pick it
      // up: signUp.password() patches the sign-up in progress rather than
      // starting its own. Drop them so trying email next starts clean.
      clerk.client?.resetSignUp();
      clerk.client?.resetSignIn();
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
          <Text className="text-xs text-paper underline">Terms</Text>
        </Link>{" "}
        and{" "}
        <Link href={ROUTES.PRIVACY} asChild>
          <Text className="text-xs text-paper underline">Privacy Policy</Text>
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
