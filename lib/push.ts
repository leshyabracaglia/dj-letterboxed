import { useAuth } from "@clerk/expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";

import { track } from "./analytics";
import { useApi, unwrap } from "./api/client";
import { queryKeys } from "./api/queryKeys";
import { clearQueryCache } from "./offline";
import type { PushTokenInput } from "./api/types";
import { ROUTES } from "./routes";
import { isAndroid } from "@/lib/platform";

// Push notifications for follows, likes, comments and tags (sent by
// server/internal/httpapi/notify.go), and the nudge that people you follow
// logged nights while you were away (reengage.go), and the Sunday "how was
// your weekend?" reminder (weekend.go). Native only: lib/push.web.ts stubs
// this out, since expo-notifications doesn't support web.

// Show notifications that arrive while the app is open, too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// This device's token once registered, so sign-out can unregister it.
let registeredToken: string | undefined;
// Registers this device for the signed-in user, while one is; for when
// notifications get turned on from the app's own pop-up.
let registerAgain: (() => void) | undefined;

async function getPushToken(): Promise<string | undefined> {
  // Android 13+ won't show the permission prompt until a channel exists.
  if (isAndroid) {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status === "undetermined") {
    // The system prompt counts as an ask, so the "turn them on" sheet waits
    // a full NUDGE_EVERY_MS before following up a "Don't Allow".
    await markNudged();
    ({ status } = await Notifications.requestPermissionsAsync());
    track("push_permission_answered", { granted: status === "granted", from: "first_launch" });
  }
  if (status !== "granted") return undefined;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

// The server sends what happened, not a path; routes stay in ROUTES.
function routeFor(data: Record<string, unknown> | undefined) {
  // A follow, or a friend checking in where you are: their profile.
  if ((data?.type === "follow" || data?.type === "here_too") && typeof data.username === "string") {
    return ROUTES.USER(data.username);
  }
  // Anything about a night (a like, comment, tag or ID).
  if (typeof data?.reviewId === "string") return ROUTES.REVIEW_DETAIL(data.reviewId);
  if (data?.type === "following_logs") return ROUTES.FEED;
  if (data?.type === "weekend_log") return ROUTES.REVIEW;
  return undefined;
}

// `coldStart`: the tap launched the app from closed, rather than bringing
// it back from the background.
function openNotification(response: Notifications.NotificationResponse, coldStart = false) {
  const data = response.notification.request.content.data;
  track("notification_opened", {
    type: typeof data?.type === "string" ? data.type : "unknown",
    via: "push",
    coldStart,
  });
  const route = routeFor(data);
  if (route) router.push(route);
}

/** Registers this device for the signed-in user's notifications (asking for
 * permission the first time) and opens the right screen when one is
 * tapped. Mount once, inside AuthProvider. */
export function usePushNotifications() {
  const { isSignedIn } = useAuth();
  const api = useApi();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    const register = async () => {
      try {
        const token = await getPushToken();
        if (!token || cancelled) return;
        // The time zone, so the weekend reminder arrives at 1pm local.
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const body: PushTokenInput = { token, platform: Platform.OS, timezone };
        await unwrap(api.POST("/api/users/me/push-tokens", { body }));
        registeredToken = token;
      } catch (err) {
        // No token on simulators or Expo Go; the app works fine without.
        console.warn("Push notification registration failed", err);
      }
    };
    register();
    registerAgain = register;
    // Coming back to the app, maybe from turning notifications on in
    // Settings: register then, if this device isn't yet.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !registeredToken) register();
    });
    return () => {
      cancelled = true;
      registerAgain = undefined;
      sub.remove();
    };
  }, [isSignedIn, api]);

  useEffect(() => {
    // A tap that launched the app from closed, then any later ones.
    const launch = Notifications.getLastNotificationResponse();
    if (launch) {
      openNotification(launch, true);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener((response) => openNotification(response));
    // Each push is also a new entry in the in-app list and its badge.
    const received = Notifications.addNotificationReceivedListener(() =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all() }),
    );
    return () => {
      sub.remove();
      received.remove();
    };
  }, [queryClient]);
}

/** Clerk's signOut, after unregistering this device so the account's
 * notifications stop arriving here. Use instead of useAuth().signOut. */
export function useSignOut() {
  const { signOut } = useAuth();
  const api = useApi();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const token = registeredToken;
    if (token) {
      const body: PushTokenInput = { token, platform: Platform.OS };
      // Best effort: never block signing out on it.
      await unwrap(api.DELETE("/api/users/me/push-tokens", { body })).catch(() => {});
      registeredToken = undefined;
    }
    // Before signOut: the sign-out resets analytics to a new anonymous id.
    track("signed_out");
    await signOut();
    // What this account loaded, kept for offline (lib/offline.ts), goes
    // with it.
    await clearQueryCache(queryClient).catch(() => {});
  }, [api, queryClient, signOut]);
}

// How often someone with notifications off is asked to turn them on.
const NUDGE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const NUDGE_STORAGE_KEY = "push-nudge-at";

async function markNudged() {
  await AsyncStorage.setItem(NUDGE_STORAGE_KEY, String(Date.now())).catch(() => {});
}

/** Whether to show the sheet asking someone with notifications turned off
 * to turn them on: at most once every NUDGE_EVERY_MS on this device, and
 * never before they've answered the system prompt. iOS shows that prompt
 * only once, so after a "Don't Allow" turning them on means Settings; on
 * Android the app can sometimes ask again itself. Pass `enabled` false
 * until the person is set up and nothing else is showing. */
export function usePushPermissionNudge(enabled: boolean) {
  const [show, setShow] = useState(false);
  const [canAskAgain, setCanAskAgain] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const permission = await Notifications.getPermissionsAsync();
        if (permission.status !== "denied") return;
        const last = Number(await AsyncStorage.getItem(NUDGE_STORAGE_KEY));
        if (Date.now() - last < NUDGE_EVERY_MS || cancelled) return;
        await markNudged();
        if (cancelled) return;
        setCanAskAgain(permission.canAskAgain);
        setShow(true);
      } catch {
        // No nudge this time.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const dismiss = useCallback(() => setShow(false), []);
  // The app's own pop-up where the system still allows it, otherwise the
  // app's page in Settings; usePushNotifications registers the device once
  // they're on.
  const turnOn = useCallback(async () => {
    setShow(false);
    if (canAskAgain) {
      const { status } = await Notifications.requestPermissionsAsync().catch(() => ({ status: "denied" }));
      track("push_permission_answered", { granted: status === "granted", from: "nudge" });
      if (status === "granted") registerAgain?.();
      return;
    }
    await Linking.openSettings().catch(() => {});
  }, [canAskAgain]);

  return { show, dismiss, turnOn };
}
