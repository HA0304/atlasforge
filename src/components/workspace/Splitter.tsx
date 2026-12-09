'use client';
import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import styles from './workspace.module.css';

function subscribeResize(notify: () => void) { window.addEventListener('resize', notify); return () => window.removeEventListener('resize', notify); }

interface Props {
  orientation: 'vertical' | 'horizontal';
  label: string;
  value: number;
  min: number;
  /** Evaluated at interaction time (e.g. a fraction of the viewport). */
  max: () => number;
  onChange: (value: number, persist: boolean) => void;
}

/** Drag/keyboard splitter. Dragging toward the map (left / up) grows the panel it borders. */
export function Splitter({ orientation, label, value, min, max, onChange }: Props) {
  const start = useRef<{ origin: number; initial: number } | null>(null);
  const [active, setActive] = useState(false);
  const axis = orientation === 'vertical' ? 'clientX' : 'clientY';
  // `max` reads the window, so it is sampled through an external store: SSR renders `min`, the client resumes with the real bound.
  const liveMax = useSyncExternalStore(subscribeResize, max, () => min);
  const clamp = (next: number) => Math.min(max(), Math.max(min, next));

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { origin: event[axis], initial: value };
    setActive(true);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    onChange(clamp(start.current.initial + (start.current.origin - event[axis])), false);
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    onChange(clamp(start.current.initial + (start.current.origin - event[axis])), true);
    start.current = null; setActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 64 : 16;
    const grow = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp', shrink = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === grow) { event.preventDefault(); onChange(clamp(value + step), true); }
    else if (event.key === shrink) { event.preventDefault(); onChange(clamp(value - step), true); }
    else if (event.key === 'Home') { event.preventDefault(); onChange(min, true); }
    else if (event.key === 'End') { event.preventDefault(); onChange(clamp(Number.MAX_SAFE_INTEGER), true); }
  }
  return <div role="separator" tabIndex={0} aria-orientation={orientation} aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={liveMax}
    data-active={active} className={orientation === 'vertical' ? styles.splitterV : styles.splitterH}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown} />;
}
