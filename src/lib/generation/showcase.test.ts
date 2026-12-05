import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { parsePromptToMapSpec } from "../ai/mapSpec";
import { validateSpatialGeometry } from "../geometry/spatialQa";
import { parseMapDocument } from "../map/serialization";
import { generateGeography } from "./generateMap";

const showcaseSpec = parsePromptToMapSpec(
  readFileSync(
    new URL("../../../examples/atlasforge-showcase-spec.json", import.meta.url),
    "utf8",
  ),
);

describe("reproducible showcase map", () => {
  it("matches the checked-in editable JSON and SVG artifacts", () => {
    const generated = generateGeography(showcaseSpec, 1200, 800);
    const expectedMap = parseMapDocument(
      readFileSync(
        new URL("../../../examples/atlasforge-showcase.json", import.meta.url),
        "utf8",
      ),
    );
    const expectedSvg = readFileSync(
      new URL("../../../examples/atlasforge-showcase.svg", import.meta.url),
      "utf8",
    ).trim();

    expect(generated.map).toEqual(expectedMap);
    expect(generated.svg).toBe(expectedSvg);
    expect(generated.svg).toContain("atlas-land-gradient");
    expect(generated.svg).toContain("<clipPath");
    expect(generated.svg).toContain("#b5a783");
    expect(generated.map.features.some(
      (feature) => feature.kind === "label" && feature.id.startsWith("region-label-"),
    )).toBe(true);
    expect(validateSpatialGeometry(generated.map)).toEqual([]);
  });
});
