import { describe, expect, it } from 'vitest';
import { revealBounds } from './viewportReveal';

const size = { width: 800, height: 600 };
describe('revealBounds', () => {
  it('returns the same viewport when the bounds are already visible', () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    expect(revealBounds(viewport, size, { x: 100, y: 100, width: 50, height: 50 })).toBe(viewport);
  });
  it('centres off-screen bounds without changing scale when they fit', () => {
    const result = revealBounds({ x: 0, y: 0, scale: 1 }, size, { x: 1000, y: 900, width: 100, height: 100 });
    expect(result.scale).toBe(1);
    expect(result.x + 1050 * result.scale).toBeCloseTo(400);
    expect(result.y + 950 * result.scale).toBeCloseTo(300);
  });
  it('zooms out only when the bounds exceed the available area', () => {
    const result = revealBounds({ x: 0, y: 0, scale: 1 }, size, { x: 0, y: 0, width: 4000, height: 100 });
    expect(result.scale).toBeLessThan(1);
    expect(4000 * result.scale).toBeLessThanOrEqual(size.width - 96 + 1e-6);
  });
  it('ignores an unmeasured viewport', () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    expect(revealBounds(viewport, { width: 0, height: 0 }, { x: 5, y: 5, width: 1, height: 1 })).toBe(viewport);
  });
});

import { revealBoundsInInsets, withInsets, NO_INSETS } from './viewportReveal';
describe('insets (floating panels)', () => {
  const insets = { left: 100, top: 60, right: 300, bottom: 40 };
  it('is identical to revealBounds with no insets', () => {
    const b = { x: 1000, y: 900, width: 100, height: 100 };
    expect(revealBoundsInInsets({ x: 0, y: 0, scale: 1 }, size, b, NO_INSETS)).toEqual(revealBounds({ x: 0, y: 0, scale: 1 }, size, b));
  });
  it('treats bounds under a panel as hidden and centres them in the unobscured area', () => {
    const result = revealBoundsInInsets({ x: 0, y: 0, scale: 1 }, size, { x: 600, y: 250, width: 50, height: 50 }, insets);
    expect(result.x + 625 * result.scale).toBeCloseTo(100 + (800 - 400) / 2);
    expect(result.y + 275 * result.scale).toBeCloseTo(60 + (600 - 100) / 2);
  });
  it('fits a map inside the unobscured rectangle', () => {
    const r = withInsets(size, insets, visible => ({ scale: 1, x: visible.width / 2, y: visible.height / 2 }));
    expect(r.x).toBe(100 + 200);
    expect(r.y).toBe(60 + 250);
  });
});
