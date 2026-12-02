import { useEffect, useRef, type ChangeEvent, type MutableRefObject } from 'react';
import {
  LUMINOUS_MOODS,
  MATERIAL_MOODS,
  type BackgroundPreset,
  type CardOverlayConfig,
  type CardOverlayPreset,
  type DockTab,
  type GlassShape,
  type GlowMotionMode,
  type LuminousMood,
  type MaterialMood,
  type OpticsParams,
} from '../types/optics';
import { LiveSlider } from './LiveSlider';

interface ControlDockProps {
  paramsRef: MutableRefObject<OpticsParams>;
  activeTab: DockTab;
  shape: GlassShape;
  activeMood: MaterialMood | null;
  activeLuminousMood: LuminousMood | null;
  hoverEnabled: boolean;
  glowEnabled: boolean;
  glowMotionMode: GlowMotionMode;
  backgroundPreset: BackgroundPreset;
  customImageName: string | null;
  overlayConfig: CardOverlayConfig;
  syncVersion: number;
  collapsed: boolean;
  onSelectTab: (tab: DockTab) => void;
  onToggleCollapse: () => void;
  onSelectShape: (shape: GlassShape) => void;
  onSelectMood: (mood: MaterialMood) => void;
  onSelectLuminousMood: (mood: LuminousMood) => void;
  onToggleHover: () => void;
  onToggleGlow: () => void;
  onSelectGlowMotion: (mode: GlowMotionMode) => void;
  onPinGlow: (x: number, y: number) => void;
  onCustomAdjust: () => void;
  onSelectBackground: (preset: BackgroundPreset) => void;
  onUploadImage: (file: File) => void;
  onSelectOverlayPreset: (preset: CardOverlayPreset) => void;
  onUpdateOverlayText: (field: 'headline' | 'subtext', value: string) => void;
}

const CLASSIC_SHAPES: Array<{ id: GlassShape; label: string }> = [
  { id: 'slab', label: 'Crystal Slab' },
  { id: 'classic-marble', label: 'Glass Marble' },
  { id: 'pill', label: 'Liquid Pill' },
];

const PHYSICAL_3D_SHAPES: Array<{ id: GlassShape; label: string }> = [
  { id: 'marble', label: 'Crystal Sphere' },
  { id: 'solid-slab', label: '3D Solid Slab' },
  { id: 'solid-pill', label: '3D Solid Pill' },
];

const BACKGROUNDS: Array<{ id: Exclude<BackgroundPreset, 'custom'>; label: string }> = [
  { id: 'dot-matrix', label: 'Dark Dot-Matrix' },
  { id: 'editorial', label: 'Editorial Type' },
  { id: 'swiss', label: 'Swiss Stripes' },
  { id: 'aurora', label: 'Aurora Botanical' },
  { id: 'grid', label: 'Clean Dark Grid' },
];

const GLOW_MOTIONS: Array<{ id: GlowMotionMode; label: string }> = [
  { id: 'orbit', label: 'Auto Orbit' },
  { id: 'cursor', label: 'Follow Cursor' },
  { id: 'pin', label: 'Edge Pin' },
  { id: 'anchored', label: 'Anchored' },
];

const GLOW_PINS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Bottom', x: 0.0, y: 0.94 },
  { label: 'Bot-Right', x: 0.84, y: 0.82 },
  { label: 'Top-Left', x: -0.84, y: -0.82 },
  { label: 'Center', x: 0.0, y: 0.0 },
];

const OVERLAY_PRESETS: Array<{ id: CardOverlayPreset; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'greeting', label: 'Greeting' },
  { id: 'metric', label: 'Metric' },
  { id: 'pill', label: 'Pill' },
  { id: 'custom', label: 'Custom' },
];

const TINT_SWATCHES = ['#e4f2ff', '#8ee8ff', '#ffd6ec', '#d7ffe8', '#fff0c8', '#e6dcff'];
const GLOW_SWATCHES_A = ['#ff2498', '#ff7a18', '#7c3aed', '#00e5ff', '#10f5a8', '#ff3b5c'];
const GLOW_SWATCHES_B = ['#9333ea', '#ff2d55', '#38bdf8', '#f59e0b', '#ec4899', '#6366f1'];

export function ControlDock({
  paramsRef,
  activeTab,
  shape,
  activeMood,
  activeLuminousMood,
  hoverEnabled,
  glowEnabled,
  glowMotionMode,
  backgroundPreset,
  customImageName,
  overlayConfig,
  syncVersion,
  collapsed,
  onSelectTab,
  onToggleCollapse,
  onSelectShape,
  onSelectMood,
  onSelectLuminousMood,
  onToggleHover,
  onToggleGlow,
  onSelectGlowMotion,
  onPinGlow,
  onCustomAdjust,
  onSelectBackground,
  onUploadImage,
  onSelectOverlayPreset,
  onUpdateOverlayText,
}: ControlDockProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tintColorRef = useRef<HTMLInputElement>(null);
  const glowColorARef = useRef<HTMLInputElement>(null);
  const glowColorBRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tintColorRef.current) tintColorRef.current.value = paramsRef.current.tintColor;
    if (glowColorARef.current) glowColorARef.current.value = paramsRef.current.glowColorA;
    if (glowColorBRef.current) glowColorBRef.current.value = paramsRef.current.glowColorB;
  }, [syncVersion, activeTab, paramsRef]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(file);
    }
    e.target.value = '';
  };

  const setTintHex = (hex: string) => {
    paramsRef.current.tintColor = hex;
    if (tintColorRef.current) tintColorRef.current.value = hex;
    onCustomAdjust();
  };

  const setGlowHex = (which: 'A' | 'B', hex: string) => {
    if (which === 'A') {
      paramsRef.current.glowColorA = hex;
      if (glowColorARef.current) glowColorARef.current.value = hex;
    } else {
      paramsRef.current.glowColorB = hex;
      if (glowColorBRef.current) glowColorBRef.current.value = hex;
    }
    onCustomAdjust();
  };

  if (collapsed) {
    return (
      <aside className="dock-collapsed">
        <button
          type="button"
          className="dock-toggle-pill"
          onClick={onToggleCollapse}
          aria-expanded={false}
          title="Show optical controls"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2.5 4h11M2.5 8h11M2.5 12h11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="5.5" cy="4" r="1.6" fill="#0d1018" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="10.5" cy="8" r="1.6" fill="#0d1018" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="6.5" cy="12" r="1.6" fill="#0d1018" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          <span>Controls</span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="control-dock" aria-label="Optical parameters">
      <div className="dock-header">
        <span className="dock-title">Optical Controls</span>
        <button
          type="button"
          className="dock-hide-btn"
          onClick={onToggleCollapse}
          aria-expanded={true}
          title="Hide control dock"
        >
          Hide
        </button>
      </div>

      {/* 3 Compact Top Tabs: Glass | Glow | Scene */}
      <nav className="dock-tabs" role="tablist" aria-label="Control categories">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'glass'}
          className={`dock-tab${activeTab === 'glass' ? ' is-active' : ''}`}
          onClick={() => onSelectTab('glass')}
          data-tab="glass"
        >
          Glass
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'glow'}
          className={`dock-tab${activeTab === 'glow' ? ' is-active' : ''}`}
          onClick={() => onSelectTab('glow')}
          data-tab="glow"
        >
          <span>Glow</span>
          {glowEnabled ? <span className="tab-live-dot" aria-hidden="true" /> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'scene'}
          className={`dock-tab${activeTab === 'scene' ? ' is-active' : ''}`}
          onClick={() => onSelectTab('scene')}
          data-tab="scene"
        >
          Scene
        </button>
      </nav>

      <div className="dock-body">
        {/* ═══════════════ TAB 1: GLASS ═══════════════ */}
        {activeTab === 'glass' ? (
          <>
            <section className="dock-section shape-groups">
              <div className="shape-group">
                <div className="section-label">Classic (UI Glass)</div>
                <div className="segmented-3" role="group" aria-label="Classic UI Glass shapes">
                  {CLASSIC_SHAPES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`seg-btn${shape === item.id ? ' is-active' : ''}`}
                      onClick={() => onSelectShape(item.id)}
                      data-shape={item.id}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="shape-group">
                <div className="section-label">3D Physical (Solid)</div>
                <div className="segmented-3" role="group" aria-label="3D Physical Solid shapes">
                  {PHYSICAL_3D_SHAPES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`seg-btn seg-btn-3d${shape === item.id ? ' is-active' : ''}`}
                      onClick={() => onSelectShape(item.id)}
                      data-shape={item.id}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="dock-section">
              <div className="section-label">Material Mood</div>
              <div className="mood-grid" role="group" aria-label="Material mood presets">
                {MATERIAL_MOODS.map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    className={`mood-btn${activeMood === mood.id ? ' is-active' : ''}`}
                    onClick={() => onSelectMood(mood.id)}
                    data-mood={mood.id}
                  >
                    {mood.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="dock-section sliders-stack">
              <LiveSlider
                id="slider-size"
                label="Size"
                min={0.5}
                max={1.6}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.size}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.size = v;
                }}
              />

              <LiveSlider
                id="slider-radius"
                label="Corner Radius"
                hint={shape === 'marble' || shape === 'classic-marble' ? 'Slab/Pill' : undefined}
                min={0}
                max={1}
                step={0.01}
                disabled={shape === 'marble' || shape === 'classic-marble'}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.cornerRadius}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.cornerRadius = v;
                }}
              />

              <LiveSlider
                id="slider-ior"
                label="Refraction (IOR)"
                min={1.05}
                max={2.2}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.ior}
                formatValue={(v) => v.toFixed(2)}
                onLiveChange={(v) => {
                  paramsRef.current.ior = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-bevel"
                label="Bevel / Edge Curve"
                min={0.08}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.bevel}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.bevel = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-dispersion"
                label="Prism RGB Split"
                min={0}
                max={0.18}
                step={0.002}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.dispersion}
                formatValue={(v) => `${Math.round((v / 0.18) * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.dispersion = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-frost"
                label="Optical Frost (Blur)"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.frost}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.frost = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-smoked"
                label="Smoked Glass Density"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.smokedDensity}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.smokedDensity = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-edge-catch"
                label="Edge-Catch Glow"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.edgeCatchGlow}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.edgeCatchGlow = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-grain"
                label="Micro Grain / Texture"
                min={0}
                max={0.25}
                step={0.005}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.microGrain}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.microGrain = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-shadow-caustics"
                label="Shadow & Caustics"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.shadowCaustics}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.shadowCaustics = v;
                }}
              />
            </section>

            <section className="dock-section">
              <div className="tint-top-row">
                <span className="section-label">Glass Tint</span>
                <div className="tint-swatches">
                  {TINT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="swatch-btn"
                      style={{ backgroundColor: hex }}
                      title={`Tint ${hex}`}
                      aria-label={`Select tint color ${hex}`}
                      onClick={() => setTintHex(hex)}
                    />
                  ))}
                  <label className="color-picker-wrap" title="Custom tint color">
                    <input
                      ref={tintColorRef}
                      type="color"
                      className="color-picker-input"
                      defaultValue={paramsRef.current.tintColor}
                      aria-label="Custom glass tint color"
                      onInput={(e) => {
                        paramsRef.current.tintColor = e.currentTarget.value;
                      }}
                      onChange={onCustomAdjust}
                    />
                  </label>
                </div>
              </div>

              <LiveSlider
                id="slider-tint-opacity"
                label="Tint Absorption"
                min={0}
                max={0.45}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.tintOpacity}
                formatValue={(v) => `${Math.round((v / 0.45) * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.tintOpacity = v;
                }}
                onCommit={onCustomAdjust}
              />
            </section>
          </>
        ) : null}

        {/* ═══════════════ TAB 2: GLOW ═══════════════ */}
        {activeTab === 'glow' ? (
          <>
            <section className="dock-section">
              <div className="toggle-top-row">
                <span className="section-label">Backlit Glow Engine</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={glowEnabled}
                  className={`toggle-switch${glowEnabled ? ' is-on is-glow' : ''}`}
                  onClick={onToggleGlow}
                  data-glow-toggle="true"
                >
                  <span className="toggle-track" aria-hidden="true">
                    <span className="toggle-thumb" />
                  </span>
                  <span className="toggle-text">{glowEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </section>

            <section className="dock-section">
              <div className="section-label">Luminous Moods (1-Click)</div>
              <div className="mood-grid" role="group" aria-label="Luminous studio presets">
                {LUMINOUS_MOODS.map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    className={`mood-btn luminous-btn${activeLuminousMood === mood.id ? ' is-active' : ''}`}
                    onClick={() => onSelectLuminousMood(mood.id)}
                    data-luminous={mood.id}
                  >
                    <span
                      className="luminous-dot"
                      style={{ backgroundColor: mood.accent, boxShadow: `0 0 8px ${mood.accent}` }}
                      aria-hidden="true"
                    />
                    <span>{mood.label}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className={`dock-section${!glowEnabled ? ' is-section-dim' : ''}`}>
              <div className="tint-top-row">
                <span className="section-label">Primary Color</span>
                <div className="tint-swatches">
                  {GLOW_SWATCHES_A.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="swatch-btn"
                      style={{ backgroundColor: hex }}
                      title={`Glow A ${hex}`}
                      aria-label={`Select primary glow color ${hex}`}
                      disabled={!glowEnabled}
                      onClick={() => setGlowHex('A', hex)}
                    />
                  ))}
                  <label className="color-picker-wrap" title="Custom primary glow color">
                    <input
                      ref={glowColorARef}
                      type="color"
                      className="color-picker-input"
                      defaultValue={paramsRef.current.glowColorA}
                      disabled={!glowEnabled}
                      aria-label="Custom primary glow color"
                      onInput={(e) => {
                        paramsRef.current.glowColorA = e.currentTarget.value;
                      }}
                      onChange={onCustomAdjust}
                    />
                  </label>
                </div>
              </div>

              <div className="tint-top-row">
                <span className="section-label">Accent Aura</span>
                <div className="tint-swatches">
                  {GLOW_SWATCHES_B.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className="swatch-btn"
                      style={{ backgroundColor: hex }}
                      title={`Glow B ${hex}`}
                      aria-label={`Select secondary glow color ${hex}`}
                      disabled={!glowEnabled}
                      onClick={() => setGlowHex('B', hex)}
                    />
                  ))}
                  <label className="color-picker-wrap" title="Custom secondary glow color">
                    <input
                      ref={glowColorBRef}
                      type="color"
                      className="color-picker-input"
                      defaultValue={paramsRef.current.glowColorB}
                      disabled={!glowEnabled}
                      aria-label="Custom secondary glow color"
                      onInput={(e) => {
                        paramsRef.current.glowColorB = e.currentTarget.value;
                      }}
                      onChange={onCustomAdjust}
                    />
                  </label>
                </div>
              </div>
            </section>

            <section className={`dock-section${!glowEnabled ? ' is-section-dim' : ''}`}>
              <div className="section-label">Motion Mode</div>
              <div className="mood-grid" role="group" aria-label="Glow motion mode">
                {GLOW_MOTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mood-btn${glowMotionMode === m.id ? ' is-active' : ''}`}
                    disabled={!glowEnabled}
                    onClick={() => onSelectGlowMotion(m.id)}
                    data-glow-motion={m.id}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {glowMotionMode === 'orbit' ? (
                <div className="sub-sliders">
                  <LiveSlider
                    id="slider-glow-speed"
                    label="Orbit Speed"
                    min={0.05}
                    max={1.5}
                    step={0.01}
                    disabled={!glowEnabled}
                    syncVersion={syncVersion}
                    getValue={() => paramsRef.current.glowOrbitSpeed}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onLiveChange={(v) => {
                      paramsRef.current.glowOrbitSpeed = v;
                    }}
                  />
                  <LiveSlider
                    id="slider-glow-reach"
                    label="Orbit Reach"
                    min={0.15}
                    max={1.25}
                    step={0.01}
                    disabled={!glowEnabled}
                    syncVersion={syncVersion}
                    getValue={() => paramsRef.current.glowOrbitReach}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onLiveChange={(v) => {
                      paramsRef.current.glowOrbitReach = v;
                    }}
                  />
                </div>
              ) : null}

              {glowMotionMode === 'cursor' ? (
                <p className="mode-caption">
                  Glow glides smoothly behind the glass chasing your pointer with spring inertia.
                </p>
              ) : null}

              {glowMotionMode === 'pin' || glowMotionMode === 'anchored' ? (
                <div className="sub-sliders">
                  <div className="pin-chips" role="group" aria-label="Quick glow pin positions">
                    {GLOW_PINS.map((pin) => (
                      <button
                        key={pin.label}
                        type="button"
                        className="pin-chip"
                        disabled={!glowEnabled}
                        onClick={() => onPinGlow(pin.x, pin.y)}
                      >
                        {pin.label}
                      </button>
                    ))}
                  </div>
                  <LiveSlider
                    id="slider-glow-x"
                    label="Glow X"
                    min={-1.2}
                    max={1.2}
                    step={0.01}
                    disabled={!glowEnabled}
                    syncVersion={syncVersion}
                    getValue={() => paramsRef.current.glowPinX}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                    onLiveChange={(v) => {
                      paramsRef.current.glowPinX = v;
                    }}
                  />
                  <LiveSlider
                    id="slider-glow-y"
                    label="Glow Y"
                    min={-1.2}
                    max={1.2}
                    step={0.01}
                    disabled={!glowEnabled}
                    syncVersion={syncVersion}
                    getValue={() => paramsRef.current.glowPinY}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                    onLiveChange={(v) => {
                      paramsRef.current.glowPinY = v;
                    }}
                  />
                </div>
              ) : null}
            </section>

            <section className={`dock-section sliders-stack${!glowEnabled ? ' is-section-dim' : ''}`}>
              <LiveSlider
                id="slider-glow-size"
                label="Glow Size"
                min={0.2}
                max={1.25}
                step={0.01}
                disabled={!glowEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.glowSize}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.glowSize = v;
                }}
              />

              <LiveSlider
                id="slider-glow-stretch"
                label="Beam Stretch"
                hint="Orb→Beam"
                min={0}
                max={1}
                step={0.01}
                disabled={!glowEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.glowStretch}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.glowStretch = v;
                }}
              />

              <LiveSlider
                id="slider-glow-angle"
                label="Beam Angle"
                min={0}
                max={360}
                step={1}
                disabled={!glowEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.glowAngle}
                formatValue={(v) => `${Math.round(v)}°`}
                onLiveChange={(v) => {
                  paramsRef.current.glowAngle = v;
                }}
              />

              <LiveSlider
                id="slider-glow-softness"
                label="Glow Softness"
                min={0.1}
                max={1}
                step={0.01}
                disabled={!glowEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.glowSoftness}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.glowSoftness = v;
                }}
              />

              <LiveSlider
                id="slider-glow-intensity"
                label="Glow Intensity"
                min={0}
                max={2}
                step={0.02}
                disabled={!glowEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.glowIntensity}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.glowIntensity = v;
                }}
              />
            </section>
          </>
        ) : null}

        {/* ═══════════════ TAB 3: SCENE ═══════════════ */}
        {activeTab === 'scene' ? (
          <>
            <section className="dock-section">
              <div className="section-label">Background Scene</div>
              <div className="bg-grid" role="group" aria-label="Background presets">
                {BACKGROUNDS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    className={`bg-btn${backgroundPreset === bg.id ? ' is-active' : ''}${
                      bg.id === 'dot-matrix' ? ' bg-btn-wide' : ''
                    }`}
                    onClick={() => onSelectBackground(bg.id)}
                    data-bg={bg.id}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handleFileChange}
              />
              <button
                type="button"
                className={`upload-btn${backgroundPreset === 'custom' ? ' is-active' : ''}`}
                onClick={() => fileInputRef.current?.click()}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M8 10.5V2.5M8 2.5L4.8 5.7M8 2.5L11.2 5.7M2.5 11.5v1.3a1 1 0 001 1h9a1 1 0 001-1v-1.3"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="upload-label">
                  {backgroundPreset === 'custom' && customImageName
                    ? customImageName
                    : 'Upload Photo'}
                </span>
              </button>
            </section>

            <section className="dock-section sliders-stack">
              <div className="section-label">Motion & Light</div>
              <LiveSlider
                id="slider-ripple"
                label="Water Ripple & Wobble"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.ripple}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.ripple = v;
                }}
                onCommit={onCustomAdjust}
              />

              <LiveSlider
                id="slider-idle"
                label="Idle Light Motion"
                min={0}
                max={1}
                step={0.01}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.idleMotion}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.idleMotion = v;
                }}
                onCommit={onCustomAdjust}
              />
            </section>

            <section className="dock-section hover-section">
              <div className="toggle-top-row">
                <span className="section-label">Hover Reactivity</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hoverEnabled}
                  className={`toggle-switch${hoverEnabled ? ' is-on' : ''}`}
                  onClick={onToggleHover}
                  data-hover-toggle="true"
                >
                  <span className="toggle-track" aria-hidden="true">
                    <span className="toggle-thumb" />
                  </span>
                  <span className="toggle-text">{hoverEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <LiveSlider
                id="slider-hover-intensity"
                label="Hover Intensity"
                min={0}
                max={1}
                step={0.01}
                disabled={!hoverEnabled}
                syncVersion={syncVersion}
                getValue={() => paramsRef.current.hoverIntensity}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onLiveChange={(v) => {
                  paramsRef.current.hoverIntensity = v;
                }}
              />
            </section>

            <section className="dock-section">
              <div className="section-label">Card Content Overlay</div>
              <div className="overlay-chips" role="group" aria-label="Card content overlay presets">
                {OVERLAY_PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`pin-chip${overlayConfig.preset === item.id ? ' is-active' : ''}`}
                    onClick={() => onSelectOverlayPreset(item.id)}
                    data-overlay={item.id}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {overlayConfig.preset !== 'none' ? (
                <div className="overlay-editor">
                  <label className="text-field">
                    <span className="field-label">Headline</span>
                    <input
                      type="text"
                      className="text-input"
                      value={overlayConfig.headline}
                      maxLength={36}
                      onChange={(e) => onUpdateOverlayText('headline', e.currentTarget.value)}
                      data-overlay-input="headline"
                    />
                  </label>
                  <label className="text-field">
                    <span className="field-label">Subtext</span>
                    <input
                      type="text"
                      className="text-input"
                      value={overlayConfig.subtext}
                      maxLength={54}
                      onChange={(e) => onUpdateOverlayText('subtext', e.currentTarget.value)}
                      data-overlay-input="subtext"
                    />
                  </label>
                </div>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </aside>
  );
}
