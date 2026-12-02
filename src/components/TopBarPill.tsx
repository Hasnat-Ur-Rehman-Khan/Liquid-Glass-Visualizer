import type { RefObject } from 'react';

interface TopBarPillProps {
  fpsTextRef: RefObject<HTMLSpanElement | null>;
  fpsDotRef: RefObject<HTMLSpanElement | null>;
}

/**
 * Compact top-left translucent HUD pill.
 * The live FPS readout is updated every 250ms directly via DOM refs — zero React re-renders.
 */
export function TopBarPill({ fpsTextRef, fpsDotRef }: TopBarPillProps) {
  return (
    <header className="top-pill" aria-label="Aether Optics status">
      <div className="top-pill-main">
        <span className="brand-mark" aria-hidden="true" />
        <h1 className="brand-title">Aether Optics Prototype</h1>
        <div className="fps-badge" title="Live WebGL2 frame rate">
          <span ref={fpsDotRef} className="fps-dot" aria-hidden="true" />
          <span ref={fpsTextRef} className="fps-value">
            60 FPS
          </span>
        </div>
      </div>
      <p className="top-pill-hint">Drag glass across canvas · Hover for light</p>
    </header>
  );
}
