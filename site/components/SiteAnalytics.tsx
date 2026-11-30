"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

import { APP_STORE_URL } from "@/lib/links";

// Visits and App Store taps, in the app's PostHog project, so the stickers
// (and any other link) can be compared by where people came from. Off
// wherever NEXT_PUBLIC_POSTHOG_KEY isn't set. Cookieless: nothing is kept on
// the visitor's device, so every visit counts on its own.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

// From App Store Connect (App Analytics > Acquisition > Campaigns > Generate
// campaign link: the `pt` in it). With it, App Store links carry the sticker
// as a campaign and App Store Connect counts downloads per sticker.
const PROVIDER_TOKEN = process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN;

// A sticker's id, from its QR code: beatboxd.com/?s=goodroom-1.
const STICKER_RE = /^[a-z0-9-]{1,32}$/;

function stickerFrom(search: string): string | undefined {
  const raw = new URLSearchParams(search).get("s")?.trim().toLowerCase();
  return raw && STICKER_RE.test(raw) ? raw : undefined;
}

// The App Store link with the sticker as its campaign (`ct`, at most 40
// characters, so the id's 32 plus "sticker-").
function campaignUrl(sticker: string) {
  const params = new URLSearchParams({ pt: PROVIDER_TOKEN ?? "", ct: `sticker-${sticker}`, mt: "8" });
  return `${APP_STORE_URL}?${params}`;
}

let started = false;

export function SiteAnalytics() {
  useEffect(() => {
    const sticker = stickerFrom(window.location.search);

    if (sticker && PROVIDER_TOKEN) {
      document.querySelectorAll<HTMLAnchorElement>(`a[href^="${APP_STORE_URL}"]`).forEach((a) => {
        a.href = campaignUrl(sticker);
      });
    }

    if (!KEY) return;
    if (!started) {
      started = true;
      posthog.init(KEY, {
        api_host: HOST,
        persistence: "memory",
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
      });
      // Every event from this visit says which sticker (if any) it came from.
      posthog.register({ sticker: sticker ?? "none" });
      posthog.capture("$pageview");
    }

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a");
      if (link?.href.startsWith(APP_STORE_URL)) {
        // The page is about to leave for the App Store: send it as a beacon.
        posthog.capture("app_store_clicked", undefined, { transport: "sendBeacon" });
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
