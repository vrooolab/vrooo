export type ThemeId = "day" | "dusk" | "night" | "rain";

export interface Theme {
  label: string;
  sky: string;
  skyTop: string;
  skyHorizon: string;
  sunGlow: string;
  sunGlowPower: number;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunPower: number;
  sunPos: [number, number, number];
  /** Pantulan lingkungan pada cat dan kaca. */
  env: number;
  asphaltColor: string;
  asphaltRoughness: number;
  asphaltEnv: number;
  pavingRoughness: number;
  rain: boolean;
  contactShadow: number;
  /** Intensitas pendar lampu rem aditif di aspal. */
  brakeGlow: number;
  glass: string;
  glassLit: string;
  lampsOn: boolean;
  headlight: string;
  signalGlow: number;
}

export const THEMES: { [id in ThemeId]: Theme } = {
  day: {
    label: "Siang", sky: "#cde6f5", skyTop: "#6eb3e3", skyHorizon: "#cde6f5", sunGlow: "#fff4d8", sunGlowPower: 0.45,
    fogNear: 155, fogFar: 350, hemiSky: "#d6e9f6", hemiGround: "#7c7a5c", hemi: 1.3,
    sun: "#fff0cf", sunPower: 3.6, sunPos: [80, 82, -22], env: 0.35,
    asphaltColor: "#ffffff", asphaltRoughness: 0.88, asphaltEnv: 0.45, pavingRoughness: 0.88,
    rain: false, contactShadow: 0.62, brakeGlow: 0,
    glass: "#4a6470", glassLit: "#5f7a86", lampsOn: false, headlight: "#eceee9", signalGlow: 0.4,
  },
  dusk: {
    label: "Sore", sky: "#ebb880", skyTop: "#324e7a", skyHorizon: "#ebb076", sunGlow: "#ffbe6f", sunGlowPower: 1.0,
    fogNear: 135, fogFar: 310, hemiSky: "#8fa6c9", hemiGround: "#5d4c3e", hemi: 0.78,
    sun: "#ffa95e", sunPower: 4.1, sunPos: [96, 30, -32], env: 0.3,
    asphaltColor: "#e5d6c5", asphaltRoughness: 0.78, asphaltEnv: 0.6, pavingRoughness: 0.82,
    rain: false, contactShadow: 0.58, brakeGlow: 0.18,
    glass: "#3b4f5c", glassLit: "#7b705e", lampsOn: false, headlight: "#fff0cd", signalGlow: 0.55,
  },
  night: {
    label: "Malam", sky: "#1d2b40", skyTop: "#0a101a", skyHorizon: "#1d2b40", sunGlow: "#46648f", sunGlowPower: 0.25,
    fogNear: 125, fogFar: 300, hemiSky: "#5d7cb2", hemiGround: "#252a38", hemi: 0.85,
    sun: "#8fb0ea", sunPower: 0.7, sunPos: [70, 80, -40], env: 0.08,
    asphaltColor: "#cfd5dc", asphaltRoughness: 0.64, asphaltEnv: 0.9, pavingRoughness: 0.78,
    rain: false, contactShadow: 0.42, brakeGlow: 0.34,
    glass: "#1b2733", glassLit: "#ffc878", lampsOn: true, headlight: "#fff6da", signalGlow: 1.0,
  },
  rain: {
    label: "Hujan", sky: "#4b5b6b", skyTop: "#263445", skyHorizon: "#4b5b6b", sunGlow: "#869fb2", sunGlowPower: 0.22,
    fogNear: 105, fogFar: 265, hemiSky: "#869bb0", hemiGround: "#323c46", hemi: 0.92,
    sun: "#c2d4e4", sunPower: 1.0, sunPos: [65, 78, -32], env: 0.3,
    asphaltColor: "#8c96a2", asphaltRoughness: 0.24, asphaltEnv: 1.45, pavingRoughness: 0.46,
    rain: true, contactShadow: 0.5, brakeGlow: 0.42,
    glass: "#223340", glassLit: "#ffd38c", lampsOn: true, headlight: "#fff3d0", signalGlow: 1.35,
  },
};
