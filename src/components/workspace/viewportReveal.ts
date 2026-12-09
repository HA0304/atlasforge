import type { Size, Viewport } from '@/lib/geometry/transforms';

export interface WorldBounds { x: number; y: number; width: number; height: number }

/**
 * Returns a viewport in which `bounds` is visible. If it already is (inside `padding` screen px)
 * the same object is returned so callers can skip a state update. Zooms out only when the bounds
 * do not fit; never zooms in.
 */
export function revealBounds(viewport: Viewport, size: Size, bounds: WorldBounds, padding = 48): Viewport {
  if (size.width <= 0 || size.height <= 0) return viewport;
  const left = bounds.x * viewport.scale + viewport.x, top = bounds.y * viewport.scale + viewport.y;
  const right = left + bounds.width * viewport.scale, bottom = top + bounds.height * viewport.scale;
  const inside = left >= padding && top >= padding && right <= size.width - padding && bottom <= size.height - padding;
  if (inside) return viewport;
  const availableW = Math.max(1, size.width - padding * 2), availableH = Math.max(1, size.height - padding * 2);
  let scale = viewport.scale;
  if (bounds.width * scale > availableW || bounds.height * scale > availableH) {
    scale = Math.min(availableW / Math.max(bounds.width, 1e-9), availableH / Math.max(bounds.height, 1e-9));
  }
  const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
  return { scale, x: size.width / 2 - cx * scale, y: size.height / 2 - cy * scale };
}
