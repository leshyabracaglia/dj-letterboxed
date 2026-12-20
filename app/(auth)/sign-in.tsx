import { useSignIn } from "@clerk/expo";
import { Link, router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppleSignIn } from "@/components/auth/AppleSignIn";
import { AuthBrand, AuthButton, AuthField, AuthTitle, WallPanelScreen } from "@/components/auth/parts";
import { FormMessage, PromptCard, Text } from "@/components/ui";

import { track } from "@/lib/analytics";
import { authErrorCode, clerkErrorMessage } from "@/lib/clerk";
import { isIos } from "@/lib/platform";
import { ROUTES } from "@/lib/routes";

// Which emailed code the code screen is waiting for: a one-time code to sign
// in without a password, or Clerk's second-factor / new-device check.
type CodeStep = "sign_in" | "mfa";

// Clerk's own wording for the usual ways a password sign-in fails is terse
// and says nothing about what to do; these say it, and point at the ways in
// that don't need the password (the "Can't get in?" options under the form).
const SIGN_IN_ERRORS: Record<string, string> = {
  form_password_incorrect: "That password isn't right. Try it again, or get in without it below.",
  form_identifier_not_found: "There's no account with that email. Check it for typos, or make an account.",
  // The Apple button is only on iOS.
  strategy_for_user_invalid: isIos
    ? "This account doesn't have a password. It was probably made with Sign in with Apple, so use that button above."
    : "This account doesn't have a password. It was probably made with Sign in with Apple in the iPhone app, so sign in there.",
  form_password_pwned: "That password turned up in a data breach somewhere else, so it needs changing. Reset it below.",
};

export default function SignInScreen() {
  const { signIn, errors, fetchStatus } = useSignIn();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeStep, setCodeStep] = useState<CodeStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A password attempt has failed: the ways in without it move from a small
  // link to their own boxes, since that's when people go looking for them.
  const [failed, setFailed] = useState(false);

  const busy = fetchStatus === "fetching";

  const navigateAfterAuth = async () => {
    track("signed_in", { method: codeStep === "sign_in" ? "email_code" : "email" });
    await signIn.finalize({
      navigate: ({ session, decorateUrl }) => {
        if (session?.currentTask) return;
        const url = decorateUrl(ROUTES.FEED as string);
        if (url.startsWith("http")) window.location.href = url;
        else router.dismissTo(ROUTES.FEED);
      },
    });
  };

  // After a first factor (password or emailed code) is accepted: finish, or
  // move on to the emailed second-factor / new-device check.
  const continueSignIn = async () => {
    if (signIn.status === "complete") {
      await navigateAfterAuth();
    } else if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") {
      const emailFactor = signIn.supportedSecondFactors?.find((factor) => factor.strategy === "email_code");
      if (emailFactor) {
        await signIn.mfa.sendEmailCode();
        setCode("");
        setCodeStep("mfa");
      } else {
        setError("This sign-in needs verification we don't support yet.");
      }
    }
  };

  const onSubmit = async () => {
    setError(null);
    const { error: submitError } = await signIn.password({
      identifier: email,
      password,
    });
    if (submitError) {
      const code = authErrorCode(submitError);
      track("auth_failed", { method: "email", step: "sign_in", code });
      setFailed(true);
      // The usual failures get words that say what to do. Other field errors
      // show under their fields; anything else (a bot check, a locked
      // account) needs saying here.
      if (SIGN_IN_ERRORS[code]) setError(SIGN_IN_ERRORS[code]);
      else if (!errors.fields.identifier && !errors.fields.password) setError(clerkErrorMessage(submitError));
      return;
    }
    await continueSignIn();
  };

  const sendSignInCode = async () => {
    track("sign_in_code_requested", { after_failure: failed });
    setError(null);
    if (!email.trim()) {
      setError("Enter your email first");
      return;
    }
    const { error: sendError } = await signIn.emailCode.sendCode({ emailAddress: email.trim() });
    if (sendError) {
      setError(clerkErrorMessage(sendError));
      return;
    }
    setCode("");
    setCodeStep("sign_in");
  };

  const onVerify = async () => {
    setError(null);
    const { error: verifyError } =
      codeStep === "sign_in"
        ? await signIn.emailCode.verifyCode({ code: code.trim() })
        : await signIn.mfa.verifyEmailCode({ code: code.trim() });
    if (verifyError) {
      setError(clerkErrorMessage(verifyError));
      return;
    }
    await continueSignIn();
  };

  if (codeStep) {
    const isSignInCode = codeStep === "sign_in";
    return (
      <WallPanelScreen>
        <AuthBrand />
        <AuthTitle className="text-[44px]">{isSignInCode ? "Check your email" : "Verify it's you"}</AuthTitle>
        <Text className="text-paper/70">
          {isSignInCode
            ? `We sent a sign-in code to ${email.trim()}.`
            : `We sent a code to ${email.trim()} to confirm this new device.`}
        </Text>
        <AuthField
          label={isSignInCode ? "Sign-in code" : "Verification code"}

          keyboardType="number-pad"
          autoComplete="one-time-code"
          value={code}
          onChangeText={setCode}
        />
        <FormMessage>{error}</FormMessage>
        <AuthButton label={isSignInCode ? "Sign in" : "Verify"} onPress={onVerify} loading={busy} />
        {isSignInCode && (
          <View className="items-center gap-4 pt-2">
            <Pressable onPress={sendSignInCode} disabled={busy}>
              <Text className="text-paper">Resend code</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setError(null);
                setCodeStep(null);
              }}
            >
              <Text className="text-paper/70">Use your password instead</Text>
            </Pressable>
          </View>
        )}
      </WallPanelScreen>
    );
  }

  return (
    <WallPanelScreen>
      <AuthBrand />
      <AuthTitle className="text-[44px]">Welcome back</AuthTitle>
      {/* Up top, not in the footer: people new to the app land here too
          (an old "Log in" link, a sign-out) and went for "Forgot?" instead. */}
      <Link href={ROUTES.SIGN_UP} replace>
        <Text className="text-paper/70">
          New here? <Text className="font-bold text-paper underline">Make an account</Text>
        </Text>
      </Link>
      <AppleSignIn buttonStyle="white" />
      <AuthField
        label="Email"

        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChangeText={setEmail}
      />
      <AuthField
        label="Password"

        aside={
          <Link
            href={ROUTES.FORGOT_PASSWORD(email.trim() ? { email: email.trim() } : undefined)}
            onPress={() => track("password_reset_opened", { after_failure: failed })}
          >
            <Text className="text-sm text-paper underline">Forgot password?</Text>
          </Link>
        }
        secureTextEntry
        autoComplete="password"
        placeholder="••••••••"
        value={password}
        onChangeText={setPassword}
      />
      {/* Our message replaces Clerk's field one when there is one, so the
          same failure isn't said twice. */}
      {!error && <FormMessage>{errors.fields.identifier?.message}</FormMessage>}
      {!error && <FormMessage>{errors.fields.password?.message}</FormMessage>}
      <FormMessage>{error}</FormMessage>
      <View className="pt-1">
        <AuthButton label="Sign in" onPress={onSubmit} loading={busy} />
      </View>
      {failed ? (
        <View className="gap-2.5 pt-2">
          <Text variant="label" size="md" className="text-paper/70">
            Can&apos;t get in?
          </Text>
          <PromptCard
            title="Email me a sign-in code"
            message="No password needed: we email you a code to type in."
            onPress={sendSignInCode}
            disabled={busy}
          />
          <PromptCard
            title="Reset my password"
            message="We'll email you a code to set a new one."
            onPress={() => {
              track("password_reset_opened", { after_failure: true });
              router.push(ROUTES.FORGOT_PASSWORD(email.trim() ? { email: email.trim() } : undefined));
            }}
          />
        </View>
      ) : (
        <Pressable onPress={sendSignInCode} disabled={busy} className="items-center py-1">
          <Text className="text-sm text-paper underline">Email me a sign-in code instead</Text>
        </Pressable>
      )}
      <View className="mt-4 flex-row justify-end border-t border-white/25 pt-3">
        <Link href={ROUTES.FEED} replace>
          <Text className="text-sm text-paper/70">Just browse</Text>
        </Link>
      </View>
    </WallPanelScreen>
  );
}
