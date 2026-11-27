/** Ledger look: off-white paper, near-black ink, one accent (activated), grey (enrolled). */
module.exports = {
  content: [__dirname + "/app/**/*.{ts,tsx}", __dirname + "/components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f7f5ef",
        card: "#fffdf8",
        ink: "#15140f",
        mute: "#6b685e",
        rule: "#e4dfd2",
        accent: { DEFAULT: "#0b6b4f", soft: "#dff1ea" },
        warn: { DEFAULT: "#9a5b00", soft: "#fbefd9" },
        bad: { DEFAULT: "#a3261d", soft: "#f9e2df" },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
