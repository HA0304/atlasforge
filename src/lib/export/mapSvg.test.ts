import { describe, expect, it } from "vitest";

import { sampleMap } from "../map/sampleMap";
import { serializeMapToSvg } from "./mapSvg";

describe("serializeMapToSvg", () => {
  it("exports the actual map geometry and labels inside standalone SVG", () => {
    const svg = serializeMapToSvg(sampleMap);

    expect(svg).toContain(`viewBox="0 0 ${sampleMap.width} ${sampleMap.height}"`);
    expect(svg).toContain("<path");
    expect(svg).toContain("<text");
    expect(svg).not.toContain("selected");
    expect(svg).not.toContain("toolbar");
  });

  it("escapes untrusted label text", () => {
    const svg = serializeMapToSvg({
      ...sampleMap,
      features: [
        {
          kind: "label",
          id: "hostile-label",
          text: `<script>alert("x")</script>`,
          position: { x: 10, y: 10 },
          fontSize: 20,
          color: "#222",
        },
      ],
    });

    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<script>");
  });
});
