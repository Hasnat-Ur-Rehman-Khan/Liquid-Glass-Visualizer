import type { RefObject } from 'react';
import type { CardOverlayConfig, GlassShape } from '../types/optics';

interface CardContentOverlayProps {
  overlayRef: RefObject<HTMLDivElement | null>;
  config: CardOverlayConfig;
  shape: GlassShape;
}

/**
 * Floating UI typography preview sitting cleanly on top of the WebGL glass card.
 * Always pointer-events: none and positioned directly via DOM ref transform: translate3d(...)
 * from the WebGL2 render loop — ZERO React re-renders during dragging or animation frames.
 */
export function CardContentOverlay({ overlayRef, config, shape }: CardContentOverlayProps) {
  const isHidden = config.preset === 'none';
  const isPillShape = shape === 'pill' || shape === 'solid-pill';
  const isSphereShape = shape === 'marble' || shape === 'classic-marble';
  const layoutClass =
    config.preset === 'pill' || isPillShape
      ? 'is-pill-layout'
      : config.preset === 'metric'
        ? 'is-metric-layout'
        : isSphereShape
          ? 'is-sphere-layout'
          : 'is-card-layout';

  return (
    <div
      ref={overlayRef}
      className={`card-overlay ${layoutClass}${isHidden ? ' is-hidden' : ''}`}
      aria-hidden={isHidden}
      data-overlay-preset={config.preset}
    >
      {config.preset === 'pill' || isPillShape ? (
        <div className="overlay-pill-inner">
          <span className="overlay-live-dot" aria-hidden="true" />
          <div className="overlay-pill-text">
            <span className="overlay-headline">{config.headline}</span>
            {config.subtext ? <span className="overlay-subtext">{config.subtext}</span> : null}
          </div>
        </div>
      ) : (
        <div className="overlay-card-inner">
          {config.eyebrow ? <div className="overlay-eyebrow">{config.eyebrow}</div> : null}
          <div className="overlay-headline">{config.headline}</div>
          {config.subtext ? <div className="overlay-subtext">{config.subtext}</div> : null}
        </div>
      )}
    </div>
  );
}
