import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";

import { VALID_PROMPT_TO_MAP_EXAMPLES } from "../ai/mapSpec";
import { extractMarchingSquares, groupCoastlineRings } from "./coastlines";
import { generateGeography } from "./generateMap";
import { generateLandMask, type LandMask } from "./mask";
import { chaikinSmooth, simplifyAndSmoothRing, simplifyRing } from "./smoothing";
import {
  hasSelfIntersections,
  isValidPolygon,
  pointInPolygon,
} from "../geometry/polygons";
import { validateSpatialGeometry } from "../geometry/spatialQa";
import type { PolygonFeature } from "../map/types";
import { connectedLandComponents, partitionLandComponent } from "./partition";

function maskHash(mask: LandMask): string {
  let hash = 2166136261;
  for (const cell of mask.cells) {
    hash ^= cell ? 1 : 0;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function boundaryEdgeCount(mask: LandMask): number {
  let edges = 0;
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) {
      const index = y * mask.width + x;
      if (!mask.cells[index]) {
        continue;
      }
      if (y === 0 || !mask.cells[index - mask.width]) edges += 1;
      if (x + 1 === mask.width || !mask.cells[index + 1]) edges += 1;
      if (y + 1 === mask.height || !mask.cells[index + mask.width]) edges += 1;
      if (x === 0 || !mask.cells[index - 1]) edges += 1;
    }
  }
  return edges;
}

describe("deterministic geography", () => {
  it("reproduces identical masks and SVG data for repeated seeds", () => {
    const spec = VALID_PROMPT_TO_MAP_EXAMPLES[0];
    const first = generateLandMask(spec, { width: 96, height: 64 });
    const second = generateLandMask(spec, { width: 96, height: 64 });

    expect(first.cells).toEqual(second.cells);
    expect(maskHash(first)).toBe(maskHash(second));

    const outputOne = generateGeography(spec, 1200, 800);
    const outputTwo = generateGeography(spec, 1200, 800);
    expect(outputOne.svg).toBe(outputTwo.svg);
    expect(outputOne.map).toEqual(outputTwo.map);
  });

  it("produces distinct masks for three saved seeds", () => {
    const seeds = VALID_PROMPT_TO_MAP_EXAMPLES.slice(0, 3);
    const masks = seeds.map((spec) =>
      generateLandMask(spec, { width: 96, height: 64 }),
    );
    const hashes = masks.map(maskHash);

    expect(new Set(hashes).size).toBe(3);

    const output = seeds.map((spec) => {
      const mask = generateLandMask(spec, { width: 96, height: 64 });
      const rings = extractMarchingSquares(mask, 1200, 800);
      return {
        seed: spec.seed,
        maskHash: maskHash(mask),
        ringCount: rings.length,
        rings: rings.slice(0, 12).map((ring) =>
          ring.points.map((point) => ({
            x: Number(point.x.toFixed(2)),
            y: Number(point.y.toFixed(2)),
          })),
        ),
      };
    });
    const fixture = JSON.parse(
      readFileSync(new URL("./fixtures/three-seeds.json", import.meta.url), "utf8"),
    ) as typeof output;
    expect(output).toEqual(fixture);
  });

  it("supports concave shapes and tiny islands", () => {
    const concave = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 60, y: 100 },
      { x: 60, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(isValidPolygon(concave)).toBe(true);
    expect(hasSelfIntersections(concave)).toBe(false);

    const tiny = [
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 11, y: 11 },
    ];
    expect(isValidPolygon(tiny)).toBe(true);
  });

  it("keeps touching diagonal contours as separate closed topology", () => {
    const mask: LandMask = {
      width: 4,
      height: 4,
      cells: [
        true, false, false, false,
        false, true, false, false,
        false, false, false, false,
        false, false, false, false,
      ],
    };
    const rings = extractMarchingSquares(mask, 400, 400);
    expect(rings).toHaveLength(2);

    for (const ring of rings) {
      expect(ring.points.length).toBeGreaterThanOrEqual(3);
      expect(isValidPolygon(ring.points)).toBe(true);
      expect(hasSelfIntersections(ring.points)).toBe(false);
    }
  });

  it("extracts a water cavity as a hole in a coast polygon", () => {
    const mask: LandMask = {
      width: 5,
      height: 5,
      cells: new Array<boolean>(25).fill(true).map((land, index) =>
        index === 12 ? false : land,
      ),
    };
    const rings = extractMarchingSquares(mask, 500, 500);
    const polygons = groupCoastlineRings(rings);

    expect(rings).toHaveLength(2);
    expect(polygons).toHaveLength(1);
    expect(polygons[0].holes).toHaveLength(1);
    expect(polygons[0].outer.signedArea).toBeGreaterThan(0);
    expect(polygons[0].holes[0].signedArea).toBeLessThan(0);
  });

  it("partitions every land cell exactly once into country masks", () => {
    const component = connectedLandComponents(
      generateLandMask(VALID_PROMPT_TO_MAP_EXAMPLES[0], {
        width: 96,
        height: 64,
      }),
    )[0];
    expect(component).toBeDefined();
    const countries = partitionLandComponent(component.mask, 5);

    expect(countries).toHaveLength(5);
    for (let index = 0; index < component.mask.cells.length; index += 1) {
      const membership = countries.filter((country) => country.cells[index]).length;
      expect(membership).toBe(component.mask.cells[index] ? 1 : 0);
    }
  });

  it("generates stable, parent-linked editable country polygons", () => {
    const base = VALID_PROMPT_TO_MAP_EXAMPLES[0];
    const spec = {
      ...base,
      regions: 5,
      regionNames: ["Aster", "Beryl", "Cairn", "Dusk", "Ember"],
      settlements: [{ name: "Deepwater", kind: "port" as const }],
    };
    const first = generateGeography(spec);
    const second = generateGeography(spec);
    const countries = first.map.features.filter(
      (feature): feature is PolygonFeature =>
        feature.kind === "polygon" && feature.geography?.role === "country",
    );
    const continents = first.map.features.filter(
      (feature): feature is PolygonFeature =>
        feature.kind === "polygon" && feature.geography?.role === "continent",
    );

    expect(first.map).toEqual(second.map);
    expect(countries.length).toBeGreaterThanOrEqual(5);
    expect(continents.length).toBeGreaterThan(0);
    for (const country of countries) {
      expect(continents.some((continent) => continent.id === country.geography?.parentId))
        .toBe(true);
    }
    expect(countries.map((country) => country.name)).toContain("Aster");
    const settlement = first.map.features.find(
      (feature) => feature.id === `settlement-${spec.seed}-0`,
    );
    expect(settlement?.kind).toBe("label");
    if (settlement?.kind === "label") {
      expect(
        countries.some((country) =>
          pointInPolygon(settlement.position, country.points) &&
          !(country.holes ?? []).some(hole => pointInPolygon(settlement.position, hole)),
        ),
      ).toBe(true);
    }
    expect(validateSpatialGeometry(first.map)).toEqual([]);
  });

  it("generates the requested number of major continents", () => {
    const spec = VALID_PROMPT_TO_MAP_EXAMPLES[1];
    const generated = generateGeography(spec);
    const continents = generated.map.features.filter(
      (feature) =>
        feature.kind === "polygon" && feature.geography?.role === "continent",
    );
    expect(continents).toHaveLength(spec.continentCount);
    expect(validateSpatialGeometry(generated.map)).toEqual([]);
  });

  it("uses archipelago density to generate reproducible additional island forms", () => {
    const example = VALID_PROMPT_TO_MAP_EXAMPLES[0];
    const sparse = {
      ...example,
      archipelagos: false,
      archipelagoDensity: 0,
    };
    const dense = {
      ...example,
      archipelagos: true,
      archipelagoDensity: 1,
    };
    const sparseComponents = connectedLandComponents(
      generateLandMask(sparse, { width: 120, height: 80 }),
    );
    const denseComponents = connectedLandComponents(
      generateLandMask(dense, { width: 120, height: 80 }),
    );
    expect(denseComponents.length).toBeGreaterThan(sparseComponents.length);
  });

  it("adds coastline detail as the complexity setting increases", () => {
    const example = VALID_PROMPT_TO_MAP_EXAMPLES[0];
    const simple = generateLandMask(
      { ...example, coastlineComplexity: 1, archipelagoDensity: 0 },
      { width: 180, height: 120 },
    );
    const complex = generateLandMask(
      { ...example, coastlineComplexity: 5, archipelagoDensity: 0 },
      { width: 180, height: 120 },
    );

    // Resolving corner-touching cavities can add a few cells. Coverage remains
    // within 0.5 percentage points; exact counts are not a topology invariant.
    expect(Math.abs(complex.cells.filter(Boolean).length - simple.cells.filter(Boolean).length)
      / complex.cells.length).toBeLessThan(0.005);
    expect(boundaryEdgeCount(complex)).toBeGreaterThan(
      boundaryEdgeCount(simple) * 1.15,
    );
  });

  it("simplifies concave rings and rejects invalid smoothing", () => {
    const ring = {
      area: 1000,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 60, y: 100 },
        { x: 60, y: 40 },
        { x: 40, y: 40 },
        { x: 40, y: 100 },
        { x: 0, y: 100 },
      ],
    };
    const simplified = simplifyRing(ring.points, 20);
    expect(simplified.length).toBeLessThan(ring.points.length);
    expect(isValidPolygon(simplified)).toBe(true);

    const smoothed = chaikinSmooth(simplified, 2);
    expect(smoothed.length).toBeGreaterThan(simplified.length);
    expect(
      simplifyAndSmoothRing(ring, 4, 120, 120),
    ).not.toBeNull();

    expect(
      simplifyAndSmoothRing(
        {
          area: 2,
          points: [
            { x: -10, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
          ],
        },
        1,
        100,
        100,
      ),
    ).toBeNull();
  });

  it("completes representative generation within a recorded interactive budget", () => {
    const spec = VALID_PROMPT_TO_MAP_EXAMPLES[1];
    const measurements: number[] = [];
    let generated = generateGeography(spec, 1200, 800);
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const started = performance.now();
      generated = generateGeography(spec, 1200, 800);
      measurements.push(performance.now() - started);
    }
    measurements.sort((left, right) => left - right);
    const median = measurements[Math.floor(measurements.length / 2)];
    const p95 = measurements[measurements.length - 1];
    console.log(
      `representative geography generation: median=${median.toFixed(3)} ms p95=${p95.toFixed(3)} ms max=${p95.toFixed(3)} ms`,
    );

    expect(generated.ringCount).toBeGreaterThan(0);
    expect(generated.svg.startsWith("<svg")).toBe(true);
    expect(generated.svg).toContain("<path");
    expect(p95).toBeLessThan(1_000);
  });
});
