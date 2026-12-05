import { pointInPolygon } from "../geometry/polygons";
import type { Point, PolygonFeature } from "../map/types";
import { createSeededRandom } from "./noise";

export interface TerrainPeak {
  x: number;
  y: number;
  width: number;
  height: number;
  snow: boolean;
}

export interface TerrainRelief {
  clipId: string;
  clipPath: string;
  ridges: Point[][];
  peaks: TerrainPeak[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function ringPath(points: Point[]): string {
  if (points.length === 0) {
    return "";
  }
  return `${points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
    )
    .join(" ")} Z`;
}

function isOnLand(feature: PolygonFeature, point: Point): boolean {
  return (
    pointInPolygon(point, feature.points) &&
    !(feature.holes ?? []).some((hole) => pointInPolygon(point, hole))
  );
}

export function createTerrainRelief(
  feature: PolygonFeature,
  width: number,
  height: number,
): TerrainRelief {
  const clipId = `terrain-${hashString(feature.id).toString(36)}`;
  const clipPath = [feature.points, ...(feature.holes ?? [])]
    .map(ringPath)
    .join(" ");
  const bounds = feature.points.reduce(
    (result, point) => ({
      minX: Math.min(result.minX, point.x),
      minY: Math.min(result.minY, point.y),
      maxX: Math.max(result.maxX, point.x),
      maxY: Math.max(result.maxY, point.y),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    },
  );
  const center = feature.points.reduce(
    (result, point) => ({ x: result.x + point.x, y: result.y + point.y }),
    { x: 0, y: 0 },
  );
  center.x /= feature.points.length;
  center.y /= feature.points.length;

  const random = createSeededRandom(hashString(feature.geography?.entityId ?? feature.id));
  const diagonal = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  const angle = (random.next() - 0.5) * 0.55;
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  const normal = { x: -direction.y, y: direction.x };
  const rangeLength = diagonal * 0.76;
  const rangeOffset = Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.11;
  const mountainScale = Math.min(width, height);
  const peaks: TerrainPeak[] = [];
  const ridges: Point[][] = [];

  for (let range = 0; range < 2; range += 1) {
    const side = range === 0 ? -1 : 1;
    const path: Point[] = [];
    const phase = random.next() * Math.PI * 2;
    const peakCount = feature.geography?.role === "island" ? 9 : 26;
    for (let index = 0; index < peakCount; index += 1) {
      const progress = (index + 0.5) / peakCount;
      const along = (progress - 0.5) * rangeLength;
      const wave =
        Math.sin(progress * Math.PI * 3 + phase) * rangeOffset * 0.6 +
        (random.next() - 0.5) * rangeOffset * 0.55;
      const point = {
        x: center.x + direction.x * along + normal.x * (side * rangeOffset + wave),
        y: center.y + direction.y * along + normal.y * (side * rangeOffset + wave),
      };
      if (!isOnLand(feature, point)) {
        continue;
      }

      path.push(point);
      peaks.push({
        x: point.x + (random.next() - 0.5) * mountainScale * 0.012,
        y: point.y + (random.next() - 0.5) * mountainScale * 0.012,
        width: mountainScale * (0.008 + random.next() * 0.006),
        height: mountainScale * (0.018 + random.next() * 0.018),
        snow: random.next() > 0.42,
      });
    }
    if (path.length > 1) {
      ridges.push(path);
    }
  }

  return { clipId, clipPath, ridges, peaks };
}

export function serializeTerrainRelief(
  feature: PolygonFeature,
  width: number,
  height: number,
): string {
  const relief = createTerrainRelief(feature, width, height);
  const ridgePaths = relief.ridges
    .map(
      (ridge) =>
        `<path d="${ridge
          .map(
            (point, index) =>
              `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
          )
          .join(" ")}" fill="none" stroke="#847557" stroke-opacity=".62" stroke-width="1.7" stroke-dasharray="2 3" stroke-linecap="round"/>`,
    )
    .join("");
  const peaks = relief.peaks
    .map((peak) => {
      const left = peak.x - peak.width / 2;
      const right = peak.x + peak.width / 2;
      const base = peak.y + peak.height * 0.35;
      const top = peak.y - peak.height * 0.65;
      const snow = peak.snow
        ? `<path d="M ${peak.x.toFixed(2)} ${top.toFixed(2)} L ${(peak.x - peak.width * 0.16).toFixed(2)} ${(peak.y - peak.height * 0.16).toFixed(2)} L ${(peak.x + peak.width * 0.2).toFixed(2)} ${(peak.y - peak.height * 0.08).toFixed(2)} Z" fill="#f3edda" fill-opacity=".92" stroke="none"/>`
        : "";
      return `<path d="M ${peak.x.toFixed(2)} ${top.toFixed(2)} L ${left.toFixed(2)} ${base.toFixed(2)} L ${right.toFixed(2)} ${base.toFixed(2)} Z" fill="#b5a783" fill-opacity=".82" stroke="#716449" stroke-opacity=".78" stroke-width="1.1" stroke-linejoin="round"/>${snow}`;
    })
    .join("");

  return `<defs><clipPath id="${relief.clipId}"><path d="${relief.clipPath}" clip-rule="evenodd"/></clipPath></defs><g clip-path="url(#${relief.clipId})" pointer-events="none">${ridgePaths}${peaks}</g>`;
}
