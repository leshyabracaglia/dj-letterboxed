// The app's palette, in one place: tailwind.config.js builds its color
// classes from it, and code that needs a raw color (SVG fills, native header
// options, ActivityIndicator) imports it instead of repeating hex values.
// CommonJS so the Tailwind config can require it. The app is dark-only (see
// app/_layout.tsx).
const colors = {
  // The page background, and text on light paper.
  ink: "#000000",
  // Text and icons on the dark wall.
  paper: "#F6F6F9",
  // Electric violet: primary buttons, selected chips, structure.
  primary: "#5B3DF5",
  // Links and icons on the dark wall.
  "primary-dark": "#D8D1FF",
  // Lighter violet accent marks, used sparingly.
  accent: "#7B63FF",
  // Pressed/hovered primary button.
  "accent-text": "#4A2FD9",
  muted: "#8a8a99",
  // Error/success text that stays readable on black.
  "danger-dark": "#F87171",
  // Error text on light paper (the log form's stub).
  danger: "#B42318",
  "success-dark": "#4ADE80",
  // Sheets and modals, lifted off the black page.
  "surface-dark": "#141012",
  // Stack headers and the tab bar.
  chrome: "#0B0809",
  // The review cards' papers, each with a lighter "ink" for small labels
  // printed on top: the violet one, and the near-black one it alternates
  // with (named purple and red from when they were purple and red paper),
  // plus the near-black panel (DJ page panels, inputs).
  zine: {
    purple: "#5B3DF5",
    "purple-ink": "#D8D1FF",
    red: "#0E0B0C",
    "red-ink": "#A99BFF",
    panel: "#0E0B0C",
  },
  // The black laid over the concrete wall photo on every screen.
  wash: "rgba(11,11,11,0.76)",
  // A night's stub, in two stocks that take turns down a list: light paper
  // printed in black, and near-black card with a hairline `edge`.
  stub: {
    light: "#E8E6E1",
    dark: "#121212",
    edge: "#2C2C2C",
  },
  // The deepest black: the inside of a stamp seal, input wells, the empty
  // passport photo slot.
  well: "#050405",
  // A poster's print (and the log tab's blank poster for tonight), and the
  // cream frame around a poster.
  print: "#0B090A",
  "poster-frame": "#E9E2D0",
  // A photo nobody added: a backdrop with a person silhouette on it, in a
  // dark and a violet (on violet paper) pairing, plus the DJ page's hero
  // gradient behind a missing photo.
  photo: {
    placeholder: "#1B1530",
    silhouette: "#5B4A99",
    "placeholder-violet": "#2A1C8F",
    "silhouette-violet": "#8E7BFF",
    "hero-from": "#2E1A55",
    "hero-to": "#4B2E84",
  },
  // Stamp ink: the app's violet, kept as two keys so stamps can take turns
  // again if they ever get two inks, and the faint wash of ink inside the
  // ring.
  stamp: {
    red: "#5B3DF5",
    purple: "#5B3DF5",
    wash: "rgba(91,61,245,0.12)",
  },
};

module.exports = { colors };
