import type { PromptToMapSpec } from "../ai/mapSpec";
import { serializeMapToSvg } from "../export/mapSvg";
import type { Point, PolygonFeature } from "../map/types";
import { MAP_DOCUMENT_VERSION } from "../map/types";
import type { TerrainResolution } from "../map/types";
import { validateMapDocument } from "../map/serialization";
import { connectedLandComponents, partitionLandComponent } from "./partition";
import {
  extractLandComponentBoundaryRings,
  extractCompleteMaskPolygons,
  groupCoastlineRings,
} from "./coastlines";
import type { LandMask } from "./mask";
import { createSeededRandom } from "./noise";
import { generateHeightfield } from "./heightfield";

const DEFAULT_RESOLUTION: TerrainResolution = 256;

export interface GeneratedGeography {
  map: ReturnType<typeof validateMapDocument>;
  svg: string;
  ringCount: number;
  runtimeMs: number;
}

export interface GenerationProgress {
  progress: number;
  stage: string;
}

export interface GenerationOptions {
  resolution?: TerrainResolution;
  onProgress?: (progress: GenerationProgress) => void;
}

const COUNTRY_COLORS = [
  "#C2D3AA",
  "#D3D9AF",
  "#BED1B0",
  "#D8D5AA",
  "#B7CFA9",
  "#CCD7B9",
  "#D6D0A7",
  "#BFD6C2",
];

function centroid(points: Point[]): Point {
  const total = points.reduce(
    (result, point) => ({
      x: result.x + point.x,
      y: result.y + point.y,
    }),
    { x: 0, y: 0 },
  );
  return {
    x: total.x / points.length,
    y: total.y / points.length,
  };
}

function landCellCenter(
  mask: LandMask,
  worldWidth: number,
  worldHeight: number,
): Point | null {
  let totalX = 0;
  let totalY = 0;
  let count = 0;
  for (let index = 0; index < mask.cells.length; index += 1) {
    if (!mask.cells[index]) {
      continue;
    }
    const row = Math.floor(index / mask.width);
    const column = index % mask.width;
    totalX += (column + 0.5) * (worldWidth / mask.width);
    totalY += (row + 0.5) * (worldHeight / mask.height);
    count += 1;
  }
  if (count === 0) {
    return null;
  }
  const center = { x: totalX / count, y: totalY / count };
  let best = center;
  let distance = Infinity;
  for (let index = 0; index < mask.cells.length; index += 1) {
    if (!mask.cells[index]) continue;
    const point = {
      x: ((index % mask.width) + 0.5) * worldWidth / mask.width,
      y: (Math.floor(index / mask.width) + 0.5) * worldHeight / mask.height,
    };
    const nextDistance = (point.x - center.x) ** 2 + (point.y - center.y) ** 2;
    if (nextDistance < distance) { best = point; distance = nextDistance; }
  }
  return best;
}

function generatedRegionName(seed: number, index: number): string {
  const random = createSeededRandom((seed + (index + 1) * 104_729) >>> 0);
  const beginnings = [
    "Ael",
    "Avar",
    "Bel",
    "Caer",
    "Dara",
    "Eld",
    "Ery",
    "Fara",
    "Galen",
    "Ily",
    "Kara",
    "Lora",
    "Mera",
    "Nara",
    "Oryn",
    "Qara",
    "Sera",
    "Thal",
    "Vael",
    "Yara",
  ];
  const middles = [
    "bar",
    "dor",
    "eth",
    "fell",
    "gard",
    "lan",
    "mere",
    "nor",
    "rien",
    "roth",
    "var",
    "wyn",
  ];
  const endings = [
    "a",
    "en",
    "ia",
    "is",
    "ora",
    "reach",
    "ria",
    "vale",
    "wen",
    "wyn",
  ];
  return `${beginnings[Math.floor(random.next() * beginnings.length)]}${
    middles[Math.floor(random.next() * middles.length)]
  }${endings[Math.floor(random.next() * endings.length)]}`;
}

function distributeRegions(
  components: ReturnType<typeof connectedLandComponents>,
  count: number,
): number[] {
  if (components.length === 0) {
    return [];
  }
  const total = Math.max(count, components.length);
  const result = components.map(() => 1);
  const remaining = total - components.length;
  const areaTotal = components.reduce((sum, component) => sum + component.area, 0);
  const remainders = components.map((component, index) => {
    const proportional = (remaining * component.area) / areaTotal;
    const whole = Math.floor(proportional);
    result[index] += whole;
    return { index, fraction: proportional - whole };
  });
  let assigned = result.reduce((sum, amount) => sum + amount, 0);
  remainders
    .sort((left, right) => right.fraction - left.fraction)
    .slice(0, total - assigned)
    .forEach(({ index }) => {
      result[index] += 1;
    });
  assigned = result.reduce((sum, amount) => sum + amount, 0);
  while (assigned < total) {
    const largest = components.reduce(
      (best, component, index) =>
        component.area / result[index] >
        components[best].area / result[best]
          ? index
          : best,
      0,
    );
    result[largest] += 1;
    assigned += 1;
  }
  return result;
}

function toPolygon(
  id: string,
  name: string,
  points: Point[],
  fill: string,
  geography: NonNullable<PolygonFeature["geography"]>,
  holes: Point[][] = [],
  stroke = "#657F61",
): PolygonFeature {
  return {
    kind: "polygon",
    id,
    name,
    points,
    ...(holes.length > 0 ? { holes } : {}),
    fill,
    stroke,
    geography,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 32_766;
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    chunks.push(btoa(String.fromCharCode(...chunk)));
  }
  return chunks.join("");
}

function majorComponentCount(spec: PromptToMapSpec): number {
  if (spec.preset === "large-island") {
    return 1;
  }
  if (spec.preset === "archipelago") {
    return Math.max(1, Math.ceil(spec.continentCount / 3));
  }
  return spec.continentCount;
}

export function generateGeography(
  spec: PromptToMapSpec,
  width = 1200,
  height = 800,
  options: GenerationOptions = {},
): GeneratedGeography {
  const started = performance.now();
  const resolution = options.resolution ?? spec.resolution ?? DEFAULT_RESOLUTION;
  options.onProgress?.({ progress: 0.05, stage: "Building terrain heightfield" });
  const terrain = generateHeightfield(
    spec,
    resolution,
    resolution,
    (fraction) =>
      options.onProgress?.({
        progress: 0.05 + fraction * 0.3,
        stage: "Building terrain heightfield",
      }),
  );
  const mask: LandMask = {
    width: terrain.width,
    height: terrain.height,
    cells: terrain.landMask,
  };
  options.onProgress?.({ progress: 0.38, stage: "Extracting landmasses" });
  const components = connectedLandComponents(mask);
  const majorCount = majorComponentCount(spec);
  const continents = components.slice(0, majorCount);
  const islands = components.slice(majorCount);
  const regionCounts = distributeRegions(continents, spec.regions);
  const landFeatures: PolygonFeature[] = [];
  const countryFeatures: PolygonFeature[] = [];
  const countryAnchors: Point[] = [];
  const continentIds = new Map<number, string>();
  let nextRegionIndex = 0;
  const componentPolygons = components.map((component) =>
    groupCoastlineRings(
      extractLandComponentBoundaryRings(component, width, height),
    ).sort((left, right) => right.outer.area - left.outer.area),
  );

  options.onProgress?.({ progress: 0.58, stage: "Partitioning countries" });
  continents.forEach((component, index) => {
    const polygon = componentPolygons[index].find((item) => item.outer.area >= 1);
    if (!polygon) {
      return;
    }
    const id = `continent-${spec.seed}-${index}`;
    continentIds.set(index, id);
    landFeatures.push(
      toPolygon(
        id,
        generatedRegionName(spec.seed ^ 0x5f3759df, index),
        polygon.outer.points,
        "#B8D4A5",
        {
          entityId: id,
          role: "continent",
          coastlineComplexity: spec.coastlineComplexity,
        },
        polygon.holes.map((hole) => hole.points),
      ),
    );

    const countryMasks = partitionLandComponent(
      component.mask,
      regionCounts[index] ?? 1,
    );
    countryMasks.forEach((countryMask) => {
      const countryPolygons = extractCompleteMaskPolygons(countryMask,width,height).sort((left, right) => right.outer.area - left.outer.area);
      const currentRegionIndex = nextRegionIndex;
      const entityId = `country-${spec.seed}-${currentRegionIndex}`;
      const name =
        spec.regionNames?.[currentRegionIndex] ??
        generatedRegionName(spec.seed, currentRegionIndex);
      const countryFill =
        COUNTRY_COLORS[currentRegionIndex % COUNTRY_COLORS.length];
      const polygonList = countryPolygons.filter((item) => item.outer.area > 1e-8);
      polygonList.forEach((countryPolygon, ringIndex) => {
        countryFeatures.push(
          toPolygon(
            `${entityId}-${ringIndex}`,
            name,
            countryPolygon.outer.points,
            countryFill,
            { entityId, role: "country", parentId: id },
            countryPolygon.holes.map((hole) => hole.points),
            countryFill,
          ),
        );
      });
      const anchor = landCellCenter(countryMask, width, height);
      if (anchor) {
        countryAnchors.push(anchor);
      }
      nextRegionIndex += 1;
    });
  });

  islands.forEach((component, index) => {
    const polygon = componentPolygons[majorCount + index].find(
      (item) => item.outer.area >= 1,
    );
    if (!polygon) {
      return;
    }
    const nearestContinent = continents.reduce(
      (nearest, candidate, candidateIndex) => {
        const distance =
          (candidate.center.x - component.center.x) ** 2 +
          (candidate.center.y - component.center.y) ** 2;
        const best =
          (continents[nearest].center.x - component.center.x) ** 2 +
          (continents[nearest].center.y - component.center.y) ** 2;
        return distance < best ? candidateIndex : nearest;
      },
      0,
    );
    const parentId = continentIds.get(nearestContinent);
    const id = `island-${spec.seed}-${index}`;
    landFeatures.push(
      toPolygon(
        id,
        `Island ${index + 1}`,
        polygon.outer.points,
        "#B8D4A5",
        {
          entityId: id,
          role: "island",
          coastlineComplexity: spec.coastlineComplexity,
          ...(parentId ? { parentId } : {}),
        },
        polygon.holes.map((hole) => hole.points),
      ),
    );
  });

  const regionLabels = countryFeatures
    .filter((feature, index, features) =>
      features.findIndex(
        (candidate) =>
          candidate.geography?.entityId === feature.geography?.entityId,
      ) === index,
    )
    .map((feature, index) => ({
      kind: "label" as const,
      id: `region-label-${spec.seed}-${index}`,
      text: feature.name,
      position:
        countryAnchors[index] ??
        (landFeatures[0]
          ? centroid(landFeatures[0].points)
          : { x: width / 2, y: height / 2 }),
      fontSize: 17,
      color: "#514936",
    }));

  const settlementLabels = spec.settlements.map((settlement, index) => {
    const anchor =
      countryAnchors[(index + Math.floor(countryAnchors.length / 2)) %
        Math.max(1, countryAnchors.length)] ??
      (landFeatures[0]
        ? centroid(landFeatures[0].points)
        : { x: width / 2, y: height / 2 });
    const position = anchor;
    return {
      kind: "label" as const,
      id: `settlement-${spec.seed}-${index}`,
      text: settlement.name,
      position,
      fontSize:
        settlement.kind === "city"
          ? 23
          : settlement.kind === "port"
            ? 20
            : 18,
      color: "#403c31",
    };
  });

  const map = validateMapDocument({
    version: MAP_DOCUMENT_VERSION,
    name: `Seeded world ${spec.seed}`,
    width,
    height,
    terrain: {
      resolution,
      preset: spec.preset ?? "continents",
      seed: spec.seed,
      seaLevel: terrain.landThreshold,
      elevations: bytesToBase64(terrain.elevations),
    },
    features: [
      ...landFeatures,
      ...countryFeatures,
      ...regionLabels,
      ...settlementLabels,
    ],
  });

  options.onProgress?.({ progress: 0.92, stage: "Validating editable geometry" });
  const svg = serializeMapToSvg(map);
  options.onProgress?.({ progress: 1, stage: "Generation complete" });
  return {
    map,
    svg,
    ringCount: landFeatures.length,
    runtimeMs: performance.now() - started,
  };
}
