export type ThemeId = "day" | "dusk" | "night";

export interface Theme {
  label: string;
  sky: string;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunPower: number;
  sunPos: [number, number, number];
  /** Pantulan lingkungan pada cat dan kaca. */
  env: number;
  glass: string;
  glassLit: string;
  lampsOn: boolean;
  headlight: string;
  signalGlow: number;
}

export const THEMES: { [id in ThemeId]: Theme } = {
  day: {
    label: "Siang", sky: "#c3d3da", hemiSky: "#cfe0ec", hemiGround: "#6d6a58", hemi: 1.15,
    sun: "#fff1d8", sunPower: 3.1, sunPos: [80, 82, -22], env: 0.35,
    glass: "#4a6470", glassLit: "#5f7a86", lampsOn: false, headlight: "#eceee9", signalGlow: 0.4,
  },
  dusk: {
    label: "Sore", sky: "#e2c79c", hemiSky: "#b4c4d8", hemiGround: "#6a5a48", hemi: 0.95,
    sun: "#ffc27a", sunPower: 4.4, sunPos: [92, 46, -34], env: 0.35,
    glass: "#41545f", glassLit: "#6b6f6b", lampsOn: false, headlight: "#fff0cd", signalGlow: 0.5,
  },
  night: {
    label: "Malam", sky: "#131c29", hemiSky: "#5d7cb2", hemiGround: "#252a38", hemi: 0.85,
    sun: "#8fb0ea", sunPower: 0.7, sunPos: [70, 80, -40], env: 0.08,
    glass: "#1b2733", glassLit: "#ffc878", lampsOn: true, headlight: "#fff6da", signalGlow: 1,
  },
};
