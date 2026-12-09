import type { FeatureV2 } from '@/lib/map/v2';
import type { WorldBounds } from './viewportReveal';

export function featureBounds(feature: FeatureV2): WorldBounds {
  if (feature.kind === 'polygon') {
    const xs = feature.points.map(p => p.x), ys = feature.points.map(p => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  if (feature.kind === 'settlement') {
    const r = feature.radius + 6;
    return { x: feature.position.x - r, y: feature.position.y - r, width: r * 2, height: r * 2 };
  }
  const half = feature.text.length * feature.fontSize * 0.3;
  return { x: feature.position.x - half, y: feature.position.y - feature.fontSize, width: half * 2, height: feature.fontSize * 2 };
}

export function featureLabel(feature: FeatureV2): string {
  return feature.kind === 'label' ? feature.text : feature.name;
}
