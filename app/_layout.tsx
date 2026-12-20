import "@/global.css";

import { ClerkProvider } from "@clerk/expo";
import { resourceCache } from "@clerk/expo/resource-cache";
import { Jersey10_400Regular } from "@expo-google-fonts/jersey-10";
import { JetBrainsMono_400Regular, JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono";
import { PermanentMarker_400Regular } from "@expo-google-fonts/permanent-marker";
import { Roboto_400Regular, Roboto_500Medium, Roboto_700Bold } from "@expo-google-fonts/roboto";
import { isServer, QueryClient, QueryClientProvider, useIsRestoring, useQuery } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import * as Application from "expo-application";
import { useFonts } from "expo-font";
import {
  DarkTheme,
  ErrorBoundary as DefaultErrorBoundary,
  Stack,
  router,
  ThemeProvider,
  type ErrorBoundaryProps,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "nativewind";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, Image, Linking, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { useOutboxSender, useQueuedNights } from "@/components/log/outbox";
import { Button, Icon, Page, Sheet, Text, useIsDesktopWeb } from "@/components/ui";
import { WebNav } from "@/components/WebNav";
import { WHATS_NEW_VERSION, WhatsNewSheet } from "@/components/WhatsNewSheet";
import { ApiError, useApi, unwrap } from "@/lib/api/client";
import { Analytics, captureRenderError } from "@/lib/analytics";
import { useSettings, useUpdateSettings } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import { AuthProvider, useCurrentUser } from "@/lib/auth";
import { SignInPromptProvider } from "@/components/SignInPromptModal";
import { usePushNotifications, usePushPermissionNudge } from "@/lib/push";
import { tokenCache } from "@/lib/clerk-token-cache";
import { persistOptions, QUERY_GC_TIME_MS, useIsOnline } from "@/lib/offline";
import { isIos, isWeb } from "@/lib/platform";
import { ROUTES } from "@/lib/routes";
import { colors } from "@/lib/colors";
import { needsOnboarding } from "@/lib/user";

SplashScreen.preventAutoHideAsync();

const publishableKey: string = (() => {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) {
    throw new Error("Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Set it in your .env file.");
  }
  return key;
})();

// Made once, in the root component's state rather than at module level: a
// Fast Refresh of this file re-runs the module, and a module-level client
// would be replaced under screens still holding the old one (a profile save
// then lands in a cache nothing on screen reads).
const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // Kept a day, so what was loaded is still there to show offline
        // (lib/offline.ts). Not when the web build renders a page on the
        // server: there React Query sets no timers by default, and a day-long
        // one per query would keep every render's cache alive (Metro ran out
        // of memory in the e2e suite).
        gcTime: isServer ? undefined : QUERY_GC_TIME_MS,
        // A 4xx (a deleted review, a mistyped link) won't change on retry, so
        // fail at once and let the screen say so; retry network and 5xx errors.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 3,
      },
    },
  });

// Navigators paint this behind every screen and header (and in any gap a
// screen doesn't cover, like over-scroll on web); without it they fall back
// to React Navigation's light-gray default theme.
const NAV_THEME = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.ink, card: colors.chrome, border: "rgba(255,255,255,0.06)" },
};

// iOS build number of this binary (CFBundleVersion); null on web/Android.
const iosBuild = isIos ? Number(Application.nativeBuildVersion) : NaN;

// Blocks the app behind an "update required" screen when this iOS build is
// older than the server's minimum (minIOSBuild in
// server/internal/httpapi/app_version_handlers.go). Re-checks whenever the
// app returns to the foreground, so a backgrounded app still gets caught.
// Fails open: if the check errors, the app stays usable.
function ForceUpdateGate({ children }: { children: ReactNode }) {
  const api = useApi();
  const enabled = Number.isFinite(iosBuild);
  const { data, refetch } = useQuery({
    queryKey: queryKeys.appVersion(),
    queryFn: () => unwrap(api.GET("/api/app-version")),
    enabled,
  });

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refetch();
    });
    return () => sub.remove();
  }, [enabled, refetch]);

  if (!data || iosBuild >= data.minIosBuild) return children;

  return (
    <Page>
      <View className="flex-1 items-center justify-center gap-4 px-8">
        <Text className="text-center text-2xl font-bold">Update required</Text>
        <Text className="text-center text-muted">
          A new version of Front Left is available. Update in TestFlight to keep using the app.
        </Text>
        <Button onPress={() => Linking.openURL(data.iosUpdateUrl)} className="mt-4 w-full max-w-sm py-3">
          <Text className="text-center font-semibold text-paper">Open TestFlight</Text>
        </Button>
      </View>
    </Page>
  );
}

// How long the splash screen waits for sign-in to load before giving way
// anyway (a slow network): the screens have their own loading states from
// there.
const SPLASH_MAX_MS = 4000;

// The native splash's stamp, as app.json's expo-splash-screen draws it.
const SPLASH_STAMP_SIZE = 160;
// Once ready, the stamp still spins at least this long, so the hand-off
// reads as one motion rather than a flicker.
const SPLASH_MIN_MS = 700;
const SPLASH_SPIN_MS = 1600;
const SPLASH_OUT_MS = 350;

// Whether the app can show its first screen: sign-in is known and what was
// kept from last time (lib/offline.ts) is back, or SPLASH_MAX_MS has passed.
function useAppReady() {
  const { isLoaded } = useCurrentUser();
  const isRestoring = useIsRestoring();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, []);
  return (isLoaded && !isRestoring) || timedOut;
}

// Launching: the native splash (the stamp on black) hands over to this
// copy of it, which spins like a record while the app gets ready, then
// swells and fades into the first screen. On web there's no native splash,
// so nothing.
function LaunchScreen() {
  const ready = useAppReady();
  const reduceMotion = useReducedMotion();
  const [shownAt] = useState(Date.now);
  const [done, setDone] = useState(false);
  const spin = useSharedValue(0);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!reduceMotion) {
      spin.set(withRepeat(withTiming(1, { duration: SPLASH_SPIN_MS, easing: Easing.linear }), -1));
    }
  }, [reduceMotion, spin]);

  useEffect(() => {
    if (!ready) return;
    // In case the stamp never reported loading.
    void SplashScreen.hideAsync();
    const out = setTimeout(
      () => {
        if (!reduceMotion) scale.set(withTiming(1.25, { duration: SPLASH_OUT_MS, easing: Easing.in(Easing.quad) }));
        opacity.set(withTiming(0, { duration: SPLASH_OUT_MS }));
      },
      Math.max(0, SPLASH_MIN_MS - (Date.now() - shownAt)),
    );
    const gone = setTimeout(() => setDone(true), Math.max(0, SPLASH_MIN_MS - (Date.now() - shownAt)) + SPLASH_OUT_MS);
    return () => {
      clearTimeout(out);
      clearTimeout(gone);
    };
  }, [ready, reduceMotion, shownAt, scale, opacity]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const stampStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.get() * 360}deg` }, { scale: scale.get() }],
  }));

  if (done) return null;
  return (
    <Animated.View
      // Holds taps until the app's ready, then lets them through as it fades.
      pointerEvents={ready ? "none" : "auto"}
      style={[StyleSheet.absoluteFill, styles.launch, screenStyle]}
    >
      <Animated.View style={stampStyle}>
        <Image
          source={require("@/assets/splash-icon.png")}
          style={styles.stamp}
          resizeMode="contain"
          // Drawn exactly where the native splash's stamp is, so swapping
          // one for the other doesn't show.
          onLoadEnd={() => void SplashScreen.hideAsync()}
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </Animated.View>
  );
}

// Web has no native splash to hand over from; this keeps expo-splash-screen
// happy there.
function HideSplashWhenReady() {
  const ready = useAppReady();
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  return null;
}

const styles = StyleSheet.create({
  banner: { position: "absolute", left: 0, right: 0, zIndex: 50 },
  launch: { backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", zIndex: 100 },
  stamp: { width: SPLASH_STAMP_SIZE, height: SPLASH_STAMP_SIZE },
});

// A slim note floating over the bottom of the screen: no signal (and that
// what's showing is what was loaded last), and nights posted with no
// signal going up once there is one (components/log/outbox.ts).
function ConnectionBanner() {
  const isOnline = useIsOnline();
  const queued = useQueuedNights();
  const { event, dismiss } = useOutboxSender();
  const { bottom } = useSafeAreaInsets();
  const isDesktopWeb = useIsDesktopWeb();

  const nights = queued.length === 1 ? "1 night" : `${queued.length} nights`;
  let note: { text: string; icon?: "cloud-offline-outline" | "checkmark-circle"; onPress?: () => void } | undefined;
  if (event.type === "sending") note = { text: "Posting your night…" };
  else if (event.type === "posted") {
    const { reviewId } = event;
    note = {
      text: "Your night's up",
      icon: "checkmark-circle",
      onPress: () => {
        dismiss();
        router.push(ROUTES.REVIEW_DETAIL(reviewId));
      },
    };
  } else if (event.type === "drafted") {
    note = {
      text: "Your night didn't go up. It's in your drafts.",
      onPress: () => {
        dismiss();
        router.navigate(ROUTES.REVIEW);
      },
    };
  } else if (!isOnline) {
    note = {
      text: queued.length ? `No signal · ${nights} waiting to post` : "No signal · showing what you last loaded",
      icon: "cloud-offline-outline",
    };
  }
  // Always mounted, so a note leaving can animate out.
  return (
    <View
      pointerEvents="box-none"
      style={[styles.banner, { bottom: isDesktopWeb ? 24 : bottom + 76 }]}
      className="items-center px-4"
    >
      {!!note && (
        <Animated.View key={note.text} entering={FadeInDown} exiting={FadeOutDown}>
          <Pressable
            onPress={note.onPress}
            disabled={!note.onPress}
            accessibilityRole={note.onPress ? "button" : "text"}
            accessibilityLiveRegion="polite"
            className="flex-row items-center gap-2 border border-white/15 bg-chrome px-3.5 py-2.5 active:opacity-80"
          >
            {note.icon ? (
              <Icon name={note.icon} size={15} className="text-paper/80" />
            ) : (
              event.type === "sending" && <ActivityIndicator size="small" color={colors.paper} />
            )}
            <Text variant="label" size="md" className="text-paper">
              {note.text}
            </Text>
            {!!note.onPress && <Icon name="chevron-forward" size={13} className="text-paper/60" />}
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

// Hooks need a component inside AuthProvider; renders nothing.
function PushNotifications() {
  usePushNotifications();
  return null;
}

// Shows the "What's new" sheet once per account (on whichever device opens
// the new build first) to a set-up user who hasn't closed this version yet,
// and otherwise, now and then, the ask to turn notifications on if they're
// off (never both at once).
function WhatsNew() {
  const { me, isSignedIn } = useCurrentUser();
  const settings = useSettings(isSignedIn && !!me && !needsOnboarding(me.username));
  const update = useUpdateSettings();
  const [closed, setClosed] = useState(false);
  const whatsNewDue = !closed && !!settings.data && settings.data.whatsNewSeen < WHATS_NEW_VERSION;
  const nudge = usePushPermissionNudge(!!settings.data && !whatsNewDue);

  if (!whatsNewDue) return nudge.show && <TurnOnNotificationsSheet onClose={nudge.dismiss} onTurnOn={nudge.turnOn} />;
  return (
    <WhatsNewSheet
      onClose={() => {
        setClosed(true);
        update.mutate({ whatsNewSeen: WHATS_NEW_VERSION });
      }}
    />
  );
}

function TurnOnNotificationsSheet({ onClose, onTurnOn }: { onClose: () => void; onTurnOn: () => void }) {
  return (
    <Sheet title="Notifications are off" onClose={onClose}>
      <View className="gap-4 px-4">
        <View className="items-center gap-3 px-2 py-4">
          <Icon name="notifications-outline" size={44} className="text-accent-text" />
          <Text className="text-center text-paper/80">
            Turn them on to hear when a friend tags you at a night, comments on yours, or names one of your IDs.
          </Text>
        </View>
        <Button onPress={onTurnOn} className="py-3">
          <Text className="text-center font-semibold text-paper">Turn on</Text>
        </Button>
        <Pressable onPress={onClose} className="self-center py-1">
          <Text className="text-sm text-muted">Not now</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

// What the stack hands a custom header: the screen's options (its title)
// and whether there's a screen to go back to.
type StackHeaderProps = {
  navigation: { goBack: () => void };
  options: { title?: string };
  back?: unknown;
};

// The bar over every pushed screen: a back chevron (when there's somewhere
// to go back to) and the screen's title beside it, on the chrome color.
function StackHeader({ navigation, options, back }: StackHeaderProps) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top, backgroundColor: colors.chrome }}>
      <View className="h-12 flex-row items-center gap-1 px-2">
        {!!back && (
          <Pressable
            onPress={navigation.goBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="p-1.5 active:opacity-70"
          >
            <Icon name="chevron-back" size={24} className="text-paper" />
          </Pressable>
        )}
        <Text
          variant="display"
          accessibilityRole="header"
          className={`flex-1 text-2xl text-paper ${back ? "" : "pl-2"}`}
          numberOfLines={1}
        >
          {options.title ?? ""}
        </Text>
      </View>
    </View>
  );
}

// expo-router renders this in place of the app when a screen throws while
// rendering; report it to PostHog, then show the router's default error screen.
export function ErrorBoundary(props: ErrorBoundaryProps) {
  const { error } = props;
  useEffect(() => {
    captureRenderError(error);
  }, [error]);
  return <DefaultErrorBoundary {...props} />;
}

// On a phone, what's loaded is kept between launches (lib/offline.ts).
function QueryProvider({ client, children }: { client: QueryClient; children: ReactNode }) {
  if (!persistOptions) return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return (
    <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
      {children}
    </PersistQueryClientProvider>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(makeQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_700Bold,
    Jersey10_400Regular,
    // Anton with its line box trimmed to its capitals (scripts/trim-anton.mjs),
    // so tight line heights don't cut their tops off.
    Anton_400Regular: require("@/assets/fonts/Anton-Trimmed.ttf"),
    JetBrainsMono_400Regular,
    JetBrainsMono_700Bold,
    PermanentMarker_400Regular,
  });
  const { setColorScheme } = useColorScheme();
  const isDesktopWeb = useIsDesktopWeb();

  // The zine design (dark concrete wall, colored paper cards) only comes in
  // dark. Style for it directly - don't add light/dark class pairs.
  useEffect(() => {
    setColorScheme("dark");
  }, [setColorScheme]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ClerkProvider
      tokenCache={tokenCache}
      publishableKey={publishableKey}
      // Keeps the session's Clerk resources on the phone, so a launch with
      // no signal still knows who's signed in (lib/offline.ts).
      __experimental_resourceCache={isWeb ? undefined : resourceCache}
    >
      <SafeAreaProvider>
        <QueryProvider client={queryClient}>
          <AuthProvider>
            {isWeb && <HideSplashWhenReady />}
            <PushNotifications />
            <Analytics />
            <StatusBar style="light" />
            <SignInPromptProvider>
              <ThemeProvider value={NAV_THEME}>
                <ForceUpdateGate>
                  <Stack
                    screenOptions={{
                      // Desktop web gets the same persistent top nav as the tabs group
                      // instead of a per-page title bar; phone-width web and native get
                      // our own bar, a back chevron with the title left-aligned beside
                      // it (iOS's native bar always centers the title).
                      header: isDesktopWeb ? () => <WebNav /> : (props: StackHeaderProps) => <StackHeader {...props} />,
                      contentStyle: { backgroundColor: colors.ink },
                    }}
                  >
                    <Stack.Screen name="index" options={{ headerShown: false }} />
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                  </Stack>
                  <WhatsNew />
                  <ConnectionBanner />
                </ForceUpdateGate>
              </ThemeProvider>
            </SignInPromptProvider>
            {!isWeb && <LaunchScreen />}
          </AuthProvider>
        </QueryProvider>
      </SafeAreaProvider>
    </ClerkProvider>
  );
}
