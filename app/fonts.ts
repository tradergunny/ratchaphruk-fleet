import localFont from "next/font/local";

// Self-hosted, the same two families the fleet mockup uses (both under the
// SIL Open Font License, see fonts/LICENSE-OFL.txt): Geist for Latin and
// digits, IBM Plex Sans Thai for Thai. The font-family stack in globals.css
// chains them so the browser falls through per glyph.

export const geist = localFont({
  src: [{ path: "./fonts/geist-latin.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-geist",
  display: "swap",
});

export const plexSansThai = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-thai-thai-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-thai-thai-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-thai-thai-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-thai",
  display: "swap",
});
