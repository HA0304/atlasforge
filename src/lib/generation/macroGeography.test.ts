import { describe, expect, it } from 'vitest';
import { generateHeightfield, resolveDiagonalContacts } from './heightfield';
import { connectedLandComponents } from './partition';
import { generateGeography } from './generateMap';
import { VALID_PROMPT_TO_MAP_EXAMPLES } from '../ai/mapSpec';
import { validateSpatialGeometry } from '../geometry/spatialQa';
import { polygonSignedArea } from '../geometry/polygons';

export const PREVIEW_SEEDS = [18452, 90210, 42, 8675309, 4294967295];

// Moment-matched ellipse: an ellipse has covariance diag(a²/4,b²/4).
// Test the macro silhouette at low resolution so coastline noise cannot cheat.
function ellipseOverlap(cells: Uint32Array, width: number, height: number): number {
  const set = new Set(cells);
  const cx = cells.reduce((sum,i)=>sum+i%width,0)/cells.length;
  const cy = cells.reduce((sum,i)=>sum+Math.floor(i/width),0)/cells.length;
  let xx=0, yy=0, xy=0;
  for(const i of cells){const x=i%width-cx,y=Math.floor(i/width)-cy;xx+=x*x;yy+=y*y;xy+=x*y;}
  xx/=cells.length; yy/=cells.length; xy/=cells.length;
  const det=xx*yy-xy*xy;
  let intersection=0,union=0;
  for(let i=0;i<width*height;i+=1){
    const x=i%width-cx,y=Math.floor(i/width)-cy;
    const ellipse=det>0 && (yy*x*x-2*xy*x*y+xx*y*y)/det<=4;
    const land=set.has(i);
    if(ellipse&&land)intersection+=1;
    if(ellipse||land)union+=1;
  }
  return intersection/union;
}

describe('macro landmass regression', () => {
  it('resolves diagonal cavities deterministically without deleting land', () => {
    const mask = new Uint8Array([1,0,0,1]);
    resolveDiagonalContacts(mask,2,2);
    expect([...mask]).toEqual([1,1,0,1]);
    resolveDiagonalContacts(mask,2,2);
    expect([...mask]).toEqual([1,1,0,1]);
  });
  it.each(PREVIEW_SEEDS)('seed %s has a non-elliptical macro silhouette and complete valid vectors', seed => {
    const spec={...VALID_PROMPT_TO_MAP_EXAMPLES[1],seed};
    // Complexity 1 and no archipelagos isolate macro shape, not noisy coastal detail.
    const macro=generateHeightfield({...spec,coastlineComplexity:1,archipelagos:false},64,64);
    const component=connectedLandComponents({width:64,height:64,cells:macro.landMask})[0];
    const iou=ellipseOverlap(component.indices,64,64);
    console.log(`Seed ${seed}: macro ellipse IoU=${iou.toFixed(3)}`);
    expect(iou).toBeLessThan(0.85);
    const first=generateGeography(spec);
    expect(first.map).toEqual(generateGeography(spec).map);
    expect(validateSpatialGeometry(first.map)).toEqual([]);
    const area=(feature:typeof first.map.features[number]) => feature.kind==='polygon'
      ?Math.abs(polygonSignedArea(feature.points))-(feature.holes??[]).reduce((sum,h)=>sum+Math.abs(polygonSignedArea(h)),0):0;
    for(const continent of first.map.features.filter(f=>f.kind==='polygon'&&f.geography?.role==='continent')) {
      const countryArea=first.map.features.filter(f=>f.kind==='polygon'&&f.geography?.role==='country'&&f.geography.parentId===continent.id).reduce((sum,f)=>sum+area(f),0);
      expect(countryArea).toBeCloseTo(area(continent),5);
    }
    const terrain=generateHeightfield(spec,256,256);
    const polygons=first.map.features.filter(f=>f.kind==='polygon');
    const landArea=polygons.filter(f=>f.geography?.role!=='country').reduce((sum,f)=>sum+
      Math.abs(polygonSignedArea(f.points))-(f.holes??[]).reduce((n,h)=>n+Math.abs(polygonSignedArea(h)),0),0);
    expect(landArea).toBeCloseTo(terrain.landMask.reduce((n,c)=>n+c,0)*1200*800/(256*256),5);
  },15000);
});

it('preserves every cell when a country boundary touches a lake at a single corner', async () => {
 const {extractCompleteMaskPolygons}=await import('./coastlines');
 const {isValidPolygonTopology,pointInPolygon}=await import('../geometry/polygons');
 const mask={width:3,height:3,cells:new Uint8Array([1,1,1,1,0,1,1,1,0])};
 const polygons=extractCompleteMaskPolygons(mask,300,300);
 expect(polygons.every(p=>isValidPolygonTopology(p.outer.points,p.holes.map(h=>h.points)))).toBe(true);
 expect(polygons.reduce((sum,p)=>sum+p.outer.area-p.holes.reduce((n,h)=>n+h.area,0),0)).toBe(70000);
 for(let i=0;i<9;i+=1){
   const point={x:(i%3)*100+50,y:Math.floor(i/3)*100+50};
   const membership=polygons.filter(p=>pointInPolygon(point,p.outer.points)&&!p.holes.some(h=>pointInPolygon(point,h.points))).length;
   expect(membership).toBe(mask.cells[i]);
 }
});

it.each([{count:1,coverage:0.55},{count:3,coverage:0.35},{count:12,coverage:0.1}])(
 'does not systematically regress to ellipses at $count continents and $coverage coverage', ({count,coverage}) => {
  const overlaps=PREVIEW_SEEDS.map(seed=>{
   const terrain=generateHeightfield({...VALID_PROMPT_TO_MAP_EXAMPLES[0],seed,continentCount:count,landCoverage:coverage,coastlineComplexity:1,archipelagos:false},64,64);
   const main=connectedLandComponents({width:64,height:64,cells:terrain.landMask})[0];
   return ellipseOverlap(main.indices,64,64);
  }).sort((a,b)=>a-b);
  expect(overlaps[2]).toBeLessThan(0.85);
 });
