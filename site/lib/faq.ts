// The FAQ, shown on the page and sent to search engines as FAQPage
// structured data from the same list, so the two never disagree (Google
// only uses FAQ markup whose answers are visible on the page).
export const FAQ: { q: string; a: string }[] = [
  {
    q: "What is Front Left?",
    a: "An app for logging the nights you go out: the party, the club, the date and the DJs you saw. You write about the night or each set, save the tracks that stood out, collect a passport stamp for every club, and get AI picks for where to go next. Think Letterboxd, for DJ sets.",
  },
  {
    q: "How do the AI weekend picks work?",
    a: "Once a weekend, AI reads the nights you've logged (who you saw, what you wrote about each set, your tags and the tracks you saved) next to this weekend's nights near you, and picks up to three, each with a line on why. The more nights you log, the better it gets to know what you like.",
  },
  {
    q: "What does the AI see about me?",
    a: "Only the nights you've logged and the lineups near you. We never send your name, username, email or location, and the AI company doesn't train its models on what we send.",
  },
  {
    q: "How do I find out what a track in a DJ set was?",
    a: "Post it as an ID on the night you logged, with a note about when it played and an optional 15-second clip. Other people suggest what it is; accept one and it's named on the night, and on the DJ's page.",
  },
  {
    q: "What is the passport?",
    a: "Every club you log a night at, or check in at, gets a stamp in your passport on your profile. Check in on the night and your night is marked verified.",
  },
  {
    q: "Who can see my check-ins?",
    a: "Only your friends, meaning people you follow who follow you back. If a friend checks in at the same club the same night, you both get a heads-up.",
  },
  {
    q: "Can I rate DJs?",
    a: "No, on purpose. There are no star ratings and no rankings of DJs. You write about what you heard instead.",
  },
  {
    q: "Is this Beatboxd?",
    a: "Yes. Beatboxd is now Front Left: same app, same nights, same account. Nothing to do but update.",
  },
  {
    q: "Is Front Left free?",
    a: "Yes, completely, and there are no ads. Logging nights, collecting stamps, AI picks, track IDs, lists and following friends all cost nothing.",
  },
  {
    q: "Is it on Android?",
    a: "It's on iPhone, and on the web at app.frontleft.app for any phone or computer.",
  },
];
