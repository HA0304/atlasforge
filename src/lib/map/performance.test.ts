import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";

import { moveFeatureInDocument } from "./features";
import type { MapFeature } from "./types";

function createPolygons(count: number): MapFeature[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: "polygon" as const,
    id: `polygon-${index}`,
    name: `Region ${index}`,
    points: [
      { x: index, y: index },
      { x: index + 10, y: index },
      { x: index + 5, y: index + 10 },
    ],
    fill: "#B8D4A5",
    stroke: "#657F61",
  }));
}

function benchmark(count: number): { median: number; p95: number; max: number } {
  const features = createPolygons(count);
  for (let repetition = 0; repetition < 10; repetition += 1) {
    moveFeatureInDocument(features, `polygon-${count - 1}`, {
      x: 0.25,
      y: -0.25,
    });
  }
  const samples = Array.from({ length: 200 }, () => {
    const start = performance.now();
    moveFeatureInDocument(features, `polygon-${count - 1}`, {
      x: 0.25,
      y: -0.25,
    });
    return performance.now() - start;
  }).sort((left, right) => left - right);
  return {
    median: samples[Math.floor(samples.length / 2)],
    p95: samples[Math.ceil(samples.length * 0.95) - 1],
    max: samples.at(-1) ?? 0,
  };
}

describe("polygon drag benchmark", () => {
  it("records complete-document commit cost at release map sizes", () => {
    const measurements: [string, ReturnType<typeof benchmark>][] = [
      ["100 polygons", benchmark(100)],
      ["500 polygons", benchmark(500)],
      ["1,000 polygons", benchmark(1_000)],
    ];

    for (const [label, measurement] of measurements) {
      console.log(
        `${label}: commit median=${measurement.median.toFixed(3)} ms p95=${measurement.p95.toFixed(3)} ms max=${measurement.max.toFixed(3)} ms`,
      );
      expect(measurement.p95).toBeLessThan(50);
    }
  });
});
