# frontleft.app — the marketing site

A single static, SEO-first landing page (Next.js App Router), separate from
the Expo app. It lives at **frontleft.app**; the app's web version lives at
**app.frontleft.app**. The app was called Beatboxd until December 2026:
beatboxd.com and app.beatboxd.com redirect to the new domains, path and
query kept, since printed sticker QR codes and old shared links point there.

```
npm --prefix site install
npm --prefix site run dev        # http://localhost:3100
npm --prefix site run build
npm --prefix site run typecheck
```

It's its own npm project (own `node_modules`, its own React): the root
`tsconfig.json`, ESLint config and Metro all skip `site/`.

## What's in it

- `app/page.tsx` — the page, in the app's ticket-stub look: a hero with a
  fanned hand of stubs, a three-step strip, then the three main features
  (01 log a night, 02 passport and profile, 03 AI weekend picks and the
  For you bento), "And also" (free/no ads/no ratings, DJ/club/party pages,
  track IDs, friends), a visible FAQ, and the call to action. Everything in
  the mock-ups is made up (the clubs are real places).
- `components/Stub.tsx` — a night's stub as the app prints it;
  `components/Stamp.tsx` — the black stamp seal.
- `lib/faq.ts` — the FAQ, rendered on the page and sent as `FAQPage`
  structured data from the same list (Google only uses FAQ markup whose
  answers are visible).
- `app/layout.tsx` — fonts (Anton, Jersey 10, JetBrains Mono and Roboto via
  `next/font`), title, description, keywords, canonical URL, Open Graph/
  Twitter cards (`public/og.png`), the App Store smart banner
  (`itunes.appId`) and structured data (`Organization`, `WebSite`, and the
  app as `MobileApplication`/`WebApplication` with a `featureList`).
- `public/llms.txt` — a plain-text summary for AI search tools and
  assistants; keep it in step with the page.
- `app/sitemap.ts`, `app/robots.ts`, `app/icon.png`, `app/apple-icon.png`.
- `next.config.ts` — redirects every path the app serves (`/feed`, `/dj/…`,
  `/review/…`, `/privacy`, `/support`, …) to app.frontleft.app, since
  the site's domain used to be the app and those links are out there (App Store
  Connect's privacy and support URLs, links on shared story images).
- `public/` — the concrete wall, the night photos, the logo and `og.png`
  (copied from the app's `assets/`; re-copy them if those change).

## Deploying (one time)

1. In Vercel, create a new project from this repo with **Root Directory
   `site`** (framework: Next.js).
2. Move the domains: point **app.frontleft.app** at the existing Expo web
   project and **frontleft.app** (and www) at this project. Keep
   **beatboxd.com** and **app.beatboxd.com** as redirect domains to them.
3. In Clerk's production instance, add `https://app.frontleft.app` to the
   allowed origins / redirect URLs if it isn't covered already.
4. Optionally set `EXPO_PUBLIC_WEB_URL=https://app.frontleft.app` for app
   builds and `WEB_URL=https://app.frontleft.app` on the API, so share-image
   and report-email links skip the redirect. Leaving them on frontleft.app
   works too.
5. App Store Connect's privacy and support URLs can be frontleft.app
   (they redirect), or app.frontleft.app.

## Sticker QR codes, link sources and analytics

Each sticker's QR code points at `https://beatboxd.com/?s=<id>` (the
first print run; it redirects) or `https://frontleft.app/?s=<id>`, the id
being 1–32 lowercase letters, digits and dashes (`goodroom-1`,
`nowadays-bath-2`). Keep a list of which id went where.

Any other link can say where it was posted with `?ref=<id>` (or a standard
`?utm_source=<id>`), same format: `frontleft.app/?ref=instagram`,
`?ref=reddit-techno`, `?ref=producthunt`.

`components/SiteAnalytics.tsx` sends, to the app's PostHog project and with a
`sticker` property (`none` without one) and a `source` property
(`sticker-<id>` for a sticker, else the `ref`/`utm_source`, else `none`) on
each:

- `$pageview`: a visit (a scan, for a sticker);
- `app_store_clicked`: a tap on any App Store link.
- `web_app_clicked`: a tap on an "Open web app" button (links marked
  `data-cta="web"`), for people who use app.frontleft.app instead.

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
