import type { Metadata, Viewport } from "next";
import { Anton, JetBrains_Mono, Jersey_10, Roboto } from "next/font/google";
import type { ReactNode } from "react";

import { SiteAnalytics } from "@/components/SiteAnalytics";
import { APP_STORE_URL, APP_URL, SITE_URL } from "@/lib/links";
import "./globals.css";

// The app's faces: Anton for the big titles, Jersey 10 (pixel type) for
// headings, JetBrains Mono for small printed labels, Roboto for reading.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-headline", display: "swap" });
const jersey = Jersey_10({ weight: "400", subsets: ["latin"], variable: "--font-display", display: "swap" });
const mono = JetBrains_Mono({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-mono", display: "swap" });
const roboto = Roboto({ weight: ["400", "500", "700"], subsets: ["latin"], variable: "--font-body", display: "swap" });

const TITLE = "Front Left: log DJ sets, collect clubs, get AI weekend picks";
const DESCRIPTION =
  "Log the nights you go out and write about the DJ sets you saw. Collect a passport stamp for every club, name track IDs, and let AI read your nights and pick where to go this weekend. Free on iPhone, no ads.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · Front Left" },
  description: DESCRIPTION,
  applicationName: "Front Left",
  category: "music",
  keywords: [
    "Letterboxd for DJ sets",
    "DJ set reviews",
    "nightlife diary",
    "clubbing app",
    "rave passport",
    "AI event recommendations",
    "AI nightlife picks",
    "what to do this weekend",
    "techno events near me",
    "house music events",
    "track ID",
    "find a song from a DJ set",
    "electronic music",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Front Left",
    locale: "en_US",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Front Left: log DJ sets and get AI weekend picks" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og.png"] },
  itunes: { appId: "6812424146" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
};

export const viewport: Viewport = {
  themeColor: "#0E0D0F",
  colorScheme: "dark",
};

// What search engines read the site as: the organization, the site, and
// the app (free on iPhone, also on the web), with what it does.
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#org`,
      name: "Front Left",
      url: SITE_URL,
      logo: `${SITE_URL}/logo-mark.png`,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#site`,
      name: "Front Left",
      url: SITE_URL,
      publisher: { "@id": `${SITE_URL}/#org` },
    },
    {
      "@type": ["MobileApplication", "WebApplication"],
      name: "Front Left",
      description: DESCRIPTION,
      url: SITE_URL,
      sameAs: [APP_STORE_URL, APP_URL],
      operatingSystem: "iOS, Web",
      applicationCategory: "LifestyleApplication",
      downloadUrl: APP_STORE_URL,
      publisher: { "@id": `${SITE_URL}/#org` },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: [
        "Log nights out: the party, the club, the date and the DJs you saw",
        "Write about the whole night or each DJ set",
        "Save the tracks that stood out from a set",
        "A passport stamp for every club you go to",
        "Check in at a club to verify the night",
        "AI weekend picks from the nights you've logged",
        "Upcoming nights near you ranked by the DJs you've seen",
        "Track IDs: post an unknown track and others name it",
        "A page for every DJ, club and party, built from what people log",
        "Follow friends and tag who you went with",
        "Free, no ads, no star ratings",
      ],
    },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${jersey.variable} ${mono.variable} ${roboto.variable}`}>
      <body>
        {children}
        <SiteAnalytics />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }} />
      </body>
    </html>
  );
}
