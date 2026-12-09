import { expect, it } from 'vitest';
import { sampleMap } from '../map/sampleMap';
import { blankDocument } from '../editor/workspace';
import { parsePortable, workspaceStorageKey } from './portable';
it('preserves v1 recovery and isolates private, studio and sandbox storage', async () => {
  const restored = await parsePortable(JSON.stringify(sampleMap));
  expect(restored.features.map(f => f.id)).toEqual(sampleMap.features.map(f => f.id));
  expect(await parsePortable(JSON.stringify(blankDocument('studio')))).toEqual(blankDocument('studio'));
  expect(workspaceStorageKey('sandbox')).toBe('atlasforge-map-document');
  expect(new Set([workspaceStorageKey('studio'), workspaceStorageKey('sandbox'), workspaceStorageKey('studio', 'a'), workspaceStorageKey('studio', 'b')]).size).toBe(4);
  await expect(parsePortable('{')).rejects.toThrow();
});
