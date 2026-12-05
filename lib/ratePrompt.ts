import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";

import { track } from "./analytics";
import { isIos } from "./platform";

// Asking for an App Store rating with Apple's own pop-up (App Review
// Guideline 5.6.1 rules out custom ones), on iPhone only: once someone has
// logged FIRST_ASK nights on this device, a sign it's useful to them, then
// every ASK_EVERY nights after. iOS decides whether it actually appears (at
// most three times a year, never again once they've rated, never in
// TestFlight), so asking more often than that does nothing.
const FIRST_ASK = 2;
const ASK_EVERY = 5;

const STORAGE_KEY = "rate-prompt";
// Once the logged night's page has come up.
const ASK_DELAY_MS = 1200;

/** Counts a night logged on this device, and asks for a rating when it's
 * time. Never throws: storage or the pop-up failing just means no ask. */
export async function noteNightLogged() {
  if (!isIos) return;
  try {
    const logged = Number((await AsyncStorage.getItem(STORAGE_KEY)) ?? 0) + 1;
    await AsyncStorage.setItem(STORAGE_KEY, String(logged));
    if (logged < FIRST_ASK || (logged - FIRST_ASK) % ASK_EVERY) return;
    if (!(await StoreReview.hasAction())) return;
    // Asked for, not necessarily shown: iOS doesn't say.
    track("rating_prompt_requested", { nights: logged });
    setTimeout(() => StoreReview.requestReview().catch(() => {}), ASK_DELAY_MS);
  } catch {
    // No ask this time.
  }
}
