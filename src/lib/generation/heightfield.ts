import type { PromptToMapSpec } from "../ai/mapSpec";
import type { GeographyPreset } from "../map/types";
import { createSeededRandom } from "./noise";

export interface GeneratedHeightfield {
  width: number;
  height: number;
  elevations: Uint8Array;
  landMask: Uint8Array;
  landThreshold: number;
  landFraction: number;
}

export const TERRAIN_ALGORITHM_VERSION = "branched-crust-v2";

interface CrustSegment {
  ax: number; ay: number; bx: number; by: number;
  width: number;
}

interface NoiseOctave {
  frequency: number;
  values: Float32Array;
  stride: number;
}

function createNoiseOctaves(
  seed: number,
  frequencies: readonly number[],
): NoiseOctave[] {
  return frequencies.map((frequency, index) => {
    const random = createSeededRandom(
      (seed + (index + 1) * 0x9e3779b9) >>> 0,
    );
    const stride = frequency + 1;
    const values = new Float32Array(stride * stride);
    for (let point = 0; point < values.length; point += 1) {
      values[point] = random.next() * 2 - 1;
    }
    return { frequency, values, stride };
  });
}

function sampleNoise(
  octave: NoiseOctave,
  x: number,
  y: number,
): number {
  const scaledX = Math.min(x * octave.frequency, octave.frequency);
  const scaledY = Math.min(y * octave.frequency, octave.frequency);
  const x0 = Math.min(Math.floor(scaledX), octave.frequency - 1);
  const y0 = Math.min(Math.floor(scaledY), octave.frequency - 1);
  const tx = scaledX - x0;
  const ty = scaledY - y0;
  const smoothX = tx * tx * (3 - 2 * tx);
  const smoothY = ty * ty * (3 - 2 * ty);
  const topLeft = octave.values[y0 * octave.stride + x0];
  const topRight = octave.values[y0 * octave.stride + x0 + 1];
  const bottomLeft = octave.values[(y0 + 1) * octave.stride + x0];
  const bottomRight = octave.values[(y0 + 1) * octave.stride + x0 + 1];
  const top = topLeft + (topRight - topLeft) * smoothX;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * smoothX;
  return top + (bottom - top) * smoothY;
}

function fractalField(
  octaves: readonly NoiseOctave[],
  x: number,
  y: number,
): number {
  let value = 0;
  let amplitude = 1;
  let totalAmplitude = 0;
  for (const octave of octaves) {
    value += sampleNoise(octave, x, y) * amplitude;
    totalAmplitude += amplitude;
    amplitude *= 0.52;
  }
  return value / totalAmplitude;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Continents are networks of wandering crustal belts and asymmetric branches.
// There is no elliptical envelope or center-to-radius continent field.
function createCrust(spec: PromptToMapSpec, preset: GeographyPreset): CrustSegment[] {
  const random = createSeededRandom((spec.seed ^ 0x2a4f3c1d) >>> 0);
  const count = preset === "large-island" ? 1 : spec.continentCount;
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const scale = 1 / Math.sqrt(count);
  const segments: CrustSegment[] = [];
  for (let continent = 0; continent < count; continent += 1) {
    const column = continent % columns;
    const row = Math.floor(continent / columns);
    const vertical = random.next() > 0.5;
    const nodes: Array<{x:number;y:number}> = [];
    let bend = 0.3 + random.next() * 0.4;
    for (let step = 0; step < 6; step += 1) {
      bend = clamp(bend + (random.next() - 0.5) * 0.4, 0.18, 0.82);
      const along = 0.14 + step * 0.14;
      const x = vertical ? bend : along;
      const y = vertical ? along : bend;
      nodes.push({x:(column+x)/columns,y:(row+y)/rows});
    }
    const add = (a: {x:number;y:number}, b: {x:number;y:number}, width: number) =>
      segments.push({ax:a.x,ay:a.y,bx:b.x,by:b.y,width});
    for (let i = 1; i < nodes.length; i += 1) {
      add(nodes[i-1], nodes[i], scale * (0.035 + random.next()*0.045));
    }
    // Branches attach along the spine, never to a shared radial center.
    for (let branch = 0; branch < 3; branch += 1) {
      const start = nodes[1 + Math.floor(random.next()*4)];
      const side = branch % 2 === 0 ? -1 : 1;
      const tip = {
        x: clamp(start.x + (vertical ? side : random.next()-0.5)*0.28/columns,
          (column+0.08)/columns,(column+0.92)/columns),
        y: clamp(start.y + (vertical ? random.next()-0.5 : side)*0.28/rows,
          (row+0.08)/rows,(row+0.92)/rows),
      };
      add(start,tip,scale*(0.02+random.next()*0.035));
    }
  }
  const density = preset === "archipelago" ? Math.max(0.6,spec.archipelagoDensity??0.6)
    : spec.archipelagos ? spec.archipelagoDensity??0.35 : 0;
  for (let i = 0; i < Math.round(density*60); i += 1) {
    const x = 0.04+random.next()*0.92;
    const y = 0.04+random.next()*0.92;
    segments.push({ax:x,ay:y,bx:x+0.006,by:y+0.008,width:0.006+random.next()*0.009});
  }
  return segments;
}

function calculateElevation(
  x: number,
  y: number,
  spec: PromptToMapSpec,
  preset: GeographyPreset,
  crust: readonly CrustSegment[],
  macroOctaves: readonly NoiseOctave[],
  detailOctaves: readonly NoiseOctave[],
  warpOctaves: readonly NoiseOctave[],
): number {
  const warpX = sampleNoise(warpOctaves[0], x, y) * 0.055;
  const warpY = sampleNoise(warpOctaves[1], x, y) * 0.055;
  const macro = fractalField(macroOctaves, x, y);
  const detail = fractalField(detailOctaves, x, y);
  const warpedX = x + warpX;
  const warpedY = y + warpY;
  let elevation = -Infinity;
  for (const belt of crust) {
    const dx = belt.bx-belt.ax;
    const dy = belt.by-belt.ay;
    const t = clamp(((warpedX-belt.ax)*dx+(warpedY-belt.ay)*dy)/(dx*dx+dy*dy),0,1);
    const px=warpedX-(belt.ax+t*dx), py=warpedY-(belt.ay+t*dy);
    const distance = Math.sqrt(px*px+py*py);
    elevation = Math.max(elevation, belt.width-distance);
  }
  elevation += macro * 0.045;
  // Keep a water apron rather than letting a global percentile flood map edges.
  elevation -= Math.max(0,0.035-Math.min(x,1-x,y,1-y))*3;

  if (preset === "inland-sea") {
    const dx = (x - 0.5) / 0.19;
    const dy = (y - 0.5) / 0.14;
    elevation -= Math.max(0, 1 - Math.hypot(dx, dy)) * 0.72;
  }

  if (preset === "fractured-continents") {
    const fractureX = Math.abs(
      y - (0.5 + 0.22 * Math.sin(x * Math.PI * 2.4 + spec.seed)),
    );
    const fractureY = Math.abs(
      x - (0.5 + 0.18 * Math.sin(y * Math.PI * 2.1 + spec.seed * 0.7)),
    );
    elevation -= Math.max(0, 0.035 - fractureX) * 1.6;
    elevation -= Math.max(0, 0.025 - fractureY) * 1.35;
  }

  const detailAmplitude = 0.003 + spec.coastlineComplexity * 0.005;
  const fineDetail = sampleNoise(detailOctaves[detailOctaves.length-1], x, y);
  return elevation + detail * detailAmplitude + fineDetail * spec.coastlineComplexity ** 2 * 0.0008;
}

function chooseLandThreshold(
  elevations: Float32Array,
  coverage: number,
): { min: number; max: number; threshold: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of elevations) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (max === min) {
    throw new Error("Heightfield generation produced a constant elevation.");
  }

  const histogram = new Uint32Array(65_536);
  const range = max - min;
  for (const value of elevations) {
    const bin = Math.min(
      65_535,
      Math.floor(((value - min) / range) * 65_535),
    );
    histogram[bin] += 1;
  }

  const desiredLandCells = Math.max(
    1,
    Math.round(elevations.length * coverage),
  );
  let accumulated = 0;
  let thresholdBin = histogram.length - 1;
  while (thresholdBin > 0 && accumulated < desiredLandCells) {
    accumulated += histogram[thresholdBin];
    thresholdBin -= 1;
  }
  const threshold = min + ((thresholdBin + 1) / 65_535) * range;
  return { min, max, threshold };
}

// Remove checkerboard contacts before all components/countries are derived.
// A corner-touching cavity cannot be encoded as a valid strict polygon hole.
export function resolveDiagonalContacts(cells: Uint8Array, width: number, height: number): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (let y=0;y<height-1;y+=1) for(let x=0;x<width-1;x+=1) {
      const a=y*width+x, b=a+1, c=a+width, d=c+1;
      if (cells[a] && cells[d] && !cells[b] && !cells[c]) { cells[b]=1; changed=true; }
      else if (!cells[a] && !cells[d] && cells[b] && cells[c]) { cells[a]=1; changed=true; }
    }
  }
}

export function generateHeightfield(
  spec: PromptToMapSpec,
  width: number,
  height: number,
  onProgress?: (fraction: number) => void,
): GeneratedHeightfield {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 2 ||
    height < 2
  ) {
    throw new RangeError("Heightfield dimensions must be integers greater than one.");
  }

  const preset = spec.preset ?? "continents";
  const crust = createCrust(spec, preset);
  const macroOctaves = createNoiseOctaves(spec.seed, [2, 4, 7, 11]);
  const detailFrequencies = [13, 21, 34, 55, 89].slice(
    0,
    1 + spec.coastlineComplexity,
  );
  const detailOctaves = createNoiseOctaves(spec.seed ^ 0x6a09e667, detailFrequencies);
  const warpOctaves = createNoiseOctaves(spec.seed ^ 0xbb67ae85, [3, 5]);
  const values = new Float32Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const normalizedY = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      values[y * width + x] = calculateElevation(
        x / (width - 1),
        normalizedY,
        spec,
        preset,
        crust,
        macroOctaves,
        detailOctaves,
        warpOctaves,
      );
    }
    if (y % Math.max(1, Math.floor(height / 64)) === 0) {
      onProgress?.(y / height);
    }
  }
  onProgress?.(1);

  const { min, max, threshold } = chooseLandThreshold(
    values,
    spec.landCoverage,
  );
  const elevations = new Uint8Array(values.length);
  const landMask = new Uint8Array(values.length);
  let landCount = 0;
  for (let index = 0; index < values.length; index += 1) {
    elevations[index] = Math.round(((values[index] - min) / (max - min)) * 255);
    if (values[index] >= threshold) {
      landMask[index] = 1;
      landCount += 1;
    }
  }
  resolveDiagonalContacts(landMask, width, height);
  landCount = landMask.reduce((sum,cell) => sum+cell,0);
  const landThreshold = Math.round(((threshold - min) / (max - min)) * 255);

  return {
    width,
    height,
    elevations,
    landMask,
    landThreshold,
    landFraction: landCount / values.length,
  };
}
