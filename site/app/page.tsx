import Image from "next/image";

import { Stamp } from "@/components/Stamp";
import { Stub } from "@/components/Stub";
import { FAQ } from "@/lib/faq";
import { APP_STORE_URL, APP_URL, PRIVACY_URL, SUPPORT_URL, TERMS_URL } from "@/lib/links";

// Everything on this page is illustrative: the DJs, parties and people are
// made up (the clubs are real places, as a passport would show them).

const FAQ_DATA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};

// The three things, in the order the page tells them.
const STEPS = [
  { n: "01", title: "Log the night", body: "The party, the club, who played, and what it felt like.", href: "#log" },
  {
    n: "02",
    title: "Fill your passport",
    body: "A stamp for every club. Your profile keeps the score.",
    href: "#passport",
  },
  { n: "03", title: "Let AI pick the next one", body: "It reads your nights and picks your weekend.", href: "#ai" },
];

const PASSPORT = [
  { club: "Good Room", detail: "08 Nov 26", ink: "ring" },
  { club: "Nowadays", detail: "02 Nov · Day", ink: "box" },
  { club: "Basement", detail: "31 Oct 26", ink: "seal" },
  { club: "Public Records", detail: "13 Nov 26", ink: "dashed" },
  { club: "Halle 4", detail: "Berlin · 19 Jul", ink: "violet" },
  { club: "The Ruins", detail: "Queens · 08 Nov", ink: "ring" },
];

const AI_PICKS = [
  {
    when: "Fri 19 Dec · Night",
    title: "Night Swim",
    venue: "Basement · Lune, Teo Vale",
    reason: "You keep writing about long, patient closing sets. Lune plays from 4 till close.",
  },
  {
    when: "Sat 20 Dec · Day",
    title: "Sundial",
    venue: "Nowadays · Sela Marr",
    reason:
      "Your favorite nights this year were day parties at Nowadays, and you wrote that Sela Marr's set was the best of the summer.",
  },
  {
    when: "Sun 21 Dec · Night",
    title: "Low End Club",
    venue: "Good Room · Kofi Arden",
    reason: "You saved three tracks from Kofi Arden's sets this year, and you've never seen him at Good Room.",
  },
];

const BENTO = [
  { title: "Mira", when: "Sat 03 Jan", reason: "You've seen Mira 3 times", tone: "violet", size: "big" },
  { title: "Ana Kosmos", when: "Fri 26 Dec", reason: "@jo and 2 friends saw Ana Kosmos", tone: "paper", size: "small" },
  { title: "Deep Rooms", when: "Sat 27 Dec", reason: "People who see Lune see Rosa Lind", tone: "dark", size: "small" },
];

const MORE = [
  {
    kicker: "No catch",
    title: "Free. No ads. No ratings.",
    body: "Nothing to buy, nothing sponsored, and no star ratings on DJs. You write about what you heard instead.",
  },
  {
    kicker: "Browse",
    title: "Every DJ, club and party gets a page",
    body: "Browse parties as a wall of flyers and clubs as ticket stubs. Every page is built from what people log: the tracks people loved, where a DJ plays most, the best things said about their sets. No editors.",
  },
  {
    kicker: "Tracks · IDs",
    title: "Name that ID",
    body: "Can't name a track from the set? Post it as an ID with a 15-second clip. Someone names it, you accept, and it gets the ID'D stamp.",
  },
  {
    kicker: "Friends",
    title: "Go out with friends",
    body: "Tag who you went with, follow people whose write-ups you like, and find friends of friends. Check in at the same club as a friend and you both get a heads-up.",
  },
];

function PinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 22s7-6.6 7-12.2A7 7 0 0 0 5 9.8C5 15.4 12 22 12 22Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="12" cy="9.8" r="2.4" fill="currentColor" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="currentColor" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="2" width="12" height="20" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10.5 18h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function BrowserIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M3 9h18" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <header className="site-header wrap">
        <a className="brand" href="/" aria-label="BeatBox'd home">
          <Image src="/logo-mark.png" alt="" width={40} height={40} priority />
          <span className="headline">BeatBox&apos;d</span>
        </a>
        <nav aria-label="Sections" className="nav mono">
          <a href="#log">Log</a>
          <a href="#passport">Passport</a>
          <a href="#ai">AI picks</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="header-actions">
          <a className="button button-ghost header-web" href={APP_URL} data-cta="web">
            Open web app
          </a>
          <a className="button button-white" href={APP_STORE_URL} rel="noopener">
            Get the app
          </a>
        </div>
      </header>

      <main>
        <section className="hero wrap" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="kicker mono">Log your nights out · AI weekend picks · Free on iPhone</p>
            <h1 id="hero-title" className="headline">
              You had to be there.
            </h1>
            <p className="lede">
              Log the nights you go out and write about the DJ sets you saw. Collect a stamp for every club. Then let AI
              read your nights and pick where you go next.
            </p>
            <div className="hero-actions">
              <a className="button button-violet" href={APP_STORE_URL} rel="noopener">
                <PhoneIcon />
                Download on the App Store
              </a>
              <a className="button button-ghost" href={APP_URL} data-cta="web">
                <BrowserIcon />
                Use it on the web
              </a>
            </div>
          </div>
          <div className="hero-stack" aria-hidden="true">
            <Stub
              stock="dark"
              number="No. 0398"
              when="Fri 31 Oct · Night"
              venue="Basement, Queens"
              title="Halloween All Night"
              quote="Couldn't tell where one track ended and the next started."
              by="dee.mono"
              className="hero-back-2"
            />
            <Stub
              stock="violet"
              number="No. 0402"
              when="Sun 02 Nov · Day"
              venue="Nowadays, Ridgewood"
              title="Sundial"
              quote="Stayed in one groove for two hours and it kept getting better."
              by="sunrise_sam"
              className="hero-back-1"
            />
            <Stub
              stock="light"
              number="No. 0417"
              verified
              when="Sat 08 Nov · Night"
              venue="The Ruins, Queens"
              title="Mira"
              quote="Hours of slow, hypnotic grooves. She never rushed a single build."
              by="maya.k"
              meta="3 tracks"
              stamp={["NOV", "8"]}
              className="hero-front"
            >
              <div className="stub-photo">
                <Image src="/photos/night-2.jpg" alt="" width={360} height={360} />
              </div>
            </Stub>
          </div>
        </section>

        <section className="band-paper" aria-label="How it works">
          <ol className="wrap steps">
            {STEPS.map((s) => (
              <li key={s.n}>
                <a href={s.href}>
                  <span className="mono step-n">{s.n}</span>
                  <span className="step-title headline">{s.title}</span>
                  <span className="step-body">{s.body}</span>
                </a>
              </li>
            ))}
          </ol>
        </section>

        {/* ---- 1. Log a night ---------------------------------------------- */}
        <section id="log" className="wrap section split" aria-labelledby="log-title">
          <div className="split-copy">
            <p className="kicker mono">01 · Log a night</p>
            <h2 id="log-title">What happened at 4am?</h2>
            <p className="lede">
              Every night out becomes a stub: the party, the club, the date, whether you went by day or by night, and
              the DJs you saw. Then write about it, in a line or a page.
            </p>
            <ul className="ticks">
              <li>
                <b>The whole night, or each set.</b> A note on the night, and one on every DJ you want to remember.
              </li>
              <li>
                <b>The tracks that stood out.</b> Pull them from Spotify, SoundCloud or Apple Music, with a note on when
                they dropped.
              </li>
              <li>
                <b>Who was there.</b> Tag the friends you went with, and they can log it too.
              </li>
            </ul>
          </div>
          <div className="log-demo" aria-hidden="true">
            <Stub
              stock="dark"
              number="No. 0421"
              verified
              when="Sat 15 Nov · Night"
              venue="Good Room, Brooklyn"
              title="Low End Club"
              quote="Came for Kofi, stayed for everyone. The room never emptied."
              by="rj_digs"
              meta="with @jo, @priya"
              stamp={["NOV", "15"]}
            >
              <div className="sets">
                <div className="set">
                  <p className="mono set-dj">Kofi Arden · 1–4am</p>
                  <p className="set-text">
                    Dub-heavy and patient. Dropped the bass out for a full minute and nobody moved.
                  </p>
                </div>
                <div className="set">
                  <p className="mono set-dj">Rosa Lind · 4am–close</p>
                  <p className="set-text">Lifted the whole room the second she took over.</p>
                </div>
                <div className="track">
                  <span className="track-art" />
                  <span>
                    <span className="track-title">[Track title]</span>
                    <span className="mono track-artist">[Artist] · around 3:40</span>
                  </span>
                </div>
              </div>
            </Stub>
          </div>
        </section>

        {/* ---- 2. Passport and profile ------------------------------------- */}
        <section id="passport" className="band-violet" aria-labelledby="passport-title">
          <div className="wrap split split-flip">
            <div className="split-copy">
              <p className="kicker mono kicker-light">02 · Passport · Profile</p>
              <h2 id="passport-title">Every club gets a stamp.</h2>
              <p className="lede lede-light">
                Your profile is your passport. Every club you go to gets a stamp, so it fills up night by night, city by
                city. Check in on the night and the night is marked verified.
              </p>
              <ul className="ticks ticks-light">
                <li>
                  <b>Your year in nights.</b> How many nights out, which DJs you&apos;ve seen most and where.
                </li>
                <li>
                  <b>Lists.</b> Best closing sets of the year, the day parties worth the trip, whatever you want.
                </li>
                <li>
                  <b>Check in.</b> Only friends can see your check-ins. If one of them is at the same club, you both
                  hear about it.
                </li>
              </ul>
            </div>
            <div className="profile-demo" aria-hidden="true">
              <div className="profile-head">
                <span className="profile-avatar">M</span>
                <div>
                  <p className="headline profile-handle">@maya.k</p>
                  <p className="mono profile-sub">Brooklyn · Joined Mar 2026</p>
                </div>
              </div>
              <div className="counts">
                <p>
                  <span className="headline">31</span>
                  <span className="mono">Nights</span>
                </p>
                <p>
                  <span className="headline">17</span>
                  <span className="mono">Clubs</span>
                </p>
                <p>
                  <span className="headline">6</span>
                  <span className="mono">Cities</span>
                </p>
              </div>
              <div className="passport-panel">
                <p className="mono panel-label">
                  <span>Passport</span>
                  <span>17 stamps</span>
                </p>
                <div className="passport">
                  {PASSPORT.map((s, i) => (
                    <div key={`${s.club}-${i}`} className={`pstamp pstamp-${s.ink}`}>
                      <span className="pstamp-club">{s.club}</span>
                      <span className="pstamp-detail">{s.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="profile-tiles">
                <div className="tile">
                  <p className="mono panel-label">Seen most</p>
                  <p className="headline tile-big">Mira ×7</p>
                </div>
                <div className="tile tile-paper">
                  <p className="mono panel-label">A list</p>
                  <p className="headline tile-big">Best closing sets</p>
                </div>
              </div>
              <p className="checked-in">
                <PinIcon />
                <span>
                  Checked in at <b>Good Room</b>. Jo and Priya are here too.
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* ---- 3. AI picks -------------------------------------------------- */}
        <section id="ai" className="wrap section" aria-labelledby="ai-title">
          <div className="section-head">
            <div>
              <p className="kicker mono">
                03 · Discover · <span className="ai-tag">AI</span>
              </p>
              <h2 id="ai-title">AI picks your weekend.</h2>
            </div>
            <p className="aside">
              Once a weekend, AI reads the nights you&apos;ve logged, what you wrote about each set and the tracks you
              saved, then goes through this weekend&apos;s lineups near you and picks three. Each one says why. The more
              you log, the better it knows you.
            </p>
          </div>

          <div className="ai-grid">
            <div className="ai-picks" aria-hidden="true">
              <p className="mono ai-head">
                <span>
                  <SparkIcon /> Picked for your weekend
                </span>
                <span className="ai-tag">AI</span>
              </p>
              {AI_PICKS.map((p) => (
                <div key={p.title} className="ai-pick">
                  <div className="ai-pick-row">
                    <div>
                      <p className="mono ai-when">{p.when}</p>
                      <p className="headline ai-title">{p.title}</p>
                      <p className="mono ai-venue">{p.venue}</p>
                    </div>
                  </div>
                  <p className="ai-reason">{p.reason}</p>
                </div>
              ))}
              <p className="mono ai-loading">Reading your nights… Checking this weekend&apos;s lineups…</p>
            </div>

            <div className="ai-side">
              <div className="bento" aria-hidden="true">
                <p className="mono bento-label">
                  <span>For you · next two weeks</span>
                  <span>Brooklyn</span>
                </p>
                {BENTO.map((b) => (
                  <div key={b.title} className={`bento-tile bento-${b.tone} bento-${b.size}`}>
                    <span className="headline bento-poster">{b.title}</span>
                    <span className="mono bento-date">{b.when}</span>
                    <span className="mono bento-reason">{b.reason}</span>
                  </div>
                ))}
              </div>
              <ul className="ticks">
                <li>
                  <b>The next two weeks near you,</b> ranked by the DJs you&apos;ve seen, the clubs in your passport,
                  and what your friends went to. Never by ratings.
                </li>
                <li>
                  <b>DJs your friends have seen,</b> so you can go with them next time.
                </li>
                <li>
                  <b>Private by design.</b> The AI never sees your name, username, email or location, and it isn&apos;t
                  trained on your nights.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* ---- And also ----------------------------------------------------- */}
        <section className="wrap section" aria-labelledby="more-title">
          <h2 id="more-title" className="more-title">
            And also
          </h2>
          <div className="more">
            {MORE.map((m) => (
              <div key={m.title} className="more-item">
                <p className="kicker mono">{m.kicker}</p>
                <h3>{m.title}</h3>
                <p>{m.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---- FAQ ---------------------------------------------------------- */}
        <section id="faq" className="wrap section faq" aria-labelledby="faq-title">
          <h2 id="faq-title">Questions</h2>
          <div className="faq-list">
            {FAQ.map(({ q, a }) => (
              <details key={q}>
                <summary>
                  <h3>{q}</h3>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_DATA) }} />
        </section>

        <section className="wrap cta" aria-labelledby="cta-title">
          <Stamp star rim="BEATBOXD · LOGGED · BEATBOXD · LOGGED · " label="" size={104} rotate={-8} />
          <h2 id="cta-title" className="headline">
            Where were you last night?
          </h2>
          <div className="cta-actions">
            <a className="button button-violet" href={APP_STORE_URL} rel="noopener">
              <PhoneIcon />
              Free on iPhone
            </a>
            <a className="button button-ghost" href={APP_URL} data-cta="web">
              <BrowserIcon />
              Open in your browser
            </a>
          </div>
          <p className="fine">No download needed on Android or a computer: it all works at app.beatboxd.com.</p>
        </section>
      </main>

      <footer className="wrap site-footer">
        <span>BeatBox&apos;d · Made in Brooklyn</span>
        <nav aria-label="Legal">
          <a href={PRIVACY_URL}>Privacy</a>
          <a href={TERMS_URL}>Terms</a>
          <a href={SUPPORT_URL}>Contact</a>
        </nav>
      </footer>
    </>
  );
}
