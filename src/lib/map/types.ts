export const MAP_DOCUMENT_VERSION = 1 as const;
export const GEOGRAPHY_PRESETS = [
  "continents",
  "large-island",
  "archipelago",
  "inland-sea",
  "fractured-continents",
] as const;
export const TERRAIN_RESOLUTIONS = [256, 512, 1024] as const;

export type GeographyPreset = (typeof GEOGRAPHY_PRESETS)[number];
export type TerrainResolution = (typeof TERRAIN_RESOLUTIONS)[number];

export function isGeographyPreset(value: unknown): value is GeographyPreset {
  return GEOGRAPHY_PRESETS.some((preset) => preset === value);
}

export function isTerrainResolution(value: unknown): value is TerrainResolution {
  return TERRAIN_RESOLUTIONS.some((resolution) => resolution === value);
}

export interface Point {
  x: number;
  y: number;
}

export interface PolygonFeature {
  kind: "polygon";
  id: string;
  name: string;
  points: Point[];
  holes?: Point[][];
  fill: string;
  stroke: string;
  geography?: {
    entityId: string;
    role: "continent" | "island" | "country";
    parentId?: string;
    coastlineComplexity?: number;
  };
}

export interface LabelFeature {
  kind: "label";
  id: string;
  text: string;
  position: Point;
  fontSize: number;
  color: string;
}

export type MapFeature = PolygonFeature | LabelFeature;

export interface TerrainLayer {
  resolution: TerrainResolution;
  preset: GeographyPreset;
  seed: number;
  seaLevel: number;
  elevations: string;
}

export interface MapDocument {
  // Internal renderer-adapter provenance; never emitted by v1 serialization.
  sourceV2?: import("./v2").MapDocumentV2;
  version: typeof MAP_DOCUMENT_VERSION;
  name: string;
  width: number;
  height: number;
  features: MapFeature[];
  terrain?: TerrainLayer;
}

export function isPolygonFeature(
  feature: MapFeature,
): feature is PolygonFeature {
  return feature.kind === "polygon";
}

export function isLabelFeature(feature: MapFeature): feature is LabelFeature {
  return feature.kind === "label";
}