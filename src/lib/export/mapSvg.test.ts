import { describe, expect, it } from "vitest";

import { sampleMap } from "../map/sampleMap";
import { serializeMapToSvg } from "./mapSvg";
import { addObject, blankDocument } from '../editor/workspace';
import { editorView } from '../map/v2';

describe("serializeMapToSvg", () => {
  it('honors native paints and settlement markers without changing geographic meaning', () => {
    const doc = addObject(blankDocument('sandbox'), 'polygon', 'region', [{x:10,y:10},{x:90,y:10},{x:10,y:90}]);
    const painted = {...doc,features:doc.features.map(f=>f.kind==='polygon'?{...f,fill:'#112233',stroke:'#445566'}:f)};
    const world = addObject(painted,'settlement','town',[{x:30,y:30}]);
    const svg = serializeMapToSvg(editorView(world));
    expect(svg).toContain('fill="#112233"');expect(svg).toContain('stroke="#445566"');
    expect(svg).toContain('data-settlement-kind="town"');expect(svg).toContain('<circle cx="30" cy="30"');
    expect(serializeMapToSvg(editorView(blankDocument('studio')))).not.toMatch(/<rect[^>]+fill="url\(#atlas-ocean-current\)"/);
  });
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
