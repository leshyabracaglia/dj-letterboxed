import { Redirect, router, useSegments } from "expo-router";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { hasPendingLog } from "@/components/log/pendingLog";
import { SignInPromptModal } from "@/components/SignInPromptModal";
import { GlowBar, Icon, Text, useIsDesktopWeb, WallView } from "@/components/ui";
import { WebNav } from "@/components/WebNav";
import { useCurrentUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { emitTabReselect } from "@/lib/tabReselect";
import { needsOnboarding } from "@/lib/user";

const TAB_LABELS: Record<string, string> = {
  feed: "Feed",
  browse: "Browse",
  review: "Log a night",
  profile: "Profile",
};

// The feed is the tab the app opens on.
export const unstable_settings = { anchor: "feed" };

// The phone tab bar from the zine mockups: pixel-type labels with a short
// glowing bar over the active one, and logging a night as a raised white +
// key.
function ZineTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View
      className="flex-row items-center border-t border-white/5 bg-black/95 px-3 pt-3"
      style={{ paddingBottom: Math.max(insets.bottom, 12) }}
    >
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const isLog = route.name === "review";
        const onPress = () => {
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (event.defaultPrevented) return;
          if (isFocused) emitTabReselect(route.name);
          else navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={descriptors[route.key].options.title ?? TAB_LABELS[route.name]}
            className="flex-1 items-center active:opacity-80"
          >
            {isLog ? (
              <View
                className="rounded-xl bg-paper px-5 py-2.5"
                style={{ boxShadow: "0 0 14px 1px rgba(246,246,249,0.3)" }}
              >
                <Icon name="add" size={28} className="text-ink" />
              </View>
            ) : (
              <>
                <GlowBar isActive={isFocused} />
                <Text
                  variant="display"
                  className={`mt-2 text-lg leading-5 ${isFocused ? "text-paper" : "text-paper/55"}`}
                >
                  {TAB_LABELS[route.name]}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const { me, isSignedIn, isLoaded } = useCurrentUser();
  const segments = useSegments();
  const isDesktopWeb = useIsDesktopWeb();
  // Browse (DJ search), Feed (falls back to Popular without a following
  // graph) and the log tab (filled in signed out, an account asked for on
  // posting) work without an account; Profile redirects to sign-in.
  // This layout stays mounted under screens pushed over the tabs (a review,
  // a DJ page), so only gate while a tab is the current route — otherwise
  // opening /review/[id] signed out would swap the tabs for sign-in
  // underneath it, and back would land there instead of the feed.
  const onTab = segments[0] === "(tabs)";
  const activeTab = segments[segments.length - 1];
  const isPublicTab = !onTab || activeTab === "browse" || activeTab === "feed" || activeTab === "review";
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);

  const gatedTabListeners = isSignedIn
    ? undefined
    : {
        tabPress: (e: { preventDefault: () => void }) => {
          e.preventDefault();
          setShowSignInPrompt(true);
        },
      };

  // Just signed up (and picked a username) with a night filled in before:
  // back to the log tab, which posts it.
  const readyToPost = !!me && !needsOnboarding(me.username);
  useEffect(() => {
    if (!readyToPost) return;
    void hasPendingLog().then((pending) => pending && router.navigate(ROUTES.REVIEW));
  }, [readyToPost]);

  // Still finding out who's signed in (behind the splash screen on the
  // phone apps): the bare wall, so nothing flashes black.
  if (!isLoaded) {
    return <WallView />;
  }

  if (!isSignedIn && !isPublicTab) {
    return <Redirect href={ROUTES.SIGN_IN} />;
  }

  if (isSignedIn && needsOnboarding(me?.username)) {
    return <Redirect href={ROUTES.ONBOARDING} />;
  }

  return (
    <>
      <Tabs
        tabBar={isDesktopWeb ? () => <WebNav /> : (props) => <ZineTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          tabBarPosition: isDesktopWeb ? "top" : "bottom",
        }}
      >
        <Tabs.Screen
          name="feed"
          options={{
            title: "Feed",
          }}
        />
        <Tabs.Screen
          name="browse"
          options={{
            title: "Browse",
          }}
        />
        <Tabs.Screen
          name="review"
          options={{
            title: "Review a Set",
          }}
        />
        <Tabs.Screen
          name="profile"
          listeners={gatedTabListeners}
          options={{
            title: "Profile",
          }}
        />
      </Tabs>
      <SignInPromptModal visible={showSignInPrompt} trigger="profile_tab" onClose={() => setShowSignInPrompt(false)} />
    </>
  );
}
