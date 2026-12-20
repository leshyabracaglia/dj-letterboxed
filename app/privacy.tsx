import { Link } from "expo-router";
import { View } from "react-native";

import { SectionTitle, Text } from "@/components/ui";
import { ContactEmailLink, InfoPage, type InfoSection } from "@/components/InfoPage";
import { ROUTES } from "@/lib/routes";

const EFFECTIVE_DATE = "December 20, 2026";

// The App Store privacy policy (linked from App Store Connect as
// https://frontleft.app/privacy). Keep it in step with what the app actually
// collects and the App Privacy answers given there.
const SECTIONS: InfoSection[] = [
  {
    title: "Who we are",
    body: [
      "Front Left (formerly Beatboxd) is an app for logging and reviewing DJ sets and nights out, operated by Leshya Bracaglia, an individual developer (“we”, “us”). This policy explains what we collect when you use the Front Left app or website, why, and the choices you have.",
    ],
  },
  {
    title: "What we collect",
    body: [
      "Account details: your email address, username, and (if you add them) your display name, bio and profile photo, plus when you agreed to our Terms of Service at sign-up, where you also confirm you’re 16 or older. Sign-in is handled by Clerk, which stores your email, password (hashed) or sign-in provider, and profile photo on our behalf. If you sign in with Apple, Apple shares the name you allow and an email address, which can be a private relay address Apple forwards to you; we use the name only to suggest a username.",
      "What you post: the nights you log (event, venue, date, DJs), your reviews, tags, comments and likes, the tracks you post on their own (with what you say about them, shown on your profile and to your followers), the friends you tag, who you follow, and the reviews you showcase as favorites.",
      "Drafts: when you start logging a night and don't post it yet, what you've filled in is saved to your account so you can finish it later, on any device. Only you can see a draft. It's deleted when you post it, delete it, or delete your account.",
      "Audio clips: if you record a clip of a track you couldn't name, we keep that recording (at most 15 seconds, which may pick up voices and sound around you) so others can listen and help identify it. We only use the microphone while you're recording. A clip is streamed in the app, never offered as a download, and deleted once its track is identified, or when you remove it or the night.",
      "Dictation: if you tap the microphone on a text box to speak instead of type, your device’s own speech recognition turns what you say into text (Apple’s on iPhone, Google’s on Android, your browser’s on the web, which may process the audio on their servers under their own privacy policies). We never receive the audio, only the text you then post. The microphone is on only until you tap stop or stop talking.",
      "Approximate location: when you open the log tab, the app uses your device’s location, at low accuracy, to find nights near you. On iPhone and Android your device turns it into a city name and only the city is sent to us; on the web, coordinates rounded to about 1km are sent and turned into a city. We use it for that search and don’t store it. You can decline location access and pick a city by hand instead.",
      "Your city: when you set up your profile you can type the city you’re based in, or tap to fill it in from your location. That works out the city on your device and only the city is kept, as part of your profile; you can change or clear it in Settings. Check-ins: when you tap Check in on the log tab, the app takes one precise reading of your device’s location and sends it to us to find the venue you’re at. We compare it with the venue’s location and then discard it. We keep only that you checked in at that venue, when, and roughly how far from it you were, so your log of that night can show as verified. Nothing is read in the background. Your friends (people you follow who follow you back) can see where you checked in and when: on your profile and in their feed until you log that night, and on that venue’s page. A friend who checks in at the same venue within a few hours is told you’re there too, and you’re told about them. Anyone else sees only how many people have checked in at a venue, never who.",
      "Device push token: if you allow notifications, we store your device’s push token so we can tell you about new followers, likes and comments, and when someone tags you at a night. If you haven’t opened Front Left in a couple of days, we may also send an occasional reminder that people you follow have logged nights (at most once a week), and on Sunday afternoon a reminder to log the weekend if you haven’t. To send that one at the right local time we store your device’s time zone with its push token. You can turn both reminders off in Settings.",
      "Activity and server logs: we record when you last used the app (to decide when that reminder is due, if you have it on). Our servers log each request, including its IP address, device type and time, and count requests per account and IP address to stop spam and abuse. We use these logs only to keep Front Left running and secure.",
      "Safety reports and blocks: if you report a review, comment, track or user, we keep the report, including a copy of the reported text, and who you block.",
      "Usage analytics: we use PostHog to understand how Front Left is used, such as how many people open it each day and which features they use. It records which screens you open (including which DJ, event, venue, night, list or profile page) and actions like logging a night, checking in, following, liking or commenting, linked to your account id and username, along with your device type, operating system, app version, language and time zone. It never receives what you write, your location or your email address. On frontleft.app, the same service counts visits and taps on the App Store button, with the sticker or link that brought you there and your browser and device type; it sets no cookies and isn\u2019t linked to an account.",
      "Crash and error reports: when the app crashes or hits an error, PostHog receives a report of what went wrong in the app’s code (the error, where in the code it happened, your device type, operating system and app version), linked to your account id, so we can fix it. It doesn’t include what you write or your location.",
      "Weekend picks: if you’ve logged a night, the first time you open Discover each weekend we send Anthropic (the company that makes Claude, an AI model) the nights you’ve logged (dates, events, clubs, the DJs you saw, what you wrote about them, your tags and highlighted tracks) and that weekend’s nights near you, so it can pick up to three for you and say why. We don’t send your name, username, email or location, or who your friends are (only that a friend saw a DJ). We keep the picks for that weekend. Anthropic doesn’t use what we send to train its models.",
      "How people describe a DJ: once at least two people have written about a DJ's sets, we send Anthropic what people wrote about those sets (with the dates, clubs, tags and the tracks highlighted from them), never who wrote it, so it can write a short summary for the DJ's page. We keep the summary and remake it now and then as more is written.",
      "Your sound: if you ask for one on your profile, we send Anthropic the nights you've logged (as for weekend picks) and the tracks you've posted, so it can write a short description of your taste. It shows on your profile to anyone who can see it; you can write it again once a day or remove it. Anthropic doesn’t use what we send for either to train its models.",
      "We don’t use advertising SDKs, and we don’t track you across other companies’ apps or websites.",
    ],
  },
  {
    title: "How we use it",
    body: [
      "To run Front Left: create your account, show your logs and reviews, build the feed and DJ, event and venue pages, find nights near you, send the notifications you’ve allowed, and keep the community safe by reviewing reports and enforcing blocks.",
      "We don’t sell your data, share it for advertising, or use it to profile you.",
    ],
  },
  {
    title: "What’s public",
    body: [
      "Front Left is a social app. Your username, display name, bio, the city you say you’re based in, when you joined, your profile photo, followers and following, and everything you post (logs, reviews, comments, tags and favorites) can be seen by anyone, including people who aren’t signed in. Friends you tag on a night are shown on it; people you’ve blocked, or who’ve blocked you, can’t tag you. Your email address is never shown.",
    ],
  },
  {
    title: "Services we use",
    body: [
      "We share data only with the service providers that run Front Left for us, and only what each needs:",
      "Clerk (sign-in and accounts). Amazon Web Services (our servers and database, in the United States). Vercel (hosting the website). Expo (delivering push notifications). Anthropic (choosing your weekend picks on Discover). Resend (emailing safety reports to us; a report email contains the reported content and the usernames involved). Google Maps Platform (venue search, and turning web coordinates into a city). PostHog (usage analytics and crash reports, in the United States). Spotify and Resident Advisor (we search their catalogs for DJs and nights from our servers; we don’t send them anything about you).",
      "We may also disclose information if the law requires it, or to protect the safety of our users or others.",
    ],
  },
  {
    title: "Keeping and deleting your data",
    body: [
      "We keep your data while your account exists. You can delete your account at any time in Settings. That deletes your profile and everything you’ve posted (logs, reviews, comments, likes, follows, tags and favorites). DJs, events and venues you added to the shared database stay, without your name on them. Copies in backups are removed as the backups expire.",
      "Safety reports are kept as long as we need them to deal with abuse, including after the reported account is deleted: a report keeps the reported username and a copy of the reported text.",
    ],
  },
  {
    title: "Your rights",
    body: [
      "You can see and edit your profile in the app at any time, and delete your account in Settings. Depending on where you live (for example, under the GDPR in the EU and UK or the CCPA in California), you may also have the right to request a copy of your data, to correct it, to object to or restrict how we use it, and to complain to your local data protection authority. To make a request, email us at the address below.",
    ],
  },
  {
    title: "Age",
    body: [
      "You must be 16 or older to use Front Left, and we ask you to confirm it when you sign up. We don’t knowingly collect data from anyone under 16; if you believe someone under 16 has made an account, contact us and we’ll delete it.",
    ],
  },
  {
    title: "Changes",
    body: [
      "If we change this policy, we’ll update it here and change the date at the top. For significant changes, we’ll let you know in the app.",
    ],
  },
];

export default function PrivacyScreen() {
  return (
    <InfoPage title="Privacy policy" subtitle={`Effective ${EFFECTIVE_DATE}`} sections={SECTIONS}>
      <SectionTitle>Contact</SectionTitle>
      <Text className="mt-2 text-base leading-6 text-paper/80">
        Questions or requests about your data: <ContactEmailLink />
      </Text>
      <View className="mt-4">
        <Link href={ROUTES.TERMS}>
          <Text className="text-sm text-primary-dark underline">Terms of service</Text>
        </Link>
      </View>
    </InfoPage>
  );
}
