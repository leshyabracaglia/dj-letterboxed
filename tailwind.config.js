const { colors } = require("./lib/colors");

/** @type {import('tailwindcss').Config} */
module.exports = {
  // "class" is required: nativewind's setColorScheme() throws otherwise, and
  // app/_layout.tsx uses it to force the dark scheme.
  darkMode: "class",
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors,
      fontFamily: {
        sans: ["Roboto_400Regular", "sans-serif"],
        // Display type (Jersey 10, a pixel face): headings, names and labels
        // via `font-display`, and numbers (stats, counts) via `font-numeric`.
        // The big titles (a night's name on its stub, an event's title, the
        // logo wordmark) are Anton, a condensed grotesque, via FitText's
        // `headline` and HEADLINE_FONT. Small printed labels on a
        // stub are JetBrains Mono via `font-mono`. See components/ui/Text.tsx
        // for how these opt out of the Roboto weight mapping.
        display: ["Jersey10_400Regular", "sans-serif"],
        numeric: ["Jersey10_400Regular", "sans-serif"],
        mono: ["JetBrainsMono_400Regular", "monospace"],
        // Marker handwriting, for things written on by hand (the DJ's name
        // on a review card's polaroid). Single weight, like Jersey 10.
        hand: ["PermanentMarker_400Regular", "cursive"],
      },
    },
  },
  plugins: [],
};
