import type { Point } from "../map/types";
import {
  isValidPolygon,
  isValidPolygonTopology,
  pointInPolygon,
  polygonSignedArea,
} from "../geometry/polygons";
import type { LandMask } from "./mask";
import type { LandComponent } from "./partition";
import { chaikinSmooth, simplifyRing } from "./smoothing";

export interface CoastlineRing {
  points: Point[];
  area: number;
  signedArea?: number;
}

export interface CoastlinePolygon {
  outer: CoastlineRing;
  holes: CoastlineRing[];
}

interface Segment {
  start: Point;
  end: Point;
}

function pointKey(point: Point): string {
  return `${Math.round(point.x * 100_000)}:${Math.round(point.y * 100_000)}`;
}

function traceSegments(
  segments: Segment[],
  worldWidth: number,
  worldHeight: number,
  tolerance = 0,
): CoastlineRing[] {
  const starts = new Map<string, Segment[]>();
  for (const segment of segments) {
    const key = pointKey(segment.start);
    const entries = starts.get(key);
    if (entries) {
      entries.push(segment);
    } else {
      starts.set(key, [segment]);
    }
  }

  const rings: Point[][] = [];
  const consumed = new Set<string>();
  for (const segment of segments) {
    const segmentKey = `${pointKey(segment.start)}>${pointKey(segment.end)}`;
    if (consumed.has(segmentKey)) {
      continue;
    }
    const ring: Point[] = [segment.start];
    let current = segment;
    let guard = 0;
    while (guard < segments.length * 2) {
      guard += 1;
      consumed.add(`${pointKey(current.start)}>${pointKey(current.end)}`);
      ring.push(current.end);
      if (pointKey(current.end) === pointKey(ring[0])) {
        break;
      }
      const candidates = starts.get(pointKey(current.end)) ?? [];
      // At a diagonal grid contact follow the rightmost outgoing edge. The
      // land is on our right; insertion order can join two rings into a bow-tie.
      const incoming = {x:current.end.x-current.start.x,y:current.end.y-current.start.y};
      const turn = (edge: Segment) => {
        const dx = edge.end.x-edge.start.x, dy = edge.end.y-edge.start.y;
        return Math.atan2(incoming.x*dy-incoming.y*dx,incoming.x*dx+incoming.y*dy);
      };
      const next = candidates.filter(candidate => !consumed.has(
        `${pointKey(candidate.start)}>${pointKey(candidate.end)}`,
      )).sort((a,b) => turn(b)-turn(a))[0];
      if (!next) {
        break;
      }
      current = next;
    }
    if (
      ring.length >= 4 &&
      pointKey(ring[0]) === pointKey(ring[ring.length - 1])
    ) {
      ring.pop();
      if (ring.length >= 3) {
        rings.push(ring);
      }
    }
  }

  const ringsWithArea = rings.map((rawPoints) => {
    const boundedPoints = rawPoints
      .map((point) => ({
        x: Math.max(0, Math.min(worldWidth, point.x)),
        y: Math.max(0, Math.min(worldHeight, point.y)),
      }))
      .filter(
        (point, index, points) =>
          index === 0 ||
          point.x !== points[index - 1].x ||
          point.y !== points[index - 1].y,
      );
    if (
      boundedPoints.length > 1 &&
      pointKey(boundedPoints[0]) === pointKey(boundedPoints[boundedPoints.length - 1])
    ) {
      boundedPoints.pop();
    }
    const simplified = tolerance > 0
      ? simplifyRing(boundedPoints, tolerance)
      : boundedPoints;
    const smoothed = tolerance > 0
      ? chaikinSmooth(simplified, 1)
      : simplified;
    const points =
      smoothed.length >= 3 &&
      isValidPolygon(smoothed)
        ? smoothed
        : simplified;
    const signedArea = polygonSignedArea(points);
    return { points, area: Math.abs(signedArea), signedArea };
  });
  for (const ring of ringsWithArea) {
    const nestingDepth = ringsWithArea.filter(
      (candidate) =>
        candidate.area > ring.area &&
        pointInPolygon(ring.points[0], candidate.points),
    ).length;
    const shouldBePositive = nestingDepth % 2 === 0;
    if ((ring.signedArea > 0) !== shouldBePositive) {
      ring.points.reverse();
      ring.signedArea = -ring.signedArea;
    }
  }

  return ringsWithArea.filter(
    (ring) =>
      ring.area > 1e-8 &&
      isValidPolygon(ring.points) &&
      ring.points.every(
        (point) =>
          point.x >= 0 &&
          point.x <= worldWidth &&
          point.y >= 0 &&
          point.y <= worldHeight,
      ),
  );
}

export function extractMarchingSquares(
  mask: LandMask,
  worldWidth: number,
  worldHeight: number,
): CoastlineRing[] {
  const cellWidth = worldWidth / mask.width;
  const cellHeight = worldHeight / mask.height;
  const segments: Segment[] = [];

  for (let row = 0; row < mask.height; row += 1) {
    for (let column = 0; column < mask.width; column += 1) {
      const land = mask.cells[row * mask.width + column];
      if (!land) {
        continue;
      }

      const x = column * cellWidth;
      const y = row * cellHeight;
      const right = column + 1;
      const bottom = row + 1;
      const landAt = (nextRow: number, nextColumn: number) =>
        nextRow >= 0 &&
        nextRow < mask.height &&
        nextColumn >= 0 &&
        nextColumn < mask.width &&
        mask.cells[nextRow * mask.width + nextColumn];

      if (!landAt(row - 1, column)) {
        segments.push({
          start: { x, y },
          end: { x: right * cellWidth, y },
        });
      }
      if (!landAt(row, column + 1)) {
        segments.push({
          start: { x: right * cellWidth, y },
          end: { x: right * cellWidth, y: bottom * cellHeight },
        });
      }
      if (!landAt(row + 1, column)) {
        segments.push({
          start: { x: right * cellWidth, y: bottom * cellHeight },
          end: { x, y: bottom * cellHeight },
        });
      }
      if (!landAt(row, column - 1)) {
        segments.push({
          start: { x, y: bottom * cellHeight },
          end: { x, y },
        });
      }
    }
  }

  return traceSegments(segments, worldWidth, worldHeight);
}

export function extractLandComponentBoundaryRings(
  component: LandComponent,
  worldWidth: number,
  worldHeight: number,
): CoastlineRing[] {
  const cellWidth = worldWidth / component.width;
  const cellHeight = worldHeight / component.height;
  const segments: Segment[] = [];
  for (const index of component.indices) {
    const column = index % component.width;
    const row = Math.floor(index / component.width);
    const x = column * cellWidth;
    const y = row * cellHeight;
    const right = x + cellWidth;
    const bottom = y + cellHeight;
    const landAt = (nextRow: number, nextColumn: number) => {
      if (
        nextRow < 0 ||
        nextRow >= component.height ||
        nextColumn < 0 ||
        nextColumn >= component.width
      ) {
        return false;
      }
      return (
        component.labels[nextRow * component.width + nextColumn] ===
        component.componentId
      );
    };
    if (!landAt(row - 1, column)) {
      segments.push({ start: { x, y }, end: { x: right, y } });
    }
    if (!landAt(row, column + 1)) {
      segments.push({ start: { x: right, y }, end: { x: right, y: bottom } });
    }
    if (!landAt(row + 1, column)) {
      segments.push({ start: { x: right, y: bottom }, end: { x, y: bottom } });
    }
    if (!landAt(row, column - 1)) {
      segments.push({ start: { x, y: bottom }, end: { x, y } });
    }
  }
  return traceSegments(segments, worldWidth, worldHeight);
}

export function extractHeightfieldComponentRings(
  component: LandComponent,
  elevations: Uint8Array,
  threshold: number,
  worldWidth: number,
  worldHeight: number,
): CoastlineRing[] {
  const { width, height, bounds } = component;
  const stepX = worldWidth / width;
  const stepY = worldHeight / height;
  const waterValue = threshold - 0.5;
  const landValue = threshold + 0.5;
  const valueAt = (paddedX: number, paddedY: number): number => {
    const x = paddedX - 1;
    const y = paddedY - 1;
    if (x < 0 || x >= width || y < 0 || y >= height) {
      return waterValue;
    }
    const index = y * width + x;
    if (component.labels[index] !== component.componentId) {
      return waterValue;
    }
    return Math.max(landValue, elevations[index]);
  };
  const pointOnEdge = (
    first: Point,
    second: Point,
    firstValue: number,
    secondValue: number,
  ): Point => {
    const difference = secondValue - firstValue;
    const fraction =
      difference === 0
        ? 0.5
        : Math.max(0, Math.min(1, (threshold - firstValue) / difference));
    return {
      x: first.x + (second.x - first.x) * fraction,
      y: first.y + (second.y - first.y) * fraction,
    };
  };
  const segments: Segment[] = [];

  for (let y = bounds.minY; y <= bounds.maxY + 1; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX + 1; x += 1) {
      const left = (x - 0.5) * stepX;
      const right = left + stepX;
      const top = (y - 0.5) * stepY;
      const bottom = top + stepY;
      const topLeft = { x: left, y: top };
      const topRight = { x: right, y: top };
      const bottomRight = { x: right, y: bottom };
      const bottomLeft = { x: left, y: bottom };
      const tl = valueAt(x, y);
      const tr = valueAt(x + 1, y);
      const br = valueAt(x + 1, y + 1);
      const bl = valueAt(x, y + 1);
      const code =
        (tl >= threshold ? 1 : 0) |
        (tr >= threshold ? 2 : 0) |
        (br >= threshold ? 4 : 0) |
        (bl >= threshold ? 8 : 0);
      if (code === 0 || code === 15) {
        continue;
      }

      const edgePoints = {
        top: pointOnEdge(topLeft, topRight, tl, tr),
        right: pointOnEdge(topRight, bottomRight, tr, br),
        bottom: pointOnEdge(bottomLeft, bottomRight, bl, br),
        left: pointOnEdge(topLeft, bottomLeft, tl, bl),
      };
      const add = (from: keyof typeof edgePoints, to: keyof typeof edgePoints) =>
        segments.push({
          start: edgePoints[from],
          end: edgePoints[to],
        });
      const centerIsLand = (tl + tr + br + bl) / 4 >= threshold;
      switch (code) {
        case 1: add("top", "left"); break;
        case 2: add("right", "top"); break;
        case 3: add("right", "left"); break;
        case 4: add("bottom", "right"); break;
        case 5:
          if (centerIsLand) {
            add("top", "right");
            add("bottom", "left");
          } else {
            add("top", "left");
            add("bottom", "right");
          }
          break;
        case 6: add("bottom", "top"); break;
        case 7: add("bottom", "left"); break;
        case 8: add("left", "bottom"); break;
        case 9: add("top", "bottom"); break;
        case 10:
          if (centerIsLand) {
            add("top", "left");
            add("right", "bottom");
          } else {
            add("top", "right");
            add("bottom", "left");
          }
          break;
        case 11: add("right", "bottom"); break;
        case 12: add("left", "right"); break;
        case 13: add("top", "right"); break;
        case 14: add("left", "top"); break;
      }
    }
  }
  return traceSegments(
    segments,
    worldWidth,
    worldHeight,
    Math.min(stepX, stepY) * 0.25,
  );
}

export function groupCoastlineRings(
  rings: CoastlineRing[],
): CoastlinePolygon[] {
  const outers = rings
    .filter((ring) => (ring.signedArea ?? ring.area) > 0)
    .sort((left, right) => right.area - left.area)
    .map((outer) => ({ outer, holes: [] as CoastlineRing[] }));
  const holes = rings.filter((ring) => (ring.signedArea ?? ring.area) < 0);

  for (const hole of holes) {
    const owner = outers
      .filter((candidate) =>
        pointInPolygon(hole.points[0], candidate.outer.points),
      )
      .sort((left, right) => left.outer.area - right.outer.area)[0];
    if (owner) {
      owner.holes.push(hole);
    }
  }
  return outers;
}

// A raster country can meet a lake at one corner. A single strict polygon then
// has a touching hole/boundary and is invalid. Split only those masks at exact
// grid edges, retaining the entire assigned area as stable multipart geometry.
export function extractCompleteMaskPolygons(
  mask: LandMask,
  worldWidth: number,
  worldHeight: number,
): CoastlinePolygon[] {
  const polygons = groupCoastlineRings(extractMarchingSquares(mask, worldWidth, worldHeight));
  const indices: number[] = [];
  let minX=mask.width,minY=mask.height,maxX=0,maxY=0;
  for(let i=0;i<mask.cells.length;i+=1)if(mask.cells[i]){
    indices.push(i);const x=i%mask.width,y=Math.floor(i/mask.width);
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  if(!indices.length)return [];
  const expected=indices.length*worldWidth*worldHeight/(mask.width*mask.height);
  const actual=polygons.reduce((sum,polygon)=>sum+polygon.outer.area-polygon.holes.reduce((n,hole)=>n+hole.area,0),0);
  if(Math.abs(expected-actual)<=Math.max(1e-7,expected*1e-10) && polygons.every(p=>isValidPolygonTopology(p.outer.points,p.holes.map(h=>h.points))))return polygons;
  const horizontal=maxX-minX>=maxY-minY;
  const middle=Math.floor(horizontal?(minX+maxX)/2:(minY+maxY)/2);
  if(minX===maxX&&minY===maxY)throw new Error('Unable to preserve a land cell in country contours.');
  const left=new Uint8Array(mask.cells.length),right=new Uint8Array(mask.cells.length);
  for(const i of indices){const coordinate=horizontal?i%mask.width:Math.floor(i/mask.width);(coordinate<=middle?left:right)[i]=1;}
  return [left,right].flatMap(cells=>extractCompleteMaskPolygons({...mask,cells},worldWidth,worldHeight));
}
