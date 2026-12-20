"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

import { APP_STORE_URL } from "@/lib/links";

// Visits, App Store taps and web app taps, in the app's PostHog project, so the stickers
// and other links (?ref= / utm_source) can be compared by where people came
// from. Off
// wherever NEXT_PUBLIC_POSTHOG_KEY isn't set. Cookieless: nothing is kept on
// the visitor's device, so every visit counts on its own.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

// From App Store Connect (App Analytics > Acquisition > Campaigns > Generate
// campaign link: the `pt` in it). With it, App Store links carry the sticker
// as a campaign and App Store Connect counts downloads per sticker.
const PROVIDER_TOKEN = process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN;

// A sticker's id, from its QR code (frontleft.app/?s=goodroom-1), or any other
// link's source (?ref=instagram, ?utm_source=producthunt).
const ID_RE = /^[a-z0-9-]{1,32}$/;

function param(search: URLSearchParams, name: string): string | undefined {
  const raw = search.get(name)?.trim().toLowerCase();
  return raw && ID_RE.test(raw) ? raw : undefined;
}

// Where this visit came from: "sticker-goodroom-1", "instagram", or none.
function sourceFrom(query: string): { sticker?: string; source?: string } {
  const search = new URLSearchParams(query);
  const sticker = param(search, "s");
  const source = sticker ? `sticker-${sticker}` : (param(search, "ref") ?? param(search, "utm_source"));
  return { sticker, source };
}

// The App Store link with the source as its campaign (`ct`, at most 40
// characters, so the id's 32 plus "sticker-").
function campaignUrl(source: string) {
  const params = new URLSearchParams({ pt: PROVIDER_TOKEN ?? "", ct: source, mt: "8" });
  return `${APP_STORE_URL}?${params}`;
}

let started = false;

export function SiteAnalytics() {
  useEffect(() => {
    const { sticker, source } = sourceFrom(window.location.search);

    if (source && PROVIDER_TOKEN) {
      document.querySelectorAll<HTMLAnchorElement>(`a[href^="${APP_STORE_URL}"]`).forEach((a) => {
        a.href = campaignUrl(source);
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
      // Every event from this visit says where (if anywhere) it came from.
      posthog.register({ sticker: sticker ?? "none", source: source ?? "none" });
      posthog.capture("$pageview");
    }

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a");
      if (link?.href.startsWith(APP_STORE_URL)) {
        // The page is about to leave for the App Store: send it as a beacon.
        posthog.capture("app_store_clicked", undefined, { transport: "sendBeacon" });
      } else if (link?.dataset.cta === "web") {
        posthog.capture("web_app_clicked", undefined, { transport: "sendBeacon" });
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
