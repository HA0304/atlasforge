import type { PromptToMapSpec } from "../ai/mapSpec";
import { generateHeightfield } from "./heightfield";

export interface LandMask {
  width: number;
  height: number;
  cells: boolean[] | Uint8Array;
}

export interface MaskOptions {
  width: number;
  height: number;
}

export function generateLandMask(
  spec: PromptToMapSpec,
  options: MaskOptions,
): LandMask {
  const generated = generateHeightfield(spec, options.width, options.height);
  return {
    width: generated.width,
    height: generated.height,
    cells: generated.landMask,
  };
}
