import { useSignUp } from "@clerk/expo";
import { Link, router } from "expo-router";
import { type ReactNode, useState } from "react";
import { Image, View } from "react-native";

import { AppleSignIn } from "@/components/auth/AppleSignIn";
import { AuthButton, AuthField, AuthScreen, FieldLabel, LOGO } from "@/components/auth/parts";
import { Checkbox, FormMessage, HEADLINE_FONT, PromptCard, Text } from "@/components/ui";

import { track } from "@/lib/analytics";
import { authErrorCode, clerkErrorMessage } from "@/lib/clerk";
import { ROUTES } from "@/lib/routes";

export default function SignUpScreen() {
  const { signUp, fetchStatus } = useSignUp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [isOldEnough, setIsOldEnough] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The email's already on an account: offer the way to sign in instead.
  const [accountExists, setAccountExists] = useState(false);
  // Held from the tap until the request finishes: creating the account and
  // sending the email code can take a while, and Clerk's fetchStatus doesn't
  // cover all of it.
  const [submitting, setSubmitting] = useState(false);
  // Fields left at least once, so their errors wait until someone's done
  // typing instead of shouting at an empty form.
  const [touched, setTouched] = useState({ email: false, password: false });

  const trimmedEmail = email.trim();
  const emailError = !trimmedEmail
    ? "Enter your email."
    : !EMAIL_PATTERN.test(trimmedEmail)
      ? "That doesn't look like an email address."
      : null;
  const passwordError = !password ? "Choose a password." : null;
  // What's still needed before the button works, said under it.
  const missing = [
    emailError && "add your email",
    passwordError && "choose a password",
    !isOldEnough && "confirm you're 16 or older",
    !acceptedTerms && "agree to the Terms",
  ].filter((item): item is string => !!item);
  const canSubmit = !missing.length;

  const navigateAfterAuth = async () => {
    track("signup_completed", { method: "email" });
    await signUp.finalize({
      navigate: ({ session, decorateUrl }) => {
        if (session?.currentTask) return;
        const url = decorateUrl(ROUTES.FEED as string);
        if (url.startsWith("http")) window.location.href = url;
        else router.dismissTo(ROUTES.FEED);
      },
    });
  };

  const onSubmit = async () => {
    setError(null);
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      // legalAccepted records the agreement (legal_accepted_at) on the Clerk user.
      const { error: submitError } = await signUp.password({
        emailAddress: trimmedEmail,
        password,
        legalAccepted: true,
      });
      if (submitError) {
        const code = authErrorCode(submitError);
        track("auth_failed", { method: "email", step: "sign_up", code });
        // Every refusal says why, a bad field or not (a failed bot check,
        // sign-ups turned off): a step that fails silently reads as broken.
        // An email that's taken is someone back for their account.
        setAccountExists(code === "form_identifier_exists");
        setError(
          code === "form_identifier_exists"
            ? "There's already an account with this email."
            : clerkErrorMessage(submitError),
        );
        return;
      }

      const { error: sendError } = await signUp.verifications.sendEmailCode();
      if (sendError) {
        track("auth_failed", { method: "email", step: "send_code", code: authErrorCode(sendError) });
        setError(clerkErrorMessage(sendError));
        return;
      }
      // Past the form: the email code is the step left to drop off at.
      track("signup_started", { method: "email" });
      setPendingVerification(true);
    } catch (err) {
      track("auth_failed", { method: "email", step: "sign_up", code: authErrorCode(err) });
      setError(clerkErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const onVerify = async () => {
    setError(null);
    if (!code.trim()) {
      setError("Enter the code from your email.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: verifyError } = await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (verifyError) {
        track("auth_failed", { method: "email", step: "verify", code: authErrorCode(verifyError) });
        setError(clerkErrorMessage(verifyError));
        return;
      }
      if (signUp.status === "complete") {
        await navigateAfterAuth();
        return;
      }
      // Verified, but Clerk wants more before it makes the account (a field
      // the dashboard made required that this form doesn't ask for). Say so
      // instead of sitting on the code screen.
      track("auth_failed", { method: "email", step: "incomplete" });
      const missing = signUp.missingFields?.join(", ");
      setError(
        missing
          ? `Your email's verified, but the account still needs: ${missing}. Try signing in, or contact support.`
          : "Your email's verified, but the account couldn't be finished. Try signing in.",
      );
    } catch (err) {
      track("auth_failed", { method: "email", step: "verify", code: authErrorCode(err) });
      setError(clerkErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingVerification) {
    return (
      <TicketScreen>
        <Text variant="display" className="pr-24 text-[28px] uppercase leading-7 text-paper">
          Check your email
        </Text>
        <Text className="text-paper/70">We sent a code to {email.trim()}.</Text>
        <AuthField
          label="Verification code"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          onChangeText={setCode}
        />
        <FormMessage>{error}</FormMessage>
        <AuthButton label="Verify" onPress={onVerify} loading={submitting || fetchStatus === "fetching"} />
      </TicketScreen>
    );
  }

  return (
    <TicketScreen
      footer={
        <Link href={ROUTES.FEED} replace>
          <Text className="text-sm text-paper/70">Just browse</Text>
        </Link>
      }
    >
      <Text variant="display" className="pr-24 text-[28px] uppercase leading-7 text-paper">
        Create your account
      </Text>
      {/* Up top, not in the footer: someone signed out lands here from the
          sign-up sheet and went looking for the way back into their account. */}
      <Link href={ROUTES.SIGN_IN} replace>
        <Text className="text-paper/70">
          Already have an account? <Text className="font-bold text-paper underline">Sign in</Text>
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
        onBlur={() => setTouched((t) => ({ ...t, email: true }))}
        error={touched.email && emailError}
      />
      <AuthField
        label="Password"
        secureTextEntry
        autoComplete="new-password"
        placeholder="••••••••"
        value={password}
        onChangeText={setPassword}
        onBlur={() => setTouched((t) => ({ ...t, password: true }))}
        error={touched.password && passwordError}
      />
      <View className="gap-3 py-1">
        <Checkbox checked={isOldEnough} onCheckedChange={setIsOldEnough} label="I'm 16 or older">
          <Text className="text-sm text-paper">I&apos;m 16 or older</Text>
        </Checkbox>
        <Checkbox
          checked={acceptedTerms}
          onCheckedChange={setAcceptedTerms}
          label="I agree to the Terms of Service and Privacy Policy"
        >
          <Text className="text-sm text-paper">
            I agree to the{" "}
            <Link href={ROUTES.TERMS} asChild>
              <Text className="text-sm text-paper underline">Terms</Text>
            </Link>{" "}
            and{" "}
            <Link href={ROUTES.PRIVACY} asChild>
              <Text className="text-sm text-paper underline">Privacy Policy</Text>
            </Link>
            , including the zero-tolerance rules for abusive content
          </Text>
        </Checkbox>
      </View>
      <FormMessage>{error}</FormMessage>
      {accountExists && (
        <PromptCard
          title="Sign in instead"
          message="Forgot the password? There's a way in without it there."
          onPress={() => router.replace(ROUTES.SIGN_IN)}
        />
      )}
      <View nativeID="clerk-captcha" />
      <AuthButton
        label="Get stamped in"
        onPress={onSubmit}
        disabled={!canSubmit}
        loading={submitting || fetchStatus === "fetching"}
      />
      {!canSubmit && <Text className="text-sm text-paper/60">To continue, {joinList(missing)}.</Text>}
    </TicketScreen>
  );
}

// Enough to catch a typo or a missing @; Clerk checks the rest.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// "a", "a and b", "a, b and c".
function joinList(items: string[]) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const PERFORATION_DASHES = Array.from({ length: 48 }, (_, i) => i);

// The perforation across a ticket: a row of short dashes. Drawn as views
// rather than a dashed border, which iOS renders as a row of dots when only
// one side has a width; and with no half-circle bites at the ends, which
// showed as black dots on the wall since they can't be cut out of it.
function Perforation() {
  return (
    <View className="h-0.5 flex-row gap-1.5 overflow-hidden bg-stub-dark px-[18px]">
      {PERFORATION_DASHES.map((i) => (
        <View key={i} className="h-0.5 w-2 bg-paper/35" />
      ))}
    </View>
  );
}

// Sign up as an "admit one" ticket: a light stub with the logo stamped half
// over its edge, a perforation, and the form on the dark half. `footer` is
// the row of links under it.
function TicketScreen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const issued = new Date()
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .toUpperCase();
  return (
    <AuthScreen contentClassName="flex-grow px-[22px] pb-7 pt-12">
      <View className="w-full max-w-md self-center">
        <View className="h-[3px] bg-primary" />
        <View className="min-h-[168px] justify-between gap-3 bg-stub-light px-[22px] py-5">
          <View className="flex-row justify-between">
            <FieldLabel className="font-bold text-ink">Admit one</FieldLabel>
            <FieldLabel className="text-ink/60">{issued}</FieldLabel>
          </View>
          <View className="gap-1 pr-20">
            <Text variant="label" size="sm" className="text-ink/60">
              BeatBox&apos;d presents
            </Text>
            <Text variant="display" className="text-[40px] uppercase text-ink" style={{ fontFamily: HEADLINE_FONT }}>
              Your nights,{"\n"}logged
            </Text>
          </View>
          <Image
            source={LOGO}
            accessibilityIgnoresInvertColors
            className="absolute"
            style={{ right: 14, bottom: -40, width: 96, height: 96, zIndex: 2, transform: [{ rotate: "10deg" }] }}
          />
        </View>
        <Perforation />
        <View className="gap-3 border-x border-b border-stub-edge bg-stub-dark p-[22px]">{children}</View>
      </View>
      {!!footer && (
        <>
          <View className="min-h-8 flex-grow" />
          <View className="w-full max-w-md flex-row justify-end self-center">{footer}</View>
        </>
      )}
    </AuthScreen>
  );
}
