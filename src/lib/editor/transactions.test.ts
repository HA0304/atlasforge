import { describe, expect, it } from 'vitest';
import { commitDocument, isPointInDocument } from './transactions';
import { createHistory, undoHistory, redoHistory } from './history';
import { createEmptyMapDocument } from '../map/serialization';
import type { PolygonFeature } from '../map/types';

const polygon: PolygonFeature = {
  kind: 'polygon', id: 'land', name: 'Land', fill: '#abc', stroke: '#000',
  points: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 0, y: 10}],
  geography: { entityId: 'land', role: 'continent' },
};
const current = { ...createEmptyMapDocument(), features: [polygon, {
  ...polygon, id: 'child', geography: { entityId: 'child', role: 'country' as const, parentId: 'land' },
}] };

describe('validated editor transactions', () => {
  it('rejects orphan-producing deletion before changing history', () => {
    const history = createHistory(current);
    expect(() => commitDocument(current, {...current, features: current.features.slice(1)}, history)).toThrow(/parent/);
    expect(history).toEqual(createHistory(current));
  });
  it('rejects out-of-world and nonfinite placements', () => {
    for (const point of [{x:-1,y:0},{x:0,y:Infinity},{x:1001,y:2}]) {
      expect(isPointInDocument(point,current)).toBe(false);
      expect(() => commitDocument(current, {...current, features: [...current.features, {
        kind:'label', id:'bad', text:'bad', position:point, fontSize:20, color:'#000',
      }]})).toThrow();
    }
    expect(isPointInDocument({x:1000,y:1000},current)).toBe(true);
  });
  it('makes import one undoable action and suppresses no-op history entries', () => {
    const imported = createEmptyMapDocument('Imported');
    const history = commitDocument(current,imported);
    expect(history.past).toHaveLength(1);
    expect(undoHistory(history).present).toEqual(current);
    expect(redoHistory(undoHistory(history)).present).toEqual(imported);
    expect(commitDocument(imported,{...imported},history)).toBe(history);
  });
});
