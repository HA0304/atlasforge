import type { FeatureV2 } from '../map/v2';
import type { Point } from '../map/types';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type Bounds = [number, number, number, number];
export type Dataset = {
  version: 1; crs: 'OGC:CRS84'; bounds: Bounds;
  features: { id: string; sourceId: string | number | null; properties: { [key: string]: JsonValue } | null }[];
};
export function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key))) throw new Error('Invalid or unknown object field.');
  return value as Record<string, unknown>;
}
export function jsonValue(value: unknown, depth = 0): JsonValue {
  if (depth > 16) throw new Error('Properties exceed maximum depth.');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(item => jsonValue(item, depth + 1));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [key, item] of Object.entries(value)) {
      if (new TextEncoder().encode(key).length > 16384 || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Unsafe property key.');
      jsonValue(item, depth + 1);
    }
    return value as { [key: string]: JsonValue };
  }
  throw new Error('Properties must contain finite plain JSON.');
}
export function bounds(value: unknown): Bounds {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(n => typeof n === 'number' && Number.isFinite(n)) ||
      value[0] < -180 || value[2] > 180 || value[1] < -90 || value[3] > 90 || value[0] >= value[2] || value[1] >= value[3]) {
    throw new Error('Invalid CRS84 bounds; expected west,south,east,north in degrees.');
  }
  return value as Bounds;
}
export function scaleFor(box: Bounds, width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 96 || height <= 96) throw new Error('Dataset dimensions must exceed 96 document units.');
  return Math.min((width - 96) / (box[2] - box[0]), (height - 96) / (box[3] - box[1]));
}
export function toDocument(lon: number, lat: number, box: Bounds, width = 1200, height = 800): Point {
  const scale = scaleFor(box, width, height);
  return { x: 48 + (lon - box[0]) * scale, y: 48 + (box[3] - lat) * scale };
}
export function toGeographic(point: Point, box: Bounds, width: number, height: number): [number, number] {
  const scale = scaleFor(box, width, height);
  return [(point.x - 48) / scale + box[0], box[3] - (point.y - 48) / scale];
}
export function validateDataset(value: unknown, features: FeatureV2[], width: number, height: number): Dataset {
  const d = object(value, ['version', 'crs', 'bounds', 'features']);
  if (d.version !== 1 || d.crs !== 'OGC:CRS84' || !Array.isArray(d.features) || d.features.length !== features.length) throw new Error('Invalid dataset metadata.');
  const box = bounds(d.bounds);
  scaleFor(box, width, height);
  const ids = new Set<string>(), sourceIds = new Set<string>();
  const metadata = d.features.map(value => {
    const f = object(value, ['id', 'sourceId', 'properties']);
    if (typeof f.id !== 'string' || !f.id || ids.has(f.id) ||
        !(f.sourceId === null || (typeof f.sourceId === 'string' && f.sourceId.trim()) || (typeof f.sourceId === 'number' && Number.isSafeInteger(f.sourceId)))) throw new Error('Invalid dataset feature identity.');
    const sourceKey = JSON.stringify(f.sourceId ?? f.id);
    if (sourceIds.has(sourceKey)) throw new Error('Duplicate source identity.');
    ids.add(f.id); sourceIds.add(sourceKey);
    if (f.properties !== null && (!f.properties || typeof f.properties !== 'object' || Array.isArray(f.properties))) throw new Error('Properties must be object or null.');
    jsonValue(f.properties);
    return { id: f.id, sourceId: f.sourceId as string | number | null, properties: f.properties as Dataset['features'][number]['properties'] };
  });
  for (const feature of features) {
    if (!ids.has(feature.id) || feature.kind !== 'polygon') throw new Error('Dataset supports matching polygon features only.');
    for (const ring of [feature.points, ...(feature.holes ?? [])]) {
      const coords = ring.map(point => toGeographic(point, box, width, height));
      if (coords.some(([lon, lat]) => lon < -180 - 1e-9 || lon > 180 + 1e-9 || lat < -90 - 1e-9 || lat > 90 + 1e-9) ||
          coords.some(([lon], i) => Math.abs(lon - coords[(i + 1) % coords.length][0]) > 180)) throw new Error('Geographic coordinate or antimeridian limit exceeded.');
    }
  }
  return { version: 1, crs: 'OGC:CRS84', bounds: box, features: metadata };
}
