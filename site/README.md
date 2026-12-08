# beatboxd.com — the marketing site

A single static, SEO-first landing page (Next.js App Router), separate from
the Expo app. It lives at **beatboxd.com**; the app's web version lives at
**app.beatboxd.com**.

```
npm --prefix site install
npm --prefix site run dev        # http://localhost:3100
npm --prefix site run build
npm --prefix site run typecheck
```

It's its own npm project (own `node_modules`, its own React): the root
`tsconfig.json`, ESLint config and Metro all skip `site/`.

## What's in it

- `app/page.tsx` — the page: hero with a write-up card, "what happened at
  4am", the record (write-ups), track IDs, profile, passport stamps, the
  three points (DJ pages, no editors, free), call to action.
- `app/layout.tsx` — fonts (Jersey 10 + Roboto via `next/font`), title,
  description, canonical URL, Open Graph/Twitter cards (`public/og.png`), the
  App Store smart banner (`itunes.appId`) and `MobileApplication` structured
  data. The page adds `FAQPage` structured data for "Is BeatBox'd free?".
- `app/sitemap.ts`, `app/robots.ts`, `app/icon.png`, `app/apple-icon.png`.
- `next.config.ts` — redirects every path the app serves (`/feed`, `/dj/…`,
  `/review/…`, `/privacy`, `/support`, …) to app.beatboxd.com, since
  beatboxd.com used to be the app and those links are out there (App Store
  Connect's privacy and support URLs, links on shared story images).
- `public/` — the concrete wall, the night photos, the logo and `og.png`
  (copied from the app's `assets/`; re-copy them if those change).

## Deploying (one time)

1. In Vercel, create a new project from this repo with **Root Directory
   `site`** (framework: Next.js).
2. Move the domains: point **app.beatboxd.com** at the existing Expo web
   project, then move **beatboxd.com** (and www) to this project.
3. In Clerk's production instance, add `https://app.beatboxd.com` to the
   allowed origins / redirect URLs if it isn't covered already.
4. Optionally set `EXPO_PUBLIC_WEB_URL=https://app.beatboxd.com` for app
   builds and `WEB_URL=https://app.beatboxd.com` on the API, so share-image
   and report-email links skip the redirect. Leaving them on beatboxd.com
   works too.
5. App Store Connect's privacy and support URLs can stay on beatboxd.com
   (they redirect), or be changed to app.beatboxd.com.

## Sticker QR codes, link sources and analytics

Each sticker's QR code points at `https://beatboxd.com/?s=<id>`, the id
being 1–32 lowercase letters, digits and dashes (`goodroom-1`,
`nowadays-bath-2`). Keep a list of which id went where.

Any other link can say where it was posted with `?ref=<id>` (or a standard
`?utm_source=<id>`), same format: `beatboxd.com/?ref=instagram`,
`?ref=reddit-techno`, `?ref=producthunt`.

`components/SiteAnalytics.tsx` sends, to the app's PostHog project and with a
`sticker` property (`none` without one) and a `source` property
(`sticker-<id>` for a sticker, else the `ref`/`utm_source`, else `none`) on
each:

- `$pageview`: a visit (a scan, for a sticker);
- `app_store_clicked`: a tap on any App Store link.

In PostHog, a funnel `$pageview` → `app_store_clicked` broken down by
`source` ranks every link and sticker (`sticker` for the stickers alone). It's cookieless (memory persistence), so the
same person scanning twice counts twice.

Downloads: with `NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN` set, App Store links
on a visit with a source carry it as the campaign (`ct=sticker-<id>`,
`ct=instagram`), and App Store Connect (App Analytics, Sources, Campaigns)
counts impressions, downloads and sessions per source. Apple only reports a campaign once it has a handful of downloads.

Vercel environment variables (Production), then redeploy:

- `NEXT_PUBLIC_POSTHOG_KEY`: the app's PostHog project key (the same as
  `EXPO_PUBLIC_POSTHOG_KEY`);
- `NEXT_PUBLIC_POSTHOG_HOST`: optional, defaults to `https://us.i.posthog.com`;
- `NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN`: the `pt` from App Store Connect
  (App Analytics, Acquisition, Campaigns, Generate campaign link).
