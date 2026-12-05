"use client";

import { useEffect, useRef, useState } from "react";

import { CloudMaps } from "@/components/CloudMaps";
import { editorView, mergeEditorView, migrateV1, preflightDocumentLimits, validateV2, verifyInlineTerrain, type MapDocumentV2 } from "@/lib/map/v2";
import { TERRAIN_ALGORITHM_VERSION } from "@/lib/generation/heightfield";
import { featureIsEditable } from "@/lib/map/layers";
import { MapViewport } from "@/components/MapViewport";
import {
  parseMapDocument,
  serializeMapDocument,
} from "@/lib/map/serialization";
import { moveFeatureInDocument } from "@/lib/map/features";
import {
  isValidPolygon,
  updatePolygonRingVertex,
} from "@/lib/geometry/polygons";
import {
  validateSpatialGeometry,
  type SpatialDiagnostic,
} from "@/lib/geometry/spatialQa";
import {
  createHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from "@/lib/editor/history";
import {
  loadMapFromStorage,
  type KeyValueStorage,
} from "@/lib/persistence/mapStorage";
import { commitDocument, isPointInDocument } from "@/lib/editor/transactions";
import type { GenerationProgress } from "@/lib/generation/generateMap";
import type { WorkerResponse } from "@/lib/generation/generation.worker";
import { serializeMapToSvg } from "@/lib/export/mapSvg";
import {
  PROMPT_TO_MAP_SPEC_VERSION,
  PromptToMapSpecError,
  validatePromptToMapSpec,
} from "@/lib/ai/mapSpec";
import type { PromptToMapSpec } from "@/lib/ai/mapSpec";
import {
  GEOGRAPHY_PRESETS,
  TERRAIN_RESOLUTIONS,
  isGeographyPreset,
  isTerrainResolution,
  type GeographyPreset,
  type TerrainResolution,
} from "@/lib/map/types";
import type {
  LabelFeature,
  MapDocument,
  MapFeature,
  Point,
  PolygonFeature,
} from "@/lib/map/types";

const browserStorage: KeyValueStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

type EditorTool = "select" | "pan" | "draw" | "text";

interface MapEditorProps {
  initialMap: MapDocument;
}

function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

function featureById(
  map: MapDocument,
  featureId: string | null,
): MapFeature | undefined {
  return map.features.find((feature) => feature.id === featureId);
}

function constrainFeatureDelta(
  feature: MapFeature,
  delta: Point,
  map: MapDocument,
): Point {
  const points =
    feature.kind === "polygon"
      ? [feature.points, ...(feature.holes ?? [])].flat()
      : [feature.position];
  const minX = Math.min(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxX = Math.max(...points.map((point) => point.x));
  const maxY = Math.max(...points.map((point) => point.y));
  return {
    x: Math.max(-minX, Math.min(delta.x, map.width - maxX)),
    y: Math.max(-minY, Math.min(delta.y, map.height - maxY)),
  };
}

export function MapEditor({ initialMap }: MapEditorProps) {
  const [map, renderMap] = useState<MapDocument>(initialMap);
  const mapRef = useRef(initialMap);
  // Run event updates once, outside React's replayable state updater functions.
  function setMap(value: MapDocument | ((current: MapDocument) => MapDocument)) {
    const next = typeof value === "function" ? value(mapRef.current) : value;
    mapRef.current = next;
    renderMap(next);
  }
  const [tool, setTool] = useState<EditorTool>("select");
  const [drawingPoints, setDrawingPoints] = useState<Point[]>([]);
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(
    null,
  );
  const [labelText, setLabelText] = useState("");
  const [isGenerationOpen, setIsGenerationOpen] = useState(false);
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [generationPreset, setGenerationPreset] =
    useState<GeographyPreset>("continents");
  const [generationResolution, setGenerationResolution] =
    useState<TerrainResolution>(256);
  const [generationSeed, setGenerationSeed] = useState("18452");
  const [generationContinents, setGenerationContinents] = useState("3");
  const [generationRegions, setGenerationRegions] = useState("8");
  const [generationCoverage, setGenerationCoverage] = useState("0.35");
  const [generationComplexity, setGenerationComplexity] = useState("3");
  const [generationArchipelagoDensity, setGenerationArchipelagoDensity] =
    useState("0.3");
  const [generationRegionNames, setGenerationRegionNames] = useState("");
  const [generationSettlements, setGenerationSettlements] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPromptRequesting, setIsPromptRequesting] = useState(false);
  const [generationProgress, setGenerationProgress] =
    useState<GenerationProgress | null>(null);
  const [mapNameDraft, setMapNameDraft] = useState(map.name);
  const [message, setMessage] = useState<string | null>(null);
  const [spatialDiagnostics, setSpatialDiagnostics] = useState<
    SpatialDiagnostic[]
  >([]);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const contextPanelRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HistoryState<MapDocument> | null>(null);
  const featureDragStartRef = useRef<MapDocument | null>(null);
  const vertexDragStartRef = useRef<MapDocument | null>(null);
  const restoredStorageRef = useRef(false);
  const generationWorkerRef = useRef<Worker | null>(null);
  const generationRequestIdRef = useRef(0);
  const privateOwnerRef = useRef<string|null>(null);
  const storageKey = () => privateOwnerRef.current ? `atlasforge-private-${privateOwnerRef.current}` : "atlasforge-map-document";
  async function portableDocument(snapshot = mapRef.current) {
    return mergeEditorView(snapshot, snapshot.sourceV2 ?? null);
  }
  function applyCloudDocument(doc:MapDocumentV2, mode:'open'|'restore', owner?:string|null, clearCache=false) {
    if(clearCache && privateOwnerRef.current) {
      try { browserStorage.removeItem(storageKey()); } catch { /* The account key remains private, never loaded as guest data. */ }
    }
    privateOwnerRef.current=owner??null;
    const view=editorView(doc);
    if(mode==='restore') commitMap(view,"Restored working copy.");
    else { setMap(view); historyRef.current=createHistory(view); }
    setMapNameDraft(doc.name);setSelectedFeatureId(null);setDrawingPoints([]);
  }

  useEffect(
    () => () => {
      generationWorkerRef.current?.terminate();
    },
    [],
  );

  useEffect(() => {
    const storage = browserStorage;
    const result = loadMapFromStorage(storage);

    if (result.status === "empty") {
      restoredStorageRef.current = true;
      return;
    }

    if (result.status === "restored") {
      void (async () => {
        if(result.map.sourceV2)await verifyInlineTerrain(result.map.sourceV2);
        else {
          const original=storage.getItem("atlasforge-map-document");
          if(original && !storage.getItem("atlasforge-map-document:v1-backup"))storage.setItem("atlasforge-map-document:v1-backup",original);
        }
        const document=await portableDocument(result.map);
        const restored=editorView(document);
        setMap(restored);setMapNameDraft(restored.name);
        historyRef.current=createHistory(restored);
        restoredStorageRef.current=true;
      })().catch(()=>setMessage("Saved map recovery failed. Original storage was preserved; export your current map before retrying."));
      return;
    }

    if (result.status === "discarded") {
      queueMicrotask(() =>
        setMessage(
          result.reason === "unsupported"
            ? "Saved map version is unsupported. A new map was opened."
            : "Saved map data was malformed. A new map was opened.",
        ),
      );
      restoredStorageRef.current = true;
      return;
    }

    if (result.status === "unavailable") {
      queueMicrotask(() =>
        setMessage("Saved map storage is unavailable. Export JSON to preserve changes."),
      );
      restoredStorageRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!restoredStorageRef.current) {
      return;
    }
    let cancelled=false;
    const key=storageKey();
    void portableDocument(map).then(async document => {
      await verifyInlineTerrain(document);
      if(cancelled || key!==storageKey())return;
      browserStorage.setItem(key,JSON.stringify(document));
    }).catch(() => {
      if(!cancelled)setMessage("Autosave failed. Export JSON to preserve your map.");
    });
    return () => {cancelled=true;};
  }, [map]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSpatialDiagnostics(validateSpatialGeometry(map)),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const isTyping =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;
      const modifier = event.metaKey || event.ctrlKey;

      if (modifier && event.key.toLowerCase() === "z" && !isTyping) {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if (modifier && event.key.toLowerCase() === "y" && !isTyping) {
        event.preventDefault();
        redo();
        return;
      }

      if (isTyping) {
        return;
      }

      if (event.key === "Escape") {
        cancelActiveDrag();
        setTool("select");
        setDrawingPoints([]);
      } else if (tool === "draw" && event.key === "Enter") {
        finishDrawing();
      } else if (tool === "draw" && event.key === "Backspace") {
        setDrawingPoints((points) => points.slice(0, -1));
      } else if (event.key.toLowerCase() === "v") {
        setTool("select");
      } else if (event.key.toLowerCase() === "h") {
        setTool("pan");
      } else if (event.key.toLowerCase() === "p") {
        startDrawing();
      } else if (event.key.toLowerCase() === "t") {
        setTool("text");
      } else if (event.key === "Delete" || event.key === "Backspace") {
        deleteSelected();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    function dismissContextPanel(event: PointerEvent) {
      if (
        isContextOpen &&
        contextPanelRef.current &&
        !contextPanelRef.current.contains(event.target as Node)
      ) {
        setIsContextOpen(false);
      }
    }

    document.addEventListener("pointerdown", dismissContextPanel);
    return () => document.removeEventListener("pointerdown", dismissContextPanel);
  }, [isContextOpen]);

  function commitMap(nextMap: MapDocument, status?: string) {
    try {
      const history = commitDocument(mapRef.current, nextMap,
        historyRef.current ?? createHistory(mapRef.current));
      historyRef.current = history;
      setMap(history.present);
      setMapNameDraft(history.present.name);
      if (status) setMessage(status);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Edit rejected.");
    }
  }

  function updateMap(updater: (current: MapDocument) => MapDocument, status?: string) {
    commitMap(updater(mapRef.current), status);
  }

  function undo() {
    const history = historyRef.current;
    if (!history) {
      return;
    }

    const next = undoHistory(history);
    if (next === history) {
      return;
    }
    historyRef.current = next;
    setMap(next.present);
    setMapNameDraft(next.present.name);
    setMessage("Undid last change.");
  }

  function redo() {
    const history = historyRef.current;
    if (!history) {
      return;
    }

    const next = redoHistory(history);
    if (next === history) {
      return;
    }
    historyRef.current = next;
    setMap(next.present);
    setMapNameDraft(next.present.name);
    setMessage("Redid last change.");
  }

  function startDrawing() {
    setTool("draw");
    setDrawingPoints([]);
    setSelectedFeatureId(null);
    setIsContextOpen(false);
    setMessage("Click the map to add polygon points.");
  }

  function finishDrawing() {
    if (!isValidPolygon(drawingPoints)) {
      setMessage("Polygon needs three distinct points and a valid shape.");
      return;
    }

    commitMap(
      {
        ...map,
        features: [
          ...map.features,
          {
            kind: "polygon",
            id: createId("polygon"),
            name: `Region ${map.features.length + 1}`,
            points: drawingPoints,
            fill: "#B8D4A5",
            stroke: "#657F61",
          },
        ],
      },
      "Polygon added.",
    );
    setDrawingPoints([]);
    setTool("select");
  }

  function addLabel(position: Point) {
    const text = labelText.trim();

    if (!text) {
      setMessage("Enter label text first.");
      return;
    }

    commitMap(
      {
        ...map,
        features: [
          ...map.features,
          {
            kind: "label",
            id: createId("label"),
            text,
            position,
            fontSize: 24,
            color: "#353F39",
          },
        ],
      },
      "Label added.",
    );
    setLabelText("");
    setTool("select");
  }

  function deleteSelected() {
    if (!selectedFeatureId || !featureIsEditable(mapRef.current, selectedFeatureId)) {
      return;
    }

    updateMap(
      (current) => ({
        ...current,
        features: current.features.filter(
          (feature) => feature.id !== selectedFeatureId,
        ),
      }),
      "Object deleted.",
    );
    setSelectedFeatureId(null);
    setIsContextOpen(false);
  }

  function updateSelected(
    updater: (feature: MapFeature) => MapFeature,
    status?: string,
  ) {
    if (!selectedFeatureId || !featureIsEditable(mapRef.current, selectedFeatureId)) {
      return;
    }

    updateMap(
      (current) => ({
        ...current,
        features: current.features.map((feature) =>
          feature.id === selectedFeatureId ? updater(feature) : feature,
        ),
      }),
      status,
    );
  }

  function handleCanvasClick(point: Point) {
    if (!isPointInDocument(point, mapRef.current)) {
      setMessage("Choose a point inside the map.");
      return;
    }
    if (tool === "draw") {
      setDrawingPoints((points) => [...points, point]);
    } else if (tool === "text") {
      addLabel(point);
    } else if (tool === "select") {
      setSelectedFeatureId(null);
      setIsContextOpen(false);
    }
  }

  function handleFeatureMove(featureId: string, delta: Point) {
    if (!featureIsEditable(mapRef.current, featureId)) return;
    setMap((current) => {
      const feature = current.features.find((item) => item.id === featureId);
      if (!feature) {
        return current;
      }
      const constrainedDelta = constrainFeatureDelta(feature, delta, current);
      if (constrainedDelta.x === 0 && constrainedDelta.y === 0) {
        return current;
      }
      return {
        ...current,
        features: moveFeatureInDocument(
          current.features,
          featureId,
          constrainedDelta,
        ),
      };
    });
  }

  function handleFeatureDragStart() {
    featureDragStartRef.current = map;
  }

  function handleFeatureDragEnd() {
    const start = featureDragStartRef.current;
    featureDragStartRef.current = null;

    if (!start) {
      return;
    }

    setMap((current) => {
      if (serializeMapDocument(start) === serializeMapDocument(current)) {
        return current;
      }
      historyRef.current = commitDocument(start, current,
        historyRef.current ?? createHistory(start));
      return current;
    });
    setMessage("Object moved.");
  }

  function handleVertexDragStart() {
    vertexDragStartRef.current = map;
  }

  function handleVertexMove(
    featureId: string,
    vertexIndex: number,
    point: Point,
    ringIndex: number,
  ) {
    if (!featureIsEditable(mapRef.current, featureId)) return;
    if (
      point.x < 0 ||
      point.x > map.width ||
      point.y < 0 ||
      point.y > map.height
    ) {
      return;
    }
    setMap((current) => ({
      ...current,
      features: current.features.map((feature) => {
        if (feature.id !== featureId || feature.kind !== "polygon") {
          return feature;
        }
        const updated = updatePolygonRingVertex(
          feature.points,
          feature.holes ?? [],
          ringIndex,
          vertexIndex,
          point,
        );
        return updated
          ? {
              ...feature,
              points: updated.points,
              ...(feature.holes || updated.holes.length > 0
                ? { holes: updated.holes }
                : {}),
            }
          : feature;
      }),
    }));
  }

  function handleVertexDragEnd() {
    const start = vertexDragStartRef.current;
    vertexDragStartRef.current = null;
    if (!start) {
      return;
    }

    setMap((current) => {
      if (serializeMapDocument(start) === serializeMapDocument(current)) {
        return current;
      }
      historyRef.current = commitDocument(start, current,
        historyRef.current ?? createHistory(start));
      return current;
    });
    setMessage("Vertex moved.");
  }

  function cancelActiveDrag() {
    const start = vertexDragStartRef.current ?? featureDragStartRef.current;
    if (!start) {
      return;
    }
    setMap(start);
    vertexDragStartRef.current = null;
    featureDragStartRef.current = null;
    setMessage("Edit cancelled.");
  }

  async function saveMap() {
    try {
      if(!restoredStorageRef.current)throw new Error("Resolve storage recovery before overwriting local storage.");
      const document=await portableDocument();
      await verifyInlineTerrain(document);
      browserStorage.setItem(storageKey(),JSON.stringify(document));
      setMessage("Map saved locally. Use Cloud maps for a private cloud save.");
    } catch { setMessage("Save failed. Export JSON to preserve your map."); }
  }

  function getFormSpec(): PromptToMapSpec {
    const regionNames = generationRegionNames
      .split("\n")
      .map((name) => name.trim())
      .filter(Boolean);
    const settlements = generationSettlements
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, rawKind] = line.split("|").map((part) => part.trim());
        return { name, kind: rawKind || "town" };
      });
    return validatePromptToMapSpec({
      version: PROMPT_TO_MAP_SPEC_VERSION,
      seed: Number(generationSeed),
      continentCount: Number(generationContinents),
      landCoverage: Number(generationCoverage),
      coastlineComplexity: Number(generationComplexity),
      archipelagos: Number(generationArchipelagoDensity) > 0,
      archipelagoDensity: Number(generationArchipelagoDensity),
      regions: Number(generationRegions),
      preset: generationPreset,
      resolution: generationResolution,
      ...(regionNames.length > 0 ? { regionNames } : {}),
      settlements,
    });
  }

  function generateMap(spec: PromptToMapSpec, source: string) {
    if(mapRef.current.features.length && !window.confirm("Replace the current map with a generated world? This can be undone."))return;
    generationWorkerRef.current?.terminate();
    const requestId = ++generationRequestIdRef.current;
    const targetDocument=mapRef.current;
    const worker = new Worker(
      new URL("../lib/generation/generation.worker.ts", import.meta.url),
      { type: "module" },
    );
    generationWorkerRef.current = worker;
    setIsGenerating(true);
    setGenerationProgress({
      progress: 0,
      stage: "Starting terrain generation",
    });

    const finish = () => {
      worker.terminate();
      if (generationWorkerRef.current === worker) {
        generationWorkerRef.current = null;
      }
      setIsGenerating(false);
      setGenerationProgress(null);
    };

    worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.requestId !== requestId) {
        return;
      }
      if (response.type === "progress") {
        setGenerationProgress({
          progress: response.progress,
          stage: response.stage,
        });
      } else if (response.type === "success") {
        finish();
        void migrateV1(response.result.map).then(document => {
          if(requestId!==generationRequestIdRef.current)return;
          if(mapRef.current!==targetDocument){setMessage("Map changed while generating. Generated replacement was cancelled to preserve edits.");return;}
          const generated:MapDocumentV2={...document,generation:{algorithmVersion:TERRAIN_ALGORITHM_VERSION,spec:{...spec,preset:spec.preset??"continents",resolution:spec.resolution??generationResolution}}};
          commitMap(editorView(generated),`Generated ${response.result.ringCount} landmasses ${source}.`);
        }).catch(error=>setMessage(error instanceof Error?error.message:"Generated document migration failed."));
        setIsGenerationOpen(false);
      } else {
        finish();
        setMessage(`Geography generation failed: ${response.message}`);
      }
    });
    worker.addEventListener("error", (event) => {
      finish();
      setMessage(`Geography worker failed: ${event.message || "unknown error"}`);
    });
    worker.postMessage({
      type: "generate",
      requestId,
      spec,
      width: map.width,
      height: map.height,
      resolution: spec.resolution ?? generationResolution,
    });
  }

  function cancelGeneration() {
    generationRequestIdRef.current+=1;
    const worker = generationWorkerRef.current;
    if (!worker) {
      return;
    }
    worker.terminate();
    generationWorkerRef.current = null;
    setIsGenerating(false);
    setGenerationProgress(null);
    setMessage("Geography generation cancelled.");
  }

  function generateProcedurally() {
    try {
      generateMap(getFormSpec(), "procedurally.");
    } catch (error) {
      generationWorkerRef.current?.terminate();
      generationWorkerRef.current = null;
      setIsGenerating(false);
      setMessage(
        error instanceof PromptToMapSpecError
          ? error.message
          : error instanceof Error
            ? `Unable to start geography generation: ${error.message}`
            : "Generation settings are invalid.",
      );
    }
  }

  async function generateFromPrompt() {
    if (generationPrompt.trim().length === 0) {
      setMessage("Enter a prompt before requesting AI generation.");
      return;
    }
    setIsPromptRequesting(true);
    try {
      const session = await fetch('/api/auth').then(response => response.json());
      if (!session.csrfToken) throw new Error('Sign in before using AI generation.');
      const response = await fetch("/api/generate-map", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": session.csrfToken },
        body: JSON.stringify({ prompt: generationPrompt }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const errorMessage =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "AI map specification request failed.";
        throw new Error(errorMessage);
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("spec" in result)
      ) {
        throw new Error("AI response did not contain a map specification.");
      }
      const spec = validatePromptToMapSpec(result.spec);
      generateMap(spec, "from a validated prompt.");
    } catch (error) {
      setMessage(
        `AI generation unavailable: ${
          error instanceof Error ? error.message : "request failed"
        } Procedural generation remains available.`,
      );
    } finally {
      setIsPromptRequesting(false);
    }
  }

  async function exportMap() {
    try {
    const document=await portableDocument();
    await verifyInlineTerrain(document);
    downloadBlob(
      new Blob([JSON.stringify(document,null,2)], {
        type: "application/json",
      }),
      "json",
    );
    setMessage("Portable v2 map exported.");
    }catch(error){setMessage(error instanceof Error?error.message:"Map export failed.");}
  }

  function downloadBlob(blob: Blob, extension: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const filename =
      map.name
        .normalize("NFKD")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase() || "atlasforge-map";
    link.download = `${filename}.${extension}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  function exportSvg() {
    downloadBlob(
      new Blob([serializeMapToSvg(map)], {
        type: "image/svg+xml;charset=utf-8",
      }),
      "svg",
    );
    setMessage("SVG artwork exported.");
  }

  async function exportPng() {
    const pixelWidth=Math.max(1,Math.ceil(map.width)),pixelHeight=Math.max(1,Math.ceil(map.height));
    if(pixelWidth*pixelHeight>16777216){setMessage("PNG exceeds the 16,777,216 pixel export limit. Export JSON or SVG instead.");return;}
    const url = URL.createObjectURL(
      new Blob([serializeMapToSvg(map)], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("PNG export canvas is unavailable.");
      }
      context.drawImage(image, 0, 0, pixelWidth, pixelHeight);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error("PNG encoding failed."));
          }
        }, "image/png");
      });
      downloadBlob(blob, "png");
      setMessage(`PNG exported at ${pixelWidth}×${pixelHeight}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "PNG export failed.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function importMap(file: File | undefined) {
    if (!file) {
      return;
    }

    try {
      if(file.size>4*1024*1024)throw new Error("Import exceeds the 4 MiB operating limit. Original file was preserved.");
      const text=await file.text();
      const raw:unknown=JSON.parse(text);
      preflightDocumentLimits(raw,true);
      const document=typeof raw==='object'&&raw!==null&&'version' in raw&&raw.version===2
        ?validateV2(raw):await migrateV1(parseMapDocument(text));
      if(document.terrain?.data.kind==='asset')throw new Error("Import a self-contained JSON export with inline terrain.");
      await verifyInlineTerrain(document);
      const imported = editorView(document);
      commitMap(imported);
      setMessage("Map imported.");
      setMapNameDraft(imported.name);
      setSelectedFeatureId(null);
      setIsContextOpen(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to import map.",
      );
    }
  }

  function commitMapName() {
    const name = mapNameDraft.trim();
    if (!name || name === map.name) {
      setMapNameDraft(map.name);
      return;
    }
    commitMap({ ...map, name }, "Map name updated.");
  }

  const selectedFeature = featureById(map, selectedFeatureId);
  const invalidFeatureIds = new Set(
    spatialDiagnostics.flatMap((diagnostic) =>
      diagnostic.relatedFeatureId
        ? [diagnostic.featureId, diagnostic.relatedFeatureId]
        : [diagnostic.featureId],
    ),
  );
  const canUndo = Boolean(historyRef.current?.past.length);
  const canRedo = Boolean(historyRef.current?.future.length);

  return (
    <div className="relative h-full overflow-hidden bg-[#F7F5EF] text-[#353F39]">
      <CloudMaps getDocument={()=>portableDocument()} applyDocument={applyCloudDocument} getEditToken={()=>mapRef.current} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center px-3 pt-4 sm:pt-5">
        <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-full border border-[#353F39]/10 bg-white/95 p-1.5 shadow-[0_8px_30px_rgba(53,63,57,0.12)] backdrop-blur">
          <div className="flex items-center gap-2 whitespace-nowrap px-2.5">
            <span className="text-sm font-bold tracking-tight">AtlasForge</span>
            <input
              value={mapNameDraft}
              onChange={(event) => setMapNameDraft(event.target.value)}
              onBlur={commitMapName}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
              }}
              aria-label="Map name"
              className="w-24 rounded-md bg-[#F7F5EF] px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-[#8DB7B2] sm:w-32"
            />
          </div>
          <ToolbarButton active={tool === "select"} onClick={() => setTool("select")} label="Select (V)">
            ↖
          </ToolbarButton>
          <ToolbarButton active={tool === "pan"} onClick={() => setTool("pan")} label="Pan (H)">
            ✋
          </ToolbarButton>
          <ToolbarButton active={tool === "draw"} onClick={startDrawing} label="Polygon (P)">
            △
          </ToolbarButton>
          <ToolbarButton active={tool === "text"} onClick={() => setTool("text")} label="Text (T)">
            T
          </ToolbarButton>
          <div className="mx-1 h-6 w-px bg-[#353F39]/10" />
          <ToolbarButton disabled={!canUndo} onClick={undo} label="Undo">
            ↶
          </ToolbarButton>
          <ToolbarButton disabled={!canRedo} onClick={redo} label="Redo">
            ↷
          </ToolbarButton>
          <ToolbarButton onClick={saveMap} label="Save map">
            ↓
          </ToolbarButton>
          <ToolbarButton onClick={exportMap} label="Export JSON">
            ↑
          </ToolbarButton>
          <ToolbarButton onClick={exportSvg} label="Export SVG">
            S
          </ToolbarButton>
          <ToolbarButton onClick={() => void exportPng()} label="Export PNG">
            P
          </ToolbarButton>
          <ToolbarButton
            onClick={() => importInputRef.current?.click()}
            label="Import JSON"
          >
            ⇧
          </ToolbarButton>
          <ToolbarButton
            active={isGenerationOpen}
            onClick={() => setIsGenerationOpen((open) => !open)}
            label="Generate world"
          >
            G
          </ToolbarButton>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              void importMap(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </div>
      </div>

      {isGenerationOpen ? (
        <section
          aria-label="World generation settings"
          className="absolute left-3 top-20 z-20 max-h-[calc(100vh-7rem)] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-[#353F39]/10 bg-white p-4 shadow-[0_8px_30px_rgba(53,63,57,0.16)]"
        >
          <h2 className="text-sm font-bold">Generate a world</h2>
          <label className="mt-3 block text-xs font-medium">
            Prompt for AI specification
            <textarea
              value={generationPrompt}
              onChange={(event) => setGenerationPrompt(event.target.value)}
              maxLength={2_000}
              rows={3}
              placeholder="A three-continent world with scattered island chains"
              className="mt-1 w-full resize-y rounded-xl border border-[#353F39]/15 bg-[#F7F5EF] p-2 text-sm outline-none focus:ring-2 focus:ring-[#8DB7B2]"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <GenerationField
              label="Seed"
              value={generationSeed}
              onChange={setGenerationSeed}
              min={0}
              max={4_294_967_295}
            />
            <GenerationField
              label="Continents"
              value={generationContinents}
              onChange={setGenerationContinents}
              min={1}
              max={12}
            />
            <GenerationField
              label="Countries / regions"
              value={generationRegions}
              onChange={setGenerationRegions}
              min={1}
              max={40}
            />
            <GenerationField
              label="Land coverage"
              value={generationCoverage}
              onChange={setGenerationCoverage}
              min={0.1}
              max={0.9}
              step={0.01}
            />
            <GenerationField
              label="Coastline complexity"
              value={generationComplexity}
              onChange={setGenerationComplexity}
              min={1}
              max={5}
            />
            <GenerationField
              label="Archipelago density"
              value={generationArchipelagoDensity}
              onChange={setGenerationArchipelagoDensity}
              min={0}
              max={1}
              step={0.05}
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block text-xs font-medium">
              Geography preset
              <select
                value={generationPreset}
                onChange={(event) => {
                  if (isGeographyPreset(event.target.value)) {
                    setGenerationPreset(event.target.value);
                  }
                }}
                className="mt-1 w-full rounded-xl border border-[#353F39]/15 bg-[#F7F5EF] p-2 text-sm"
              >
                {GEOGRAPHY_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset.replaceAll("-", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium">
              Terrain resolution
              <select
                value={generationResolution}
                onChange={(event) => {
                  const resolution = Number(event.target.value);
                  if (isTerrainResolution(resolution)) {
                    setGenerationResolution(resolution);
                  }
                }}
                className="mt-1 w-full rounded-xl border border-[#353F39]/15 bg-[#F7F5EF] p-2 text-sm"
              >
                {TERRAIN_RESOLUTIONS.map((resolution) => (
                  <option key={resolution} value={resolution}>
                    {resolution} × {resolution}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-2 text-[11px] text-[#657F61]">
            256 is a fast preview; 512 is standard; 1024 is high detail. Terrain
            generation runs off the UI thread.
          </p>
          <label className="mt-3 block text-xs font-medium">
            Region names (one per line, optional)
            <textarea
              value={generationRegionNames}
              onChange={(event) => setGenerationRegionNames(event.target.value)}
              rows={2}
              className="mt-1 w-full rounded-xl border border-[#353F39]/15 bg-[#F7F5EF] p-2 text-sm outline-none focus:ring-2 focus:ring-[#8DB7B2]"
            />
          </label>
          <label className="mt-3 block text-xs font-medium">
            Settlements (name|town, city, or port; one per line)
            <textarea
              value={generationSettlements}
              onChange={(event) => setGenerationSettlements(event.target.value)}
              rows={2}
              placeholder={"Northwatch|city\nGreyhaven|port"}
              className="mt-1 w-full rounded-xl border border-[#353F39]/15 bg-[#F7F5EF] p-2 text-sm outline-none focus:ring-2 focus:ring-[#8DB7B2]"
            />
          </label>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={isGenerating || isPromptRequesting}
              onClick={() => void generateFromPrompt()}
              className="rounded-full border border-[#657F61] px-3 py-2 text-xs font-semibold text-[#657F61] hover:bg-[#657F61]/10 disabled:opacity-50"
            >
              {isPromptRequesting
                ? "Requesting…"
                : isGenerating
                  ? "Generating…"
                  : "Generate from prompt"}
            </button>
            <button
              type="button"
              disabled={isGenerating || isPromptRequesting}
              onClick={generateProcedurally}
              className="rounded-full bg-[#657F61] px-3 py-2 text-xs font-semibold text-white hover:bg-[#52684f] disabled:opacity-50"
            >
              Generate procedurally
            </button>
            {isGenerating ? (
              <button
                type="button"
                onClick={cancelGeneration}
                className="rounded-full border border-red-700 px-3 py-2 text-xs font-semibold text-red-700"
              >
                Cancel
              </button>
            ) : null}
          </div>
          {generationProgress ? (
            <div className="mt-3" role="status" aria-live="polite">
              <div className="flex justify-between text-xs">
                <span>{generationProgress.stage}</span>
                <span>{Math.round(generationProgress.progress * 100)}%</span>
              </div>
              <progress
                className="mt-1 w-full"
                max={1}
                value={generationProgress.progress}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      <MapViewport
        map={map}
        mode={tool}
        selectedFeatureId={selectedFeatureId ?? undefined}
        invalidFeatureIds={invalidFeatureIds}
        drawingPoints={drawingPoints}
        onSelectFeature={(featureId) => {
          setSelectedFeatureId(featureId);
          setIsContextOpen(featureId !== null);
          if (tool !== "select") {
            setTool("select");
          }
        }}
        onCanvasClick={handleCanvasClick}
        onMoveFeature={handleFeatureMove}
        onFeatureDragStart={handleFeatureDragStart}
        onFeatureDragEnd={handleFeatureDragEnd}
        onFeatureDragCancel={cancelActiveDrag}
        onMoveVertex={handleVertexMove}
        onVertexDragStart={handleVertexDragStart}
        onVertexDragEnd={handleVertexDragEnd}
        onVertexDragCancel={cancelActiveDrag}
        onFinishDrawing={finishDrawing}
        onCancelInteraction={cancelActiveDrag}
      />

      {tool === "draw" ? (
        <div className="absolute bottom-5 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-xs font-medium shadow-lg">
          Click to add points · Enter/double-click to finish · Esc to cancel ·{" "}
          <button type="button" className="font-bold text-[#657F61]" onClick={finishDrawing}>
            Finish polygon
          </button>
        </div>
      ) : null}

      {tool === "text" ? (
        <div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white p-1.5 shadow-lg">
          <input
            value={labelText}
            onChange={(event) => setLabelText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                setMessage("Click the map to place the label.");
              }
            }}
            placeholder="Type a label, then click map"
            aria-label="New label text"
            className="w-48 rounded-full bg-[#F7F5EF] px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-[#8DB7B2]"
          />
        </div>
      ) : null}

      {selectedFeature && isContextOpen ? (
        <div ref={contextPanelRef}>
          <ContextPanel
            feature={selectedFeature}
            onClose={() => {
              setIsContextOpen(false);
              setSelectedFeatureId(null);
            }}
            onDelete={deleteSelected}
            onUpdate={updateSelected}
          />
        </div>
      ) : null}
      {message ? (
        <div className="absolute bottom-5 right-4 z-10 rounded-full bg-white px-3 py-2 text-xs font-medium shadow-lg" role="status">
          {message}
        </div>
      ) : null}
      {spatialDiagnostics.length > 0 ? (
        <div
          className="absolute bottom-16 right-4 z-10 max-w-80 rounded-xl border border-[#C9463D]/30 bg-white px-3 py-2 text-xs shadow-lg"
          role="alert"
        >
          <strong className="text-[#A3352E]">
            Spatial QA: {spatialDiagnostics.length} issue(s)
          </strong>
          <ul className="mt-1 list-inside list-disc">
            {spatialDiagnostics.slice(0, 3).map((diagnostic, index) => (
              <li key={`${diagnostic.featureId}-${diagnostic.code}-${index}`}>
                {diagnostic.code}: {diagnostic.featureId}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ToolbarButton({
  active = false,
  disabled = false,
  label,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657F61] ${
        active
          ? "bg-[#657F61] text-white"
          : "text-[#353F39]/70 hover:bg-[#F7F5EF] hover:text-[#353F39]"
      } disabled:cursor-not-allowed disabled:opacity-30`}
    >
      {children}
    </button>
  );
}

function GenerationField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
  step?: number;
}) {
  return (
    <label className="block text-xs font-medium">
      {label}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border border-[#353F39]/15 bg-[#F7F5EF] px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-[#8DB7B2]"
      />
    </label>
  );
}

function ContextPanel({
  feature,
  onClose,
  onDelete,
  onUpdate,
}: {
  feature: MapFeature;
  onClose: () => void;
  onDelete: () => void;
  onUpdate: (
    updater: (feature: MapFeature) => MapFeature,
    status?: string,
  ) => void;
}) {
  return (
    <aside className="absolute right-4 top-20 z-10 w-64 rounded-2xl border border-[#353F39]/10 bg-white p-4 shadow-[0_12px_35px_rgba(53,63,57,0.14)]">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#353F39]/50">
          {feature.kind}
        </span>
        <button type="button" onClick={onClose} aria-label="Close object controls" className="text-lg text-[#353F39]/50">
          ×
        </button>
      </div>
      {feature.kind === "polygon" ? (
        <PolygonControls feature={feature} onUpdate={onUpdate} />
      ) : (
        <LabelControls feature={feature} onUpdate={onUpdate} />
      )}
      <button
        type="button"
        onClick={onDelete}
        className="mt-4 w-full rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
      >
        Delete object
      </button>
    </aside>
  );
}

function PolygonControls({
  feature,
  onUpdate,
}: {
  feature: PolygonFeature;
  onUpdate: (
    updater: (feature: MapFeature) => MapFeature,
    status?: string,
  ) => void;
}) {
  return (
    <>
      <label className="block text-xs font-medium text-[#353F39]/60">
        Name
        <input
          defaultValue={feature.name}
          onBlur={(event) =>
            onUpdate(
              (current) =>
                current.kind === "polygon"
                  ? { ...current, name: event.target.value.trim() || current.name }
                  : current,
              "Object renamed.",
            )
          }
          className="mt-1 w-full rounded-lg bg-[#F7F5EF] px-2.5 py-2 text-sm text-[#353F39] outline-none focus:ring-2 focus:ring-[#8DB7B2]"
        />
      </label>
      <ColorControl
        label="Fill"
        value={feature.fill}
        onChange={(fill) =>
          onUpdate(
            (current) => (current.kind === "polygon" ? { ...current, fill } : current),
            "Fill updated.",
          )
        }
      />
    </>
  );
}

function LabelControls({
  feature,
  onUpdate,
}: {
  feature: LabelFeature;
  onUpdate: (
    updater: (feature: MapFeature) => MapFeature,
    status?: string,
  ) => void;
}) {
  return (
    <>
      <label className="block text-xs font-medium text-[#353F39]/60">
        Text
        <input
          defaultValue={feature.text}
          onBlur={(event) =>
            onUpdate(
              (current) =>
                current.kind === "label"
                  ? { ...current, text: event.target.value.trim() || current.text }
                  : current,
              "Label updated.",
            )
          }
          className="mt-1 w-full rounded-lg bg-[#F7F5EF] px-2.5 py-2 text-sm text-[#353F39] outline-none focus:ring-2 focus:ring-[#8DB7B2]"
        />
      </label>
      <ColorControl
        label="Text color"
        value={feature.color}
        onChange={(color) =>
          onUpdate(
            (current) => (current.kind === "label" ? { ...current, color } : current),
            "Text color updated.",
          )
        }
      />
    </>
  );
}

function ColorControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="mt-3 flex items-center justify-between text-xs font-medium text-[#353F39]/60">
      {label}
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent"
      />
    </label>
  );
}
