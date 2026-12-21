import Constants from "expo-constants";
import { useGlobalSearchParams, useSegments } from "expo-router";
import PostHog from "posthog-react-native";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { useCurrentUser } from "./auth";
import { isWeb } from "./platform";

// Product analytics in PostHog: daily actives, retention, funnels. Off in
// development and wherever EXPO_PUBLIC_POSTHOG_KEY isn't set, so local runs
// and tests never send anything. Events carry no text anyone wrote and no
// location, only what kind of thing happened. On the web it's on only at
// the real address: every Vercel preview gets opened by headless deploy
// checks, which would otherwise count as people. The web app stays at
// app.beatboxd.com until it can move to app.frontleft.app (see site/README.md).
const WEB_HOSTS = ["app.frontleft.app", "app.beatboxd.com"];
const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const onLiveHost = !isWeb || (typeof window !== "undefined" && WEB_HOSTS.includes(window.location.hostname));
const client =
  key && !__DEV__ && onLiveHost
    ? new PostHog(key, {
        host: process.env.EXPO_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
        // App opened / backgrounded / installed / updated.
        captureAppLifecycleEvents: true,
        // Uncaught JS errors and unhandled promise rejections, plus native
        // iOS/Android crashes (symbolicated by the dSYMs / mappings uploaded
        // at build time via the posthog-react-native/expo plugin). Console capture
        // stays off: the root error boundary reports render errors, and React
        // also logs those to the console, which would count them twice.
        errorTracking: {
          autocapture: { uncaughtExceptions: true, unhandledRejections: true, nativeCrashes: true, console: [] },
        },
        before_send: (event) => (isWeb && isRouteChunkProbe(event) ? null : event),
      })
    : undefined;

/** On the web, Expo Router opens a route whose chunk hasn't loaded yet by
 * requiring it once to see if it's there, catching the miss, then loading the
 * chunk and requiring it again. Metro reports that first miss to the global
 * error handler as a fatal "Requiring unknown module" before Expo's catch runs,
 * so PostHog records a crash on every web visit that lands on a tab (the home
 * page redirects to the feed) even though the route then loads fine. A real
 * failure to load a chunk reports as "Loading module … failed" instead, so
 * dropping exactly this message loses nothing. */
export function isRouteChunkProbe(event: { event: string; properties?: Record<string, unknown> }): boolean {
  if (event.event !== "$exception") return false;
  const list = event.properties?.$exception_list;
  return (
    Array.isArray(list) &&
    list.length > 0 &&
    list.every((e) => typeof e?.value === "string" && /^Requiring unknown module "\d+"\.$/.test(e.value))
  );
}

const APP_VERSION = Constants.expoConfig?.version ?? "unknown";

/** What someone did, as `object_verb`. Add new ones here so the names stay
 * consistent across screens. */
export type AnalyticsEvent =
  | "signup_prompt_shown"
  | "signup_started"
  | "apple_auth_started"
  | "apple_auth_cancelled"
  | "signup_completed"
  | "signed_in"
  | "signed_out"
  | "account_deleted"
  | "auth_failed"
  | "password_reset_opened"
  | "password_reset_code_sent"
  | "password_reset_completed"
  | "sign_in_code_requested"
  | "onboarding_started"
  | "onboarding_completed"
  | "log_started"
  | "log_failed"
  | "draft_resumed"
  | "draft_discarded"
  | "night_logged"
  | "checked_in"
  | "track_posted"
  | "track_post_deleted"
  | "sound_requested"
  | "sound_removed"
  | "discover_night_opened"
  | "discover_friend_dj_opened"
  | "ai_picks_shown"
  | "ai_pick_opened"
  | "user_followed"
  | "user_unfollowed"
  | "review_liked"
  | "review_unliked"
  | "review_edited"
  | "review_deleted"
  | "friends_tagged"
  | "comment_posted"
  | "night_queued_offline"
  | "log_day_picked"
  | "dj_opened_from_spotify"
  | "comment_liked"
  | "comment_unliked"
  | "id_suggested"
  | "id_accepted"
  | "id_clip_recorded"
  | "story_shared"
  | "list_created"
  | "list_item_added"
  | "list_item_removed"
  | "favorite_venues_updated"
  | "rating_prompt_requested"
  | "report_sent"
  | "user_blocked"
  | "push_permission_answered"
  | "notification_opened"
  | "settings_changed"
  | "profile_updated"
  | "signup_prompt_dismissed"
  | "tab_viewed"
  | "browse_searched"
  | "area_picked"
  | "link_opened"
  | "check_in_failed"
  | "comment_deleted"
  | "list_deleted"
  | "user_unblocked"
  | "id_suggestion_removed"
  | "id_clip_removed";

export function track(event: AnalyticsEvent, properties?: Record<string, string | number | boolean>) {
  client?.capture(event, properties);
}

/** For a screen with tabs of its own (Browse's DJs/People/Venues/Events,
 * the feed's Following/Popular), which the screen views can't see: records
 * the tab showing, the one it opens on and every switch after. */
export function useTabViews(screen: string, tab: string | false | undefined) {
  useEffect(() => {
    if (tab) track("tab_viewed", { screen, tab });
  }, [screen, tab]);
}

/** Reports an error a React error boundary caught; the global handlers never
 * see those. Used by the root layout's `ErrorBoundary`. */
export function captureRenderError(error: Error) {
  client?.captureException(error);
}

/** Reports an error the app caught and handled, so it shows in PostHog's
 * error tracking with its message and stack like an uncaught one would.
 * Only for errors whose message carries nothing anyone typed. */
export function captureError(error: unknown, properties?: Record<string, string | number | boolean>) {
  client?.captureException(error, properties);
}

// Screen names are the route's pattern ("user/[username]"), not the path, so
// every profile counts as one screen; which one rides along as a property
// named after the route's param ({ username: "leshya" }, { slug: "dixon" }),
// to see which DJ, event, venue, night, list or profile pages get looked at.
function useScreenViews() {
  const segments = useSegments();
  const params = useGlobalSearchParams();
  const name = segments.filter((s) => !s.startsWith("(")).join("/") || "index";
  // Only the route's own params ("[slug]"), never its query string.
  const keys = segments.filter((s) => /^\[[^.].*\]$/.test(s)).map((s) => s.slice(1, -1));
  const ids = JSON.stringify(Object.fromEntries(keys.map((key) => [key, String(params[key] ?? "")])));
  useEffect(() => {
    void client?.screen(name, JSON.parse(ids) as Record<string, string>);
  }, [name, ids]);
}

// Ties events to the signed-in account (by its id, plus the username for
// reading dashboards), and starts a fresh anonymous id after sign-out so the
// next person on the device isn't counted as them.
function useIdentify() {
  const { me, isSignedIn, isLoaded } = useCurrentUser();
  const identified = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!client) return;
    if (me) {
      client.identify(me.id, { username: me.username, platform: Platform.OS, appVersion: APP_VERSION });
      identified.current = me.id;
    } else if (isLoaded && !isSignedIn && identified.current) {
      client.reset();
      identified.current = undefined;
    }
  }, [me, isSignedIn, isLoaded]);
}

/** Mount once inside AuthProvider; renders nothing. */
export function Analytics() {
  useScreenViews();
  useIdentify();
  return null;
}
