import { describe, expect, it } from "vitest";

import type { MapDocument, PolygonFeature } from "../map/types";
import { validateSpatialGeometry } from "./spatialQa";

const parent: PolygonFeature = {
  kind: "polygon",
  id: "land",
  name: "Land",
  points: [
    { x: 10, y: 10 },
    { x: 90, y: 10 },
    { x: 90, y: 90 },
    { x: 10, y: 90 },
  ],
  fill: "#b8d4a5",
  stroke: "#657f61",
  geography: { entityId: "land", role: "continent" },
};

function country(
  id: string,
  points: PolygonFeature["points"],
): PolygonFeature {
  return {
    kind: "polygon",
    id,
    name: id,
    points,
    fill: "#c2d3aa",
    stroke: "#657f61",
    geography: { entityId: id, role: "country", parentId: "land" },
  };
}

function document(features: MapDocument["features"]): MapDocument {
  return {
    version: 1,
    name: "QA fixture",
    width: 100,
    height: 100,
    features,
  };
}

const fixtures: Array<{
  name: string;
  map: MapDocument;
  expected?: string;
}> = [
  {
    name: "valid adjacent countries share their border",
    map: document([
      parent,
      country("west", [
        { x: 10, y: 10 },
        { x: 50, y: 10 },
        { x: 50, y: 90 },
        { x: 10, y: 90 },
      ]),
      country("east", [
        { x: 50, y: 10 },
        { x: 90, y: 10 },
        { x: 90, y: 90 },
        { x: 50, y: 90 },
      ]),
    ]),
  },
  {
    name: "self-intersecting coastline",
    map: document([{
      ...parent,
      points: [
        { x: 10, y: 10 },
        { x: 90, y: 90 },
        { x: 10, y: 90 },
        { x: 90, y: 10 },
      ],
    }]),
    expected: "INVALID_POLYGON",
  },
  {
    name: "degenerate zero-area ring",
    map: document([{
      ...parent,
      points: [
        { x: 10, y: 10 },
        { x: 50, y: 50 },
        { x: 90, y: 90 },
      ],
    }]),
    expected: "INVALID_POLYGON",
  },
  {
    name: "out-of-bounds vertices",
    map: document([{
      ...parent,
      points: [
        { x: -1, y: 10 },
        { x: 50, y: 10 },
        { x: 50, y: 50 },
      ],
    }]),
    expected: "OUT_OF_BOUNDS",
  },
  {
    name: "missing geographic parent",
    map: document([country("orphan", [
      { x: 20, y: 20 },
      { x: 30, y: 20 },
      { x: 30, y: 30 },
    ])]),
    expected: "MISSING_PARENT",
  },
  {
    name: "country extends outside its landmass",
    map: document([
      parent,
      country("outside", [
        { x: 80, y: 80 },
        { x: 95, y: 80 },
        { x: 80, y: 95 },
      ]),
    ]),
    expected: "CHILD_OUTSIDE_PARENT",
  },
  {
    name: "overlapping sibling countries",
    map: document([
      parent,
      country("overlap-a", [
        { x: 20, y: 20 },
        { x: 60, y: 20 },
        { x: 60, y: 60 },
        { x: 20, y: 60 },
      ]),
      country("overlap-b", [
        { x: 40, y: 40 },
        { x: 80, y: 40 },
        { x: 80, y: 80 },
        { x: 40, y: 80 },
      ]),
    ]),
    expected: "OVERLAPPING_COUNTRIES",
  },
  {
    name: "hole escaping its coastline",
    map: document([{
      ...parent,
      holes: [[
        { x: 80, y: 80 },
        { x: 95, y: 80 },
        { x: 80, y: 95 },
      ]],
    }]),
    expected: "INVALID_POLYGON",
  },
];

describe("spatial QA fixtures", () => {
  it.each(fixtures)("$name", ({ map, expected }) => {
    const diagnostics = validateSpatialGeometry(map);
    if (!expected) {
      expect(diagnostics).toEqual([]);
    } else {
      expect(diagnostics.some((diagnostic) => diagnostic.code === expected)).toBe(
        true,
      );
    }
  });
});

it('allows a country coastline on a lake boundary, but rejects lake interiors', () => {
  const lake = [{x:40,y:40},{x:60,y:40},{x:60,y:60},{x:40,y:60}];
  const land = {...parent, holes:[lake]};
  const shore = country('shore', [{x:10,y:10},{x:40,y:10},{x:40,y:60},{x:10,y:60}]);
  expect(validateSpatialGeometry(document([land,shore]))).toEqual([]);
  const flooded = {...shore, points:[{x:10,y:10},{x:50,y:50},{x:10,y:60}]};
  expect(validateSpatialGeometry(document([land,flooded])).map(d=>d.code)).toContain('CHILD_OUTSIDE_PARENT');
});

it('detects concave-boundary excursions even when every country vertex is inside',()=>{
 const land={...parent,points:[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:70,y:100},{x:70,y:30},{x:30,y:30},{x:30,y:100},{x:0,y:100}]};
 const child=country('bridge',[{x:10,y:50},{x:90,y:50},{x:90,y:80},{x:10,y:80}]);
 expect(validateSpatialGeometry(document([land,child])).map(d=>d.code)).toContain('CHILD_OUTSIDE_PARENT');
});
it('detects countries covering an excluded parent hole',()=>{
 const hole=[{x:40,y:40},{x:60,y:40},{x:60,y:60},{x:40,y:60}];
 const land={...parent,holes:[hole]};
 const child=country('covers-hole',[{x:20,y:20},{x:80,y:20},{x:80,y:80},{x:20,y:80}]);
 expect(validateSpatialGeometry(document([land,child])).map(d=>d.code)).toContain('CHILD_OUTSIDE_PARENT');
 expect(validateSpatialGeometry(document([land,{...child,holes:[hole]}])).map(d=>d.code)).not.toContain('CHILD_OUTSIDE_PARENT');
});
