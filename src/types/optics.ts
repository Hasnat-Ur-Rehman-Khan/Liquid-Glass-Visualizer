export type GlassShape =
  | 'slab'
  | 'classic-marble'
  | 'pill'
  | 'marble'
  | 'solid-slab'
  | 'solid-pill';

export type MaterialMood = 'crystal' | 'water' | 'frosted' | 'prism';

export type LuminousMood = 'magenta-pulse' | 'ember-amber' | 'electric-violet' | 'cyan-pill';

export type BackgroundPreset =
  | 'dot-matrix'
  | 'editorial'
  | 'swiss'
  | 'aurora'
  | 'grid'
  | 'custom';

export type GlowMotionMode = 'orbit' | 'cursor' | 'pin' | 'anchored';

export type CardOverlayPreset = 'none' | 'greeting' | 'metric' | 'pill' | 'custom';

export type DockTab = 'glass' | 'glow' | 'scene';

export interface OpticsParams {
  shape: GlassShape;
  size: number;            // 0.45 - 1.65 (relative scale)
  cornerRadius: number;    // 0.0 - 1.0 (normalized corner radius for slab / pill softness)
  ior: number;             // 1.05 - 2.20 (Index of Refraction)
  bevel: number;           // 0.08 - 1.00 (Bevel width / edge curvature depth)
  dispersion: number;      // 0.00 - 0.18 (Prism RGB chromatic split)
  frost: number;           // 0.00 - 1.00 (Optical frost / Vogel disk blur)
  smokedDensity: number;   // 0.00 - 1.00 (Clear crystal -> rich obsidian smoked glass)
  edgeCatchGlow: number;   // 0.00 - 1.00 (Dynamic edge-catching bevel rim ignition)
  microGrain: number;      // 0.00 - 0.25 (Tactile GPU film grain inside frosted glass)
  ripple: number;          // 0.00 - 1.00 (Water ripple & drag wobble strength)
  idleMotion: number;      // 0.00 - 1.00 (Ambient overhead light drift speed/strength)
  hoverEnabled: boolean;   // Explicit toggle to enable/disable all hover reactivity
  hoverIntensity: number;  // 0.00 - 1.00 (Hover light shift & ripple intensity)
  shadowCaustics: number;  // 0.00 - 1.00 (Translucent glass shadow & surface-reactive caustics)
  tintColor: string;       // Hex color e.g. '#d8eeff'
  tintOpacity: number;     // 0.00 - 0.45 (Subtle internal absorption tint)

  // Real-Time Analytical Backlit Glow Engine
  glowEnabled: boolean;
  glowColorA: string;      // Primary neon/warm glow hex
  glowColorB: string;      // Secondary aura blend hex
  glowMotionMode: GlowMotionMode;
  glowOrbitSpeed: number;  // 0.05 - 1.50
  glowOrbitReach: number;  // 0.15 - 1.25
  glowPinX: number;        // -1.20 - 1.20 (relative X for Edge Pin & Anchored)
  glowPinY: number;        // -1.20 - 1.20 (relative Y for Edge Pin & Anchored)
  glowSize: number;        // 0.20 - 1.25 (radius/spread)
  glowStretch: number;     // 0.00 - 1.00 (0 = soft orb -> 1 = elongated beam streak)
  glowAngle: number;       // 0 - 360 degrees
  glowSoftness: number;    // 0.10 - 1.00 (falloff feather)
  glowIntensity: number;   // 0.00 - 2.00 (0% - 200%)
}

export interface MaterialMoodConfig {
  id: MaterialMood;
  label: string;
  params: Pick<
    OpticsParams,
    | 'ior'
    | 'bevel'
    | 'dispersion'
    | 'frost'
    | 'smokedDensity'
    | 'edgeCatchGlow'
    | 'microGrain'
    | 'ripple'
    | 'idleMotion'
    | 'tintColor'
    | 'tintOpacity'
  >;
}

export const MATERIAL_MOODS: MaterialMoodConfig[] = [
  {
    id: 'crystal',
    label: 'Clear Crystal',
    params: {
      ior: 1.54,
      bevel: 0.46,
      dispersion: 0.042,
      frost: 0.0,
      smokedDensity: 0.0,
      edgeCatchGlow: 0.0,
      microGrain: 0.0,
      ripple: 0.18,
      idleMotion: 0.55,
      tintColor: '#e4f2ff',
      tintOpacity: 0.05,
    },
  },
  {
    id: 'water',
    label: 'Liquid Water',
    params: {
      ior: 1.36,
      bevel: 0.72,
      dispersion: 0.024,
      frost: 0.0,
      smokedDensity: 0.0,
      edgeCatchGlow: 0.0,
      microGrain: 0.0,
      ripple: 0.85,
      idleMotion: 0.72,
      tintColor: '#8ee8ff',
      tintOpacity: 0.11,
    },
  },
  {
    id: 'frosted',
    label: 'Frosted Glass',
    params: {
      ior: 1.48,
      bevel: 0.52,
      dispersion: 0.032,
      frost: 0.68,
      smokedDensity: 0.0,
      edgeCatchGlow: 0.0,
      microGrain: 0.04,
      ripple: 0.12,
      idleMotion: 0.45,
      tintColor: '#eef5ff',
      tintOpacity: 0.14,
    },
  },
  {
    id: 'prism',
    label: 'Prism Lens',
    params: {
      ior: 1.92,
      bevel: 0.68,
      dispersion: 0.145,
      frost: 0.0,
      smokedDensity: 0.0,
      edgeCatchGlow: 0.0,
      microGrain: 0.0,
      ripple: 0.22,
      idleMotion: 0.85,
      tintColor: '#f3e5ff',
      tintOpacity: 0.07,
    },
  },
];

export interface LuminousMoodConfig {
  id: LuminousMood;
  label: string;
  accent: string;
  background: BackgroundPreset;
  params: Partial<OpticsParams>;
}

export const LUMINOUS_MOODS: LuminousMoodConfig[] = [
  {
    id: 'magenta-pulse',
    label: 'Magenta Pulse',
    accent: '#ff2498',
    background: 'dot-matrix',
    params: {
      shape: 'slab',
      size: 1.06,
      cornerRadius: 0.44,
      ior: 1.48,
      bevel: 0.50,
      dispersion: 0.032,
      frost: 0.62,
      smokedDensity: 0.78,
      edgeCatchGlow: 0.95,
      microGrain: 0.10,
      ripple: 0.06,
      idleMotion: 0.30,
      shadowCaustics: 0.55,
      tintColor: '#f5d0ff',
      tintOpacity: 0.08,
      glowEnabled: true,
      glowColorA: '#ff2498',
      glowColorB: '#9333ea',
      glowMotionMode: 'orbit',
      glowOrbitSpeed: 0.44,
      glowOrbitReach: 0.62,
      glowSize: 0.62,
      glowStretch: 0.68,
      glowAngle: 32,
      glowSoftness: 0.68,
      glowIntensity: 1.28,
    },
  },
  {
    id: 'ember-amber',
    label: 'Ember Amber',
    accent: '#ff7a18',
    background: 'dot-matrix',
    params: {
      shape: 'slab',
      size: 1.02,
      cornerRadius: 0.36,
      ior: 1.50,
      bevel: 0.54,
      dispersion: 0.028,
      frost: 0.56,
      smokedDensity: 0.82,
      edgeCatchGlow: 0.94,
      microGrain: 0.11,
      ripple: 0.05,
      idleMotion: 0.26,
      shadowCaustics: 0.55,
      tintColor: '#ffe0b5',
      tintOpacity: 0.09,
      glowEnabled: true,
      glowColorA: '#ff7a18',
      glowColorB: '#e11d48',
      glowMotionMode: 'orbit',
      glowOrbitSpeed: 0.38,
      glowOrbitReach: 0.64,
      glowSize: 0.62,
      glowStretch: 0.42,
      glowAngle: 145,
      glowSoftness: 0.66,
      glowIntensity: 1.24,
    },
  },
  {
    id: 'electric-violet',
    label: 'Electric Violet',
    accent: '#8b5cf6',
    background: 'dot-matrix',
    params: {
      shape: 'solid-slab',
      size: 1.04,
      cornerRadius: 0.40,
      ior: 1.52,
      bevel: 0.52,
      dispersion: 0.045,
      frost: 0.52,
      smokedDensity: 0.76,
      edgeCatchGlow: 0.96,
      microGrain: 0.09,
      ripple: 0.04,
      idleMotion: 0.28,
      shadowCaustics: 0.60,
      tintColor: '#d8ccff',
      tintOpacity: 0.10,
      glowEnabled: true,
      glowColorA: '#7c3aed',
      glowColorB: '#38bdf8',
      glowMotionMode: 'pin',
      glowPinX: 0.76,
      glowPinY: 0.74,
      glowSize: 0.66,
      glowStretch: 0.36,
      glowAngle: 38,
      glowSoftness: 0.68,
      glowIntensity: 1.32,
    },
  },
  {
    id: 'cyan-pill',
    label: 'Cyan Pill Beam',
    accent: '#00e5ff',
    background: 'dot-matrix',
    params: {
      shape: 'pill',
      size: 1.10,
      cornerRadius: 0.50,
      ior: 1.46,
      bevel: 0.72,
      dispersion: 0.036,
      frost: 0.48,
      smokedDensity: 0.78,
      edgeCatchGlow: 0.96,
      microGrain: 0.08,
      ripple: 0.08,
      idleMotion: 0.34,
      shadowCaustics: 0.55,
      tintColor: '#c2f5ff',
      tintOpacity: 0.08,
      glowEnabled: true,
      glowColorA: '#00e5ff',
      glowColorB: '#8b5cf6',
      glowMotionMode: 'orbit',
      glowOrbitSpeed: 0.48,
      glowOrbitReach: 0.58,
      glowSize: 0.58,
      glowStretch: 0.72,
      glowAngle: 22,
      glowSoftness: 0.66,
      glowIntensity: 1.30,
    },
  },
];

export interface CardOverlayConfig {
  preset: CardOverlayPreset;
  eyebrow: string;
  headline: string;
  subtext: string;
}

export const CARD_OVERLAY_DEFAULTS: Record<Exclude<CardOverlayPreset, 'none'>, Omit<CardOverlayConfig, 'preset'>> = {
  greeting: {
    eyebrow: 'AETHER STUDIO',
    headline: 'Good Evening',
    subtext: 'Real-time GPU backlit refraction',
  },
  metric: {
    eyebrow: 'OPTICAL LUMEN',
    headline: '+148.4%',
    subtext: '60 FPS analytical edge-catch glow',
  },
  pill: {
    eyebrow: 'LIVE',
    headline: 'Liquid Optics',
    subtext: 'WebGL2 · 60 Hz',
  },
  custom: {
    eyebrow: 'CUSTOM GLASS',
    headline: 'Aether Optics',
    subtext: 'Edit headline & subtext in Scene tab',
  },
};

export const DEFAULT_OPTICS_PARAMS: OpticsParams = {
  shape: 'slab',
  size: 1.0,
  cornerRadius: 0.42,
  hoverEnabled: true,
  hoverIntensity: 0.65,
  shadowCaustics: 0.65,
  ...MATERIAL_MOODS[0].params,
  glowEnabled: false,
  glowColorA: '#ff2498',
  glowColorB: '#8b5cf6',
  glowMotionMode: 'orbit',
  glowOrbitSpeed: 0.45,
  glowOrbitReach: 0.78,
  glowPinX: 0.75,
  glowPinY: 0.75,
  glowSize: 0.56,
  glowStretch: 0.72,
  glowAngle: 32,
  glowSoftness: 0.55,
  glowIntensity: 1.45,
};

export const SHAPE_INDEX: Record<GlassShape, number> = {
  slab: 0,
  marble: 1,
  pill: 2,
  'solid-slab': 3,
  'solid-pill': 4,
  'classic-marble': 5,
};

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return [0.9, 0.95, 1.0];
}
