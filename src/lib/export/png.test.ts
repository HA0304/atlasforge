import { expect, it } from 'vitest';
import { pngDimensions } from './png';
it('checks PNG scaling, fractional bounds and allocation limits before browser allocation', () => {
  expect(pngDimensions(1200, 800, 2)).toEqual({ width: 2400, height: 1600 });
  expect(pngDimensions(1.1, 2.1)).toEqual({ width: 2, height: 3 });
  for (const args of [[8192, 8192, 1], [1200, 800, Infinity], [0, 1, 1], [10, 10, 3]]) expect(() => pngDimensions(...args as [number, number, number])).toThrow();
});
