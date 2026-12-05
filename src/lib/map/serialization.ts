import {
  MAP_DOCUMENT_VERSION,
  type LabelFeature,
  type MapDocument,
  type MapFeature,
  type Point,
  type PolygonFeature,
  isGeographyPreset,
  isTerrainResolution,
  type TerrainLayer,
} from "./types";
import { isValidPolygonTopology } from "../geometry/polygons";

export class MapDocumentError extends Error {
  readonly path: string;

  constructor(message: string, path = "document") {
    super(`${path}: ${message}`);
    this.name = "MapDocumentError";
    this.path = path;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new MapDocumentError("expected an object", path);
  }
  return value;
}

function requireString(
  value: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const field = value[key];
  if (typeof field !== "string" || field.trim().length === 0) {
    throw new MapDocumentError(`expected a non-empty string`, `${path}.${key}`);
  }
  return field;
}

function requireFiniteNumber(
  value: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const field = value[key];
  if (typeof field !== "number" || !Number.isFinite(field)) {
    throw new MapDocumentError(`expected a finite number`, `${path}.${key}`);
  }
  return field;
}

function requireInteger(
  value: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  path: string,
): number {
  const field = requireFiniteNumber(value, key, path);
  if (!Number.isInteger(field) || field < min || field > max) {
    throw new MapDocumentError(
      `expected an integer from ${min} to ${max}`,
      `${path}.${key}`,
    );
  }
  return field;
}

function validatePoint(value: unknown, path: string): Point {
  const point = requireRecord(value, path);
  return {
    x: requireFiniteNumber(point, "x", path),
    y: requireFiniteNumber(point, "y", path),
  };
}

function validatePointInBounds(
  value: unknown,
  path: string,
  width: number,
  height: number,
): Point {
  const point = validatePoint(value, path);
  if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) {
    throw new MapDocumentError(
      "point must be within map bounds",
      path,
    );
  }
  return point;
}

function validatePolygon(
  value: unknown,
  path: string,
  width: number,
  height: number,
): PolygonFeature {
  const polygon = requireRecord(value, path);
  const points = polygon.points;

  if (!Array.isArray(points) || points.length < 3) {
    throw new MapDocumentError(
      "expected at least three points",
      `${path}.points`,
    );
  }

  const parsedPoints = points.map((point, index) =>
    validatePointInBounds(point, `${path}.points[${index}]`, width, height),
  );

  let parsedHoles: Point[][] = [];
  if (polygon.holes !== undefined) {
    if (!Array.isArray(polygon.holes) || polygon.holes.length > 100) {
      throw new MapDocumentError(
        "expected at most 100 hole rings",
        `${path}.holes`,
      );
    }
    parsedHoles = polygon.holes.map((hole, holeIndex) => {
      if (!Array.isArray(hole) || hole.length < 3) {
        throw new MapDocumentError(
          "expected at least three points",
          `${path}.holes[${holeIndex}]`,
        );
      }
      return hole.map((point, pointIndex) =>
        validatePointInBounds(
          point,
          `${path}.holes[${holeIndex}][${pointIndex}]`,
          width,
          height,
        ),
      );
    });
  }

  if (!isValidPolygonTopology(parsedPoints, parsedHoles)) {
    throw new MapDocumentError(
      "expected valid polygon rings with holes inside the outer boundary and no intersections",
      `${path}.points`,
    );
  }

  let geography: PolygonFeature["geography"];
  if (polygon.geography !== undefined) {
    const rawGeography = requireRecord(polygon.geography, `${path}.geography`);
    const entityId = requireString(rawGeography, "entityId", `${path}.geography`);
    const role = rawGeography.role;
    if (
      role !== "continent" &&
      role !== "island" &&
      role !== "country"
    ) {
      throw new MapDocumentError(
        'expected "continent", "island", or "country"',
        `${path}.geography.role`,
      );
    }

    geography = {
      entityId,
      role,
      ...(rawGeography.parentId === undefined
        ? {}
        : {
            parentId: requireString(
              rawGeography,
              "parentId",
              `${path}.geography`,
            ),
          }),
      ...(rawGeography.coastlineComplexity === undefined
        ? {}
        : {
            coastlineComplexity: requireInteger(
              rawGeography,
              "coastlineComplexity",
              1,
              5,
              `${path}.geography`,
            ),
          }),
    };
  }

  return {
    kind: "polygon",
    id: requireString(polygon, "id", path),
    name: requireString(polygon, "name", path),
    points: parsedPoints,
    ...(polygon.holes === undefined ? {} : { holes: parsedHoles }),
    fill: requireString(polygon, "fill", path),
    stroke: requireString(polygon, "stroke", path),
    ...(geography ? { geography } : {}),
  };
}

function validateLabel(
  value: unknown,
  path: string,
  width: number,
  height: number,
): LabelFeature {
  const label = requireRecord(value, path);

  return {
    kind: "label",
    id: requireString(label, "id", path),
    text: requireString(label, "text", path),
    position: validatePointInBounds(
      label.position,
      `${path}.position`,
      width,
      height,
    ),
    fontSize: requireFiniteNumber(label, "fontSize", path),
    color: requireString(label, "color", path),
  };
}

function validateFeature(
  value: unknown,
  index: number,
  width: number,
  height: number,
): MapFeature {
  const path = `features[${index}]`;
  const feature = requireRecord(value, path);

  if (feature.kind === "polygon") {
    return validatePolygon(feature, path, width, height);
  }
  if (feature.kind === "label") {
    return validateLabel(feature, path, width, height);
  }
  throw new MapDocumentError("unknown feature kind", `${path}.kind`);
}

function validateTerrain(value: unknown): TerrainLayer {
  const terrain = requireRecord(value, "document.terrain");
  const resolution = requireInteger(
    terrain,
    "resolution",
    256,
    1024,
    "document.terrain",
  );
  if (!isTerrainResolution(resolution)) {
    throw new MapDocumentError(
      "expected a resolution of 256, 512, or 1024",
      "document.terrain.resolution",
    );
  }
  const preset = terrain.preset;
  if (!isGeographyPreset(preset)) {
    throw new MapDocumentError(
      "unknown geography preset",
      "document.terrain.preset",
    );
  }
  const seed = requireInteger(terrain, "seed", 0, 4_294_967_295, "document.terrain");
  const seaLevel = requireInteger(terrain, "seaLevel", 0, 255, "document.terrain");
  const elevations = terrain.elevations;
  const expectedBytes = resolution * resolution;
  const expectedBase64Length = Math.ceil(expectedBytes / 3) * 4;
  if (
    typeof elevations !== "string" ||
    elevations.length !== expectedBase64Length ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(elevations) ||
    (elevations.length > 0 && elevations.length % 4 !== 0)
  ) {
    throw new MapDocumentError(
      "expected base64 elevations matching the terrain resolution",
      "document.terrain.elevations",
    );
  }
  return {
    resolution,
    preset,
    seed,
    seaLevel,
    elevations,
  };
}

export function validateLegacyMapDocument(value: unknown): MapDocument {
  const document = requireRecord(value, "document");

  if (document.version !== MAP_DOCUMENT_VERSION) {
    throw new MapDocumentError(
      `unsupported version ${String(document.version)}`,
      "document.version",
    );
  }

  const width = requireFiniteNumber(document, "width", "document");
  const height = requireFiniteNumber(document, "height", "document");

  if (width <= 0 || height <= 0) {
    throw new MapDocumentError(
      "map width and height must be greater than zero",
      "document",
    );
  }

  const rawFeatures = document.features;
  if (!Array.isArray(rawFeatures)) {
    throw new MapDocumentError("expected an array", "document.features");
  }

  const features = rawFeatures.map((feature, index) =>
    validateFeature(feature, index, width, height),
  );
  const ids = new Set<string>();

  for (const feature of features) {
    if (ids.has(feature.id)) {
      throw new MapDocumentError(
        `duplicate feature id "${feature.id}"`,
        "document.features",
      );
    }
    ids.add(feature.id);
  }

  const featuresById = new Map(features.map((feature) => [feature.id, feature]));
  for (const [index, feature] of features.entries()) {
    if (feature.kind !== "polygon" || !feature.geography) {
      continue;
    }
    const parentId = feature.geography.parentId;
    const path = `features[${index}].geography`;
    if (feature.geography.role === "country" && !parentId) {
      throw new MapDocumentError(
        "country features require a parent landmass",
        `${path}.parentId`,
      );
    }
    if (parentId) {
      const parent = featuresById.get(parentId);
      if (!parent || parent.kind !== "polygon") {
        throw new MapDocumentError(
          `unknown polygon parent "${parentId}"`,
          `${path}.parentId`,
        );
      }
      if (
        (feature.geography.role === "country" &&
          parent.geography?.role !== "continent") ||
        (feature.geography.role === "island" &&
          parent.geography?.role !== "continent")
      ) {
        throw new MapDocumentError(
          "geographic children must reference a continent feature",
          `${path}.parentId`,
        );
      }
    }
  }

  return {
    version: MAP_DOCUMENT_VERSION,
    name: requireString(document, "name", "document"),
    width,
    height,
    features,
    ...(document.terrain === undefined
      ? {}
      : { terrain: validateTerrain(document.terrain) }),
  };
}

export const validateMapDocument = validateLegacyMapDocument;

export function parseMapDocument(json: string): MapDocument {
  let value: unknown;

  try {
    value = JSON.parse(json);
  } catch {
    throw new MapDocumentError("invalid JSON");
  }

  return validateMapDocument(value);
}

export function serializeMapDocument(document: MapDocument): string {
  return JSON.stringify(validateMapDocument(document), null, 2);
}

export function createEmptyMapDocument(
  name = "Untitled map",
  width = 1000,
  height = 1000,
): MapDocument {
  return {
    version: MAP_DOCUMENT_VERSION,
    name,
    width,
    height,
    features: [],
  };
}