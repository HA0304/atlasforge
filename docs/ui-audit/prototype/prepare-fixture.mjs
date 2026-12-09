// Development fixture for the visual-identity prototype (NOT application data).
// Source: Natural Earth 1:50m Admin 0 Countries v5.1.2 (public domain), nvkelso/natural-earth-vector.
// Usage: node prepare-fixture.mjs <ne_50m_admin_0_countries.geojson> > europe-ne50m.geojson
// Transformation only: MultiPolygons are split into one Polygon feature per part, and parts whose
// bounding box leaves the region are dropped whole (no clipping, no simplification, no invented values).
import { readFileSync } from 'node:fs';
const [W, S, E, N] = [-25, 33, 45, 72];
const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = [];
for (const f of src.features) {
  const p = f.properties, g = f.geometry;
  const parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  parts.forEach((rings, i) => {
    const xs = rings[0].map(c => c[0]), ys = rings[0].map(c => c[1]);
    if (Math.min(...xs) < W || Math.max(...xs) > E || Math.min(...ys) < S || Math.max(...ys) > N) return;
    out.push({ type: 'Feature', id: `${p.ADM0_A3}-${i}`, properties: { name: p.NAME, iso_a3: p.ADM0_A3, continent: p.CONTINENT, subregion: p.SUBREGION, pop_est: p.POP_EST, gdp_md: p.GDP_MD, part: i }, geometry: { type: 'Polygon', coordinates: rings } });
  });
}
process.stdout.write(JSON.stringify({ type: 'FeatureCollection', features: out }));
