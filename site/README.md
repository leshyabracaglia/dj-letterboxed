# frontleft.app — the marketing site

A single static, SEO-first landing page (Next.js App Router), separate from
the Expo app. It lives at **beatboxd.com** until frontleft.app (bought, not yet pointed
anywhere) is set up; the app's web version stays at **app.beatboxd.com**. The app was called Beatboxd until December
2026. Moving the web app to app.frontleft.app would mean changing the Clerk
production instance's domain (or paying for a satellite domain), which
changes the publishable key and token issuer that shipped iOS builds and the
API rely on, so it waits. When frontleft.app goes live, beatboxd.com should
redirect to it with path and query kept, since printed sticker QR codes and
old shared links point there.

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
  `/review/…`, `/privacy`, `/support`, …) to the web app, since
  the site's domain used to be the app and those links are out there (App Store
  Connect's privacy and support URLs, links on shared story images).
- `public/` — the concrete wall, the night photos, the logo and `og.png`
  (copied from the app's `assets/`; re-copy them if those change).

## Moving to frontleft.app (not done yet)

1. In Vercel, the project with **Root Directory `site`** (framework:
   Next.js) already serves beatboxd.com. Add **frontleft.app** and
   **www.frontleft.app** to it, and set the DNS records Vercel shows at
   GoDaddy (frontleft.app's registrar).
2. Once frontleft.app works, set frontleft.app as the primary domain and
   beatboxd.com (and www) to redirect to it (Vercel: Domains → Edit →
   Redirect to). Leave **app.beatboxd.com** on the Expo web project.
3. Switch `SITE_URL` (`lib/links.ts`), `EXPO_PUBLIC_WEB_URL`'s default
   (`lib/shareStory.ts`) and the API's `WEB_URL` default
   (`server/internal/config/config.go`) from beatboxd.com to frontleft.app.
   Nothing changes in Clerk or the API's domain.
4. App Store Connect's privacy and support URLs can be frontleft.app/privacy
   and /support (they redirect), or stay as they are.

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
