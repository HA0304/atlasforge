import { describe, expect, it } from 'vitest';
import { hasSelfIntersections } from './polygons';
import { createSeededRandom } from '../generation/noise';
import type { Point } from '../map/types';

// Frozen exhaustive oracle from before the optimization. No sorting, edge bounds,
// pruning or imports of the optimized implementation's private helpers.
function exhaustive(points: Point[]): boolean {
  const orient = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const between = (a: Point, b: Point, c: Point) =>
    c.x >= Math.min(a.x, b.x) - 1e-8 && c.x <= Math.max(a.x, b.x) + 1e-8 &&
    c.y >= Math.min(a.y, b.y) - 1e-8 && c.y <= Math.max(a.y, b.y) + 1e-8;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const nextI = (i + 1) % points.length, nextJ = (j + 1) % points.length;
      if (nextI === j || nextJ === i) continue;
      const a = points[i], b = points[nextI], c = points[j], d = points[nextJ];
      const first = orient(a, b, c), second = orient(a, b, d);
      const third = orient(c, d, a), fourth = orient(c, d, b);
      if ((Math.abs(first) <= 1e-8 && between(a, b, c)) ||
          (Math.abs(second) <= 1e-8 && between(a, b, d)) ||
          (Math.abs(third) <= 1e-8 && between(c, d, a)) ||
          (Math.abs(fourth) <= 1e-8 && between(c, d, b)) ||
          ((first > 0) !== (second > 0) && (third > 0) !== (fourth > 0))) return true;
    }
  }
  return false;
}
function densify(points: Point[], count = 12): Point[] {
  return points.flatMap((start, i) => {
    const end = points[(i + 1) % points.length];
    return Array.from({ length: count }, (_, step) => ({
      x: start.x + (end.x - start.x) * step / count,
      y: start.y + (end.y - start.y) * step / count,
    }));
  });
}
const fixtures = [
  { name: 'axis-aligned valid ring', points: [{x:0,y:0},{x:100,y:0},{x:100,y:80},{x:0,y:80}] },
  { name: 'crossing', points: [{x:0,y:0},{x:100,y:80},{x:0,y:80},{x:100,y:0}] },
  { name: 'collinear overlap', points: [{x:0,y:0},{x:80,y:0},{x:20,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}] },
  { name: 'nonadjacent endpoint touch', points: [{x:0,y:0},{x:40,y:0},{x:40,y:40},{x:0,y:40},{x:0,y:0},{x:-40,y:0},{x:-40,y:-40},{x:0,y:-40}] },
  { name: 'epsilon-separated edges', points: [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:5,y:10},{x:5,y:1e-9},{x:4,y:1e-9},{x:4,y:10},{x:0,y:10}] },
];
describe('self-intersection optimization equivalence', () => {
  it.each(fixtures)('preserves $name without mutating vertices', ({points}) => {
    const ring = densify(points);
    const before = ring.map(point => ({...point}));
    ring.forEach(Object.freeze); Object.freeze(ring);
    expect(hasSelfIntersections(ring)).toBe(exhaustive(ring));
    expect(ring).toEqual(before);
  });
  it('agrees with the exhaustive oracle for seeded rings around the sweep threshold and epsilon', () => {
    const random = createSeededRandom(90210);
    for (const size of [0, 2, 3, 7, 31, 32, 33, 128]) {
      for (const scale of [1e-9, 1e-4, 1, 1200, 1e8]) {
        for (let sample = 0; sample < 8; sample += 1) {
          const ring = Array.from({length:size}, (_, i) => {
            const angle = i * 2 * Math.PI / Math.max(size, 1);
            const radius = scale * (0.5 + random.next());
            return {x:Math.cos(angle)*radius, y:Math.sin(angle)*radius};
          });
          expect(hasSelfIntersections(ring)).toBe(exhaustive(ring));
          const crossed = ring.map(point => ({...point}));
          if (size > 3) [crossed[1], crossed[Math.floor(size/2)]] = [crossed[Math.floor(size/2)], crossed[1]];
          expect(hasSelfIntersections(crossed)).toBe(exhaustive(crossed));
        }
      }
    }
  });
  it('retains the exhaustive behavior for extreme and nonfinite input', () => {
    for (const x of [Infinity, NaN, 1e200, -1e200]) {
      const ring = densify(fixtures[0].points);
      ring[20] = {x,y:0};
      expect(hasSelfIntersections(ring)).toBe(exhaustive(ring));
    }
  });
});
