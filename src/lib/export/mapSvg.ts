import type { FeatureV2 } from '../map/v2';
import { visibleFeatures } from "../map/layers";
import { safePaint } from "../map/styles";
import type { LabelFeature, MapDocument, PolygonFeature, Point } from "../map/types";
import { smoothPolygonRings } from "../generation/smoothing";
import { serializeTerrainRelief } from "../generation/terrain";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function ringPath(points: Point[]): string {
  if (points.length < 3) {
    return "";
  }
  return `${points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
    )
    .join(" ")} Z`;
}

function polygonMarkup(feature: PolygonFeature, native?:FeatureV2): string {
  const d = [feature.points, ...(feature.holes ?? [])].map(ringPath).join(" ");
  const isLandmass =
    feature.geography?.role === "continent" ||
    feature.geography?.role === "island";
  const isCountry = feature.geography?.role === "country";
  const fill = isLandmass && !native ? "url(#atlas-land-gradient)" : escapeXml(safePaint(feature.fill));
  const stroke = native ? escapeXml(safePaint(feature.stroke)) : isCountry ? "#877852" : isLandmass ? "none" : "#6e6449";
  const filter = isLandmass ? ` filter="url(#atlas-land-shadow)"` : "";
  return `<path d="${d}" fill="${fill}" fill-opacity="${isCountry ? 0.24 : 1}" fill-rule="evenodd" stroke="${stroke}" stroke-opacity="${isCountry ? 0.72 : 1}" stroke-width="${isCountry || native ? 1.15 : 0}" stroke-linejoin="round"${filter}/>${isLandmass && !native ? `<path d="${d}" fill="url(#atlas-land-grain)" fill-opacity=".25" fill-rule="evenodd"/>` : ""}`;
}

function coastlineMarkup(
  feature: PolygonFeature,
  width: number,
  height: number,
): string {
  if (
    feature.geography?.role !== "continent" &&
    feature.geography?.role !== "island"
  ) {
    return "";
  }
  const smoothed = smoothPolygonRings(
    feature.points,
    feature.holes ?? [],
    feature.geography.coastlineComplexity ?? 3,
    width,
    height,
  );
  const d = [smoothed.points, ...smoothed.holes].map(ringPath).join(" ");
  return `<path d="${d}" fill="none" stroke="${escapeXml(safePaint(feature.stroke))}" stroke-width="2" stroke-linejoin="round"/>`;
}

function labelMarkup(feature: LabelFeature, native?:FeatureV2): string {
  if(native?.kind==='settlement')return `<g data-settlement-kind="${native.settlementKind}"><circle cx="${feature.position.x}" cy="${feature.position.y}" r="${native.radius}" fill="${escapeXml(safePaint(feature.color))}" stroke="#fff"/><text x="${feature.position.x}" y="${feature.position.y-native.radius-7}" fill="${escapeXml(safePaint(feature.color))}" font-size="${Math.max(12,native.radius*2)}" text-anchor="middle">${escapeXml(feature.text)}</text></g>`;
  return `<text x="${feature.position.x.toFixed(2)}" y="${feature.position.y.toFixed(2)}" fill="${escapeXml(safePaint(feature.color))}" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="${feature.fontSize}" letter-spacing=".35" paint-order="stroke" stroke="#e9ddbd" stroke-opacity=".72" stroke-width="2.2" stroke-linejoin="round" text-anchor="middle" dominant-baseline="middle">${escapeXml(feature.text)}</text>`;
}

export function serializeMapToSvg(document: MapDocument): string {
  const artwork = visibleFeatures(document);
  const polygons = artwork.filter(
    (feature): feature is PolygonFeature => feature.kind === "polygon",
  );
  const isGeographicMap = !document.sourceV2?.dataset && polygons.some(
    (feature) =>
      feature.geography?.role === "continent" ||
      feature.geography?.role === "island",
  );
  const source = new Map(document.sourceV2?.features.map(f => [f.id, f]));
  const destination = document.sourceV2?.layers.find(layer => layer.visible && !layer.locked)?.id;
  const groups = document.sourceV2?.layers.map(layer => artwork.filter(f => (source.get(f.id)?.layerId ?? destination) === layer.id)) ?? [artwork];
  const content = groups.map(group => {
    const polygons = group.filter((f): f is PolygonFeature => f.kind === 'polygon');
    const labels = group.filter((f): f is LabelFeature => f.kind === 'label');
    return polygons.map(f=>polygonMarkup(f,source.get(f.id))).join('') + polygons.filter(f => !document.sourceV2?.dataset && (f.geography?.role === 'continent' || f.geography?.role === 'island'))
      .map(f => serializeTerrainRelief(f, document.width, document.height)).join('') +
      (document.sourceV2?.dataset ? '' : polygons.map(f => coastlineMarkup(f, document.width, document.height)).join('')) + labels.map(f=>labelMarkup(f,source.get(f.id))).join('');
  }).join('');
  const mapBackground = isGeographicMap ? "#68aaa7" : "#F7F5EF";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${document.width}" height="${document.height}" viewBox="0 0 ${document.width} ${document.height}"><defs><linearGradient id="atlas-land-gradient" x1="0" y1="0" x2=".9" y2="1"><stop offset="0%" stop-color="#d7c58c"/><stop offset="48%" stop-color="#bec17a"/><stop offset="100%" stop-color="#8da969"/></linearGradient><pattern id="atlas-ocean-current" width="120" height="88" patternUnits="userSpaceOnUse"><path d="M 0 18 C 18 10 34 27 54 18 S 91 10 120 18 M -20 56 C 2 47 21 64 44 56 S 82 48 104 56 S 129 62 146 55" fill="none" stroke="#d3ece0" stroke-opacity=".22" stroke-width="1.4"/><circle cx="19" cy="38" r="1.4" fill="#e1efe0" fill-opacity=".3"/><circle cx="92" cy="75" r="1" fill="#e1efe0" fill-opacity=".26"/></pattern><pattern id="atlas-land-grain" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="5" cy="8" r="1.2" fill="#706743" fill-opacity=".32"/><circle cx="21" cy="18" r="1" fill="#f3e0a9" fill-opacity=".44"/><path d="M 11 26 Q 15 22 19 25" fill="none" stroke="#7d8150" stroke-opacity=".22" stroke-width=".8"/></pattern><filter id="atlas-land-shadow" x="-20%" y="-20%" width="150%" height="160%"><feDropShadow dx="2" dy="4" stdDeviation="4" flood-color="#334e48" flood-opacity=".38"/></filter></defs><rect width="100%" height="100%" fill="${mapBackground}"/>${isGeographicMap ? `<rect width="100%" height="100%" fill="url(#atlas-ocean-current)"/>` : ""}${content}</svg>`;
}
