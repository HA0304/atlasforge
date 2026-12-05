import {
  hasProperRingIntersections,
  isValidPolygonTopology,
  pointInPolygon,
} from "./polygons";
import type { MapDocument, PolygonFeature, Point } from "../map/types";

export type SpatialDiagnosticCode =
  | "INVALID_POLYGON"
  | "OUT_OF_BOUNDS"
  | "MISSING_PARENT"
  | "CHILD_OUTSIDE_PARENT"
  | "OVERLAPPING_COUNTRIES";

export interface SpatialDiagnostic {
  code: SpatialDiagnosticCode;
  featureId: string;
  relatedFeatureId?: string;
  message: string;
}

function polygonPoints(feature: PolygonFeature): Point[] {
  return [feature.points, ...(feature.holes ?? [])].flat();
}

function containsPoint(feature: PolygonFeature, point: Point): boolean {
  return pointInPolygon(point, feature.points) && !(feature.holes ?? []).some(hole => pointInPolygon(point, hole, false));
}

function extendsOutside(child: PolygonFeature, parent: PolygonFeature): boolean {
  const outsideVertexOrMidpoint = child.points.some((point, index) => {
    const next = child.points[(index + 1) % child.points.length];
    return !containsPoint(parent, point) || !containsPoint(parent, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 });
  });
  return outsideVertexOrMidpoint || hasProperRingIntersections(child.points, parent.points) ||
    (parent.holes ?? []).some(hole => hasProperRingIntersections(child.points, hole) ||
      hole.some(point => pointInPolygon(point, child.points, false) &&
        !(child.holes ?? []).some(inner => pointInPolygon(point, inner))));
}

function countryPolygonsOverlap(
  left: PolygonFeature,
  right: PolygonFeature,
): boolean {
  return (
    hasProperRingIntersections(left.points, right.points) ||
    left.points.some((point) => pointInPolygon(point, right.points, false)) ||
    right.points.some((point) => pointInPolygon(point, left.points, false))
  );
}

export function validateSpatialGeometry(
  document: Pick<MapDocument, "width" | "height" | "features">,
): SpatialDiagnostic[] {
  const diagnostics: SpatialDiagnostic[] = [];
  const featuresById = new Map(
    document.features.map((feature) => [feature.id, feature]),
  );
  const polygons = document.features.filter(
    (feature): feature is PolygonFeature => feature.kind === "polygon",
  );

  for (const polygon of polygons) {
    if (!isValidPolygonTopology(polygon.points, polygon.holes ?? [])) {
      diagnostics.push({
        code: "INVALID_POLYGON",
        featureId: polygon.id,
        message: "Polygon rings are degenerate, self-intersecting, or invalid.",
      });
    }

    if (
      polygonPoints(polygon).some(
        (point) =>
          point.x < 0 ||
          point.x > document.width ||
          point.y < 0 ||
          point.y > document.height,
      )
    ) {
      diagnostics.push({
        code: "OUT_OF_BOUNDS",
        featureId: polygon.id,
        message: "Polygon contains points outside map bounds.",
      });
    }

    const parentId = polygon.geography?.parentId;
    if (parentId) {
      const parent = featuresById.get(parentId);
      if (!parent || parent.kind !== "polygon") {
        diagnostics.push({
          code: "MISSING_PARENT",
          featureId: polygon.id,
          relatedFeatureId: parentId,
          message: "Geographic parent feature does not exist.",
        });
      } else if (
        polygon.geography?.role === "country" &&
        extendsOutside(polygon, parent)
      ) {
        diagnostics.push({
          code: "CHILD_OUTSIDE_PARENT",
          featureId: polygon.id,
          relatedFeatureId: parent.id,
          message: "Country geometry extends outside its parent landmass.",
        });
      }
    }
  }

  for (let leftIndex = 0; leftIndex < polygons.length; leftIndex += 1) {
    const left = polygons[leftIndex];
    if (left.geography?.role !== "country") {
      continue;
    }
    for (let rightIndex = leftIndex + 1; rightIndex < polygons.length; rightIndex += 1) {
      const right = polygons[rightIndex];
      if (
        right.geography?.role === "country" &&
        left.geography.parentId === right.geography.parentId &&
        left.geography.entityId !== right.geography.entityId &&
        countryPolygonsOverlap(left, right)
      ) {
        diagnostics.push({
          code: "OVERLAPPING_COUNTRIES",
          featureId: left.id,
          relatedFeatureId: right.id,
          message: "Sibling country polygons overlap.",
        });
      }
    }
  }

  return diagnostics;
}
