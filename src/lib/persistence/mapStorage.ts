import { editorView, preflightDocumentLimits, validateV2 } from "../map/v2";
import {
  MapDocumentError,
  parseMapDocument,
  serializeMapDocument,
} from "../map/serialization";
import type { MapDocument } from "../map/types";

export const MAP_STORAGE_KEY = "atlasforge-map-document";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type MapLoadResult =
  | { status: "empty" }
  | { status: "restored"; map: MapDocument }
  | { status: "discarded"; reason: "malformed" | "unsupported" }
  | { status: "unavailable"; error: "read" | "write" };

export type MapSaveResult =
  | { status: "saved" }
  | { status: "unavailable"; error: "write" };

export function loadMapFromStorage(
  storage: KeyValueStorage,
  key = MAP_STORAGE_KEY,
): MapLoadResult {
  let saved: string | null;

  try {
    saved = storage.getItem(key);
  } catch {
    return { status: "unavailable", error: "read" };
  }

  if (saved === null) {
    return { status: "empty" };
  }

  try {
    const raw:unknown = JSON.parse(saved);
    preflightDocumentLimits(raw,true);
    return { status: "restored", map: typeof raw === "object" && raw !== null && "version" in raw && raw.version === 2
      ? editorView(validateV2(raw)) : parseMapDocument(saved) };
  } catch (error) {
    try {
      storage.setItem(`${key}:recovery`, saved);
      storage.removeItem(key);
    } catch {
      return { status: "unavailable", error: "write" };
    }

    return {
      status: "discarded",
      reason:
        error instanceof MapDocumentError &&
        error.path === "document.version"
          ? "unsupported"
          : "malformed",
    };
  }
}

export function saveMapToStorage(
  storage: KeyValueStorage,
  map: MapDocument,
  key = MAP_STORAGE_KEY,
): MapSaveResult {
  try {
    storage.setItem(key, serializeMapDocument(map));
    return { status: "saved" };
  } catch {
    return { status: "unavailable", error: "write" };
  }
}
