import { describe, expect, it } from 'vitest';
import { humanizeError } from './errors';

describe('humanizeError', () => {
  it('explains non-polygon imports without the internal path', () => {
    const result = humanizeError('features[0]: unsupported geometry; beta requires Polygon.');
    expect(result.summary).toMatch(/other than polygons/);
    expect(result.detail).toContain('features[0]');
  });
  it('explains invalid rings', () => {
    expect(humanizeError('features[25].points: expected valid polygon rings with holes inside the outer boundary and no intersections').summary).toMatch(/not valid/);
  });
  it('explains JSON syntax errors', () => {
    expect(humanizeError('Unexpected token \'h\', "this is" is not valid JSON').summary).toBe('The file is not valid JSON.');
  });
  it('passes unknown messages through', () => {
    expect(humanizeError('Something new').summary).toBe('Something new');
  });
});
