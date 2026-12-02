import { useCallback, useEffect, useRef, useState } from 'react';
import { CardContentOverlay } from './components/CardContentOverlay';
import { ControlDock } from './components/ControlDock';
import { TopBarPill } from './components/TopBarPill';
import { LiquidGlassEngine } from './engine/liquidGlassEngine';
import {
  CARD_OVERLAY_DEFAULTS,
  DEFAULT_OPTICS_PARAMS,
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
} from './types/optics';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<LiquidGlassEngine | null>(null);
  const paramsRef = useRef<OpticsParams>({ ...DEFAULT_OPTICS_PARAMS });
  const fpsTextRef = useRef<HTMLSpanElement>(null);
  const fpsDotRef = useRef<HTMLSpanElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  // Only discrete UI selection state lives in React — ZERO setState on pointer/drag/RAF!
  const [activeTab, setActiveTab] = useState<DockTab>('glass');
  const [shape, setShape] = useState<GlassShape>(DEFAULT_OPTICS_PARAMS.shape);
  const [activeMood, setActiveMood] = useState<MaterialMood | null>('crystal');
  const [activeLuminousMood, setActiveLuminousMood] = useState<LuminousMood | null>(null);
  const [hoverEnabled, setHoverEnabled] = useState<boolean>(DEFAULT_OPTICS_PARAMS.hoverEnabled);
  const [glowEnabled, setGlowEnabled] = useState<boolean>(DEFAULT_OPTICS_PARAMS.glowEnabled);
  const [glowMotionMode, setGlowMotionMode] = useState<GlowMotionMode>(
    DEFAULT_OPTICS_PARAMS.glowMotionMode,
  );
  const [backgroundPreset, setBackgroundPreset] = useState<BackgroundPreset>('editorial');
  const [customImageName, setCustomImageName] = useState<string | null>(null);
  const [overlayConfig, setOverlayConfig] = useState<CardOverlayConfig>({
    preset: 'none',
    ...CARD_OVERLAY_DEFAULTS.greeting,
  });
  const [syncVersion, setSyncVersion] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new LiquidGlassEngine({
      canvas,
      paramsRef,
      initialPreset: 'editorial',
      onFpsUpdate: (fps) => {
        if (fpsTextRef.current) {
          fpsTextRef.current.textContent = `${fps} FPS`;
        }
        if (fpsDotRef.current) {
          fpsDotRef.current.dataset.health = fps >= 50 ? 'good' : fps >= 30 ? 'warn' : 'low';
        }
      },
      onOverlayTransform: (x, y, halfW, halfH, currentShape) => {
        const el = overlayRef.current;
        if (!el) return;
        const isSphere = currentShape === 'marble' || currentShape === 'classic-marble';
        const isPill = currentShape === 'pill' || currentShape === 'solid-pill';
        const contentW = isSphere
          ? Math.min(halfW, halfH) * 1.85
          : isPill
            ? halfW * 2.12
            : halfW * 1.82;
        const scale = Math.max(0.68, Math.min(1.42, halfW / 212));
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%)`;
        el.style.width = `${Math.round(contentW)}px`;
        el.style.setProperty('--card-scale', scale.toFixed(3));
      },
      onError: (msg) => {
        setWebglError(msg);
      },
    });

    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleSelectShape = useCallback((nextShape: GlassShape) => {
    paramsRef.current.shape = nextShape;
    setShape(nextShape);
  }, []);

  const handleSelectMood = useCallback((moodId: MaterialMood) => {
    const mood = MATERIAL_MOODS.find((m) => m.id === moodId);
    if (!mood) return;
    Object.assign(paramsRef.current, mood.params);
    setActiveMood(moodId);
    setActiveLuminousMood(null);
    setSyncVersion((v) => v + 1);
  }, []);

  const handleSelectLuminousMood = useCallback((moodId: LuminousMood) => {
    const mood = LUMINOUS_MOODS.find((m) => m.id === moodId);
    if (!mood) return;
    Object.assign(paramsRef.current, mood.params);
    setActiveLuminousMood(moodId);
    setActiveMood(null);
    if (mood.params.shape) setShape(mood.params.shape);
    setGlowEnabled(Boolean(mood.params.glowEnabled));
    if (mood.params.glowMotionMode) setGlowMotionMode(mood.params.glowMotionMode);
    setBackgroundPreset(mood.background);
    engineRef.current?.setBackgroundPreset(mood.background);
    setSyncVersion((v) => v + 1);
  }, []);

  const handleCustomAdjust = useCallback(() => {
    setActiveMood((prev) => (prev === null ? null : null));
    setActiveLuminousMood((prev) => (prev === null ? null : null));
  }, []);

  const handleToggleHover = useCallback(() => {
    const next = !paramsRef.current.hoverEnabled;
    paramsRef.current.hoverEnabled = next;
    setHoverEnabled(next);
  }, []);

  const handleToggleGlow = useCallback(() => {
    const next = !paramsRef.current.glowEnabled;
    paramsRef.current.glowEnabled = next;
    setGlowEnabled(next);
    if (!next) {
      setActiveLuminousMood(null);
    }
  }, []);

  const handleSelectGlowMotion = useCallback((mode: GlowMotionMode) => {
    paramsRef.current.glowMotionMode = mode;
    setGlowMotionMode(mode);
  }, []);

  const handlePinGlow = useCallback((x: number, y: number) => {
    paramsRef.current.glowPinX = x;
    paramsRef.current.glowPinY = y;
    setSyncVersion((v) => v + 1);
  }, []);

  const handleSelectBackground = useCallback((preset: BackgroundPreset) => {
    setBackgroundPreset(preset);
    engineRef.current?.setBackgroundPreset(preset);
  }, []);

  const handleUploadImage = useCallback((file: File) => {
    const nextUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = nextUrl;
      setCustomImageName(file.name);
      setBackgroundPreset('custom');
      engineRef.current?.setCustomImage(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(nextUrl);
    };
    img.src = nextUrl;
  }, []);

  const handleSelectOverlayPreset = useCallback((preset: CardOverlayPreset) => {
    if (preset === 'none') {
      setOverlayConfig((prev) => ({ ...prev, preset: 'none' }));
      return;
    }
    const defaults = CARD_OVERLAY_DEFAULTS[preset];
    setOverlayConfig({ preset, ...defaults });
  }, []);

  const handleUpdateOverlayText = useCallback((field: 'headline' | 'subtext', value: string) => {
    setOverlayConfig((prev) => ({ ...prev, [field]: value }));
  }, []);

  return (
    <main className="optics-viewport">
      <canvas
        ref={canvasRef}
        className="webgl-canvas"
        aria-label="Interactive GPU Liquid Glass and Optical Refraction canvas"
      />

      <CardContentOverlay overlayRef={overlayRef} config={overlayConfig} shape={shape} />

      <TopBarPill fpsTextRef={fpsTextRef} fpsDotRef={fpsDotRef} />

      <ControlDock
        paramsRef={paramsRef}
        activeTab={activeTab}
        shape={shape}
        activeMood={activeMood}
        activeLuminousMood={activeLuminousMood}
        hoverEnabled={hoverEnabled}
        glowEnabled={glowEnabled}
        glowMotionMode={glowMotionMode}
        backgroundPreset={backgroundPreset}
        customImageName={customImageName}
        overlayConfig={overlayConfig}
        syncVersion={syncVersion}
        collapsed={dockCollapsed}
        onSelectTab={setActiveTab}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onSelectShape={handleSelectShape}
        onSelectMood={handleSelectMood}
        onSelectLuminousMood={handleSelectLuminousMood}
        onToggleHover={handleToggleHover}
        onToggleGlow={handleToggleGlow}
        onSelectGlowMotion={handleSelectGlowMotion}
        onPinGlow={handlePinGlow}
        onCustomAdjust={handleCustomAdjust}
        onSelectBackground={handleSelectBackground}
        onUploadImage={handleUploadImage}
        onSelectOverlayPreset={handleSelectOverlayPreset}
        onUpdateOverlayText={handleUpdateOverlayText}
      />

      {webglError ? (
        <div className="webgl-error-banner" role="alert">
          <strong>WebGL2 Error:</strong> {webglError}
        </div>
      ) : null}
    </main>
  );
}

export default App;
