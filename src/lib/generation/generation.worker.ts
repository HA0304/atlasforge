import { generateGeography } from "./generateMap";
import type { PromptToMapSpec } from "../ai/mapSpec";
import type { TerrainResolution } from "../map/types";

interface GenerateRequest {
  type: "generate";
  requestId: number;
  spec: PromptToMapSpec;
  width: number;
  height: number;
  resolution: TerrainResolution;
}

type WorkerResponse =
  | {
      type: "progress";
      requestId: number;
      progress: number;
      stage: string;
    }
  | {
      type: "success";
      requestId: number;
      result: ReturnType<typeof generateGeography>;
    }
  | {
      type: "error";
      requestId: number;
      message: string;
    };

self.addEventListener(
  "message",
  (event: MessageEvent<GenerateRequest>) => {
    const request = event.data;
    if (request.type !== "generate") {
      return;
    }
    try {
      const result = generateGeography(
        request.spec,
        request.width,
        request.height,
        {
          resolution: request.resolution,
          onProgress: ({ progress, stage }) => {
            self.postMessage({
              type: "progress",
              requestId: request.requestId,
              progress,
              stage,
            } satisfies WorkerResponse);
          },
        },
      );
      self.postMessage({
        type: "success",
        requestId: request.requestId,
        result,
      } satisfies WorkerResponse);
    } catch (error) {
      self.postMessage({
        type: "error",
        requestId: request.requestId,
        message:
          error instanceof Error ? error.message : "Geography generation failed.",
      } satisfies WorkerResponse);
    }
  },
);

export type { WorkerResponse };
