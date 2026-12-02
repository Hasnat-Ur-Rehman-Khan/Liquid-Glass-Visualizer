import { useEffect, useRef } from 'react';

interface LiveSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  getValue: () => number;
  syncVersion: number;
  formatValue: (value: number) => string;
  onLiveChange: (value: number) => void;
  onCommit?: () => void;
  disabled?: boolean;
  hint?: string;
}

/**
 * Zero-lag uncontrolled slider backed directly by mutable refs + DOM mutations.
 * Dragging performs ZERO React setState calls or re-renders.
 */
export function LiveSlider({
  id,
  label,
  min,
  max,
  step,
  getValue,
  syncVersion,
  formatValue,
  onLiveChange,
  onCommit,
  disabled = false,
  hint,
}: LiveSliderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);

  const syncDom = (val: number) => {
    const pct = ((val - min) / (max - min)) * 100;
    if (inputRef.current) {
      inputRef.current.value = String(val);
      inputRef.current.style.setProperty('--fill', `${Math.max(0, Math.min(100, pct))}%`);
    }
    if (valueRef.current) {
      valueRef.current.textContent = formatValue(val);
    }
  };

  useEffect(() => {
    syncDom(getValue());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncVersion, min, max]);

  const initial = getValue();
  const initialPct = ((initial - min) / (max - min)) * 100;

  return (
    <div className={`slider-row${disabled ? ' is-disabled' : ''}`}>
      <div className="slider-header">
        <label htmlFor={id} className="slider-label">
          {label}
          {hint ? <span className="slider-hint">{hint}</span> : null}
        </label>
        <span ref={valueRef} className="slider-value">
          {formatValue(initial)}
        </span>
      </div>
      <input
        ref={inputRef}
        id={id}
        type="range"
        className="slider-input"
        min={min}
        max={max}
        step={step}
        defaultValue={initial}
        disabled={disabled}
        style={{ ['--fill' as string]: `${Math.max(0, Math.min(100, initialPct))}%` }}
        onInput={(e) => {
          const val = parseFloat(e.currentTarget.value);
          onLiveChange(val);
          syncDom(val);
        }}
        onPointerUp={() => onCommit?.()}
        onKeyUp={() => onCommit?.()}
      />
    </div>
  );
}
