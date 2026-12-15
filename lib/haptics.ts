import * as Haptics from "expo-haptics";

import { isWeb } from "./platform";

// The app's taps you can feel. Each is fire-and-forget: a phone without a
// Taptic Engine, or one with system haptics off, just does nothing, and web
// has none. Keep them for moments that change something (a like, a follow,
// switching tabs, a night posted), not every press, or they stop meaning
// anything.

/** A light tap: something toggled (like, follow, a pull to refresh). */
export function tap() {
  if (isWeb) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** A selection tick: moving between tabs or options. */
export function select() {
  if (isWeb) return;
  void Haptics.selectionAsync().catch(() => {});
}

/** Something finished that took effort: a night posted, a check-in. */
export function success() {
  if (isWeb) return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** Something didn't go through. */
export function warn() {
  if (isWeb) return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}
