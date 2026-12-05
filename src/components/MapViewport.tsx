"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  fitViewport,
  resizeViewport,
  screenToWorld,
  type Size,
  type Vec2,
  type Viewport,
} from "@/lib/geometry/transforms";
import {
  panViewport,
  resetViewport,
  zoomViewportAtCenter,
  zoomViewportAtPointer,
} from "@/lib/geometry/viewport";
import {
  CoastlineOutline,
  MapFeature,
  polygonPathForFeature,
  TerrainRelief,
} from "@/components/MapFeature";
import { featureIsEditable, visibleFeatures } from "@/lib/map/layers";
import { isPointInDocument } from "@/lib/editor/transactions";
import { updatePolygonRingVertex } from "@/lib/geometry/polygons";
import type { MapDocument, PolygonFeature } from "@/lib/map/types";

const INITIAL_SIZE: Size = { width: 0, height: 0 };
const INITIAL_VIEWPORT: Viewport = { x: 0, y: 0, scale: 1 };
const VIEWPORT_PADDING = 48;

export interface MapViewportProps {
  map: MapDocument;
  appearance?: "studio" | "sandbox";
  mode?: "select" | "pan" | "draw" | "text";
  selectedFeatureId?: string;
  invalidFeatureIds?: ReadonlySet<string>;
  drawingPoints?: Vec2[];
  onSelectFeature?: (featureId: string | null) => void;
  onCanvasClick?: (point: Vec2) => void;
  onMoveFeature?: (featureId: string, delta: Vec2) => void;
  onFeatureDragStart?: (featureId: string) => void;
  onFeatureDragEnd?: () => void;
  onFeatureDragCancel?: () => void;
  onMoveVertex?: (
    featureId: string,
    vertexIndex: number,
    point: Vec2,
    ringIndex: number,
  ) => void;
  onVertexDragStart?: (
    featureId: string,
    vertexIndex: number,
    ringIndex: number,
  ) => void;
  onVertexDragEnd?: () => void;
  onVertexDragCancel?: () => void;
  onDrawingPreview?: (point: Vec2 | null) => void;
  onFinishDrawing?: () => void;
  onCancelInteraction?: () => void;
}

export function MapViewport({
  map,
  appearance = "sandbox",
  mode = "pan",
  selectedFeatureId,
  invalidFeatureIds,
  drawingPoints = [],
  onSelectFeature,
  onCanvasClick,
  onMoveFeature,
  onFeatureDragStart,
  onFeatureDragEnd,
  onFeatureDragCancel,
  onMoveVertex,
  onVertexDragStart,
  onVertexDragEnd,
  onVertexDragCancel,
  onDrawingPreview,
  onFinishDrawing,
  onCancelInteraction,
}: MapViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef<Size>(INITIAL_SIZE);
  const hasMeasuredRef = useRef(false);
  const interactionRef = useRef<
    | { kind: "pan"; pointerId: number; last: Vec2 }
    | {
        kind: "feature";
        pointerId: number;
        featureId: string;
        element: SVGGElement;
        start: Vec2;
        scale: number;
        delta: Vec2;
      }
    | {
        kind: "vertex";
        pointerId: number;
        featureId: string;
        vertexIndex: number;
        ringIndex: number;
        element: SVGGElement;
        feature: PolygonFeature;
        startPoint: Vec2;
        lastPoint: Vec2;
      }
    | null
  >(null);
  const spaceRef = useRef(false);
  const suppressClickRef = useRef(false);
  const [size, setSize] = useState<Size>(INITIAL_SIZE);
  const [viewport, setViewport] = useState<Viewport>(INITIAL_VIEWPORT);
  const [isPanning, setIsPanning] = useState(false);
  const [drawingPreviewPoint, setDrawingPreviewPoint] = useState<Vec2 | null>(
    null,
  );

  const renderVertexPreview = useCallback(
    (
      interaction: Extract<
        NonNullable<typeof interactionRef.current>,
        { kind: "vertex" }
      >,
      point: Vec2,
    ): boolean => {
      if (
        point.x < 0 ||
        point.x > map.width ||
        point.y < 0 ||
        point.y > map.height
      ) {
        return false;
      }
      const updated = updatePolygonRingVertex(
        interaction.feature.points,
        interaction.feature.holes ?? [],
        interaction.ringIndex,
        interaction.vertexIndex,
        point,
      );
      if (!updated) {
        return false;
      }

      const preview: PolygonFeature = {
        ...interaction.feature,
        points: updated.points,
        ...(interaction.feature.holes || updated.holes.length > 0
          ? { holes: updated.holes }
          : {}),
      };
      const path = polygonPathForFeature(preview);
      interaction.element
        .querySelector<SVGPathElement>("[data-map-feature-shape]")
        ?.setAttribute("d", path);
      interaction.element
        .querySelector<SVGPathElement>("[data-map-selection-outline]")
        ?.setAttribute("d", path);

      interaction.element
        .querySelectorAll<SVGCircleElement>("[data-vertex-handle]")
        .forEach((handle) => {
          const ringIndex = Number(handle.dataset.ringIndex);
          const vertexIndex = Number(handle.dataset.vertexIndex);
          const ring =
            ringIndex === 0 ? preview.points : preview.holes?.[ringIndex - 1];
          const nextPosition = ring?.[vertexIndex];
          if (nextPosition) {
            handle.setAttribute("cx", String(nextPosition.x));
            handle.setAttribute("cy", String(nextPosition.y));
            handle.setAttribute("transform", `translate(${nextPosition.x} ${nextPosition.y}) scale(${1 / viewport.scale}) translate(${-nextPosition.x} ${-nextPosition.y})`);
          }
        });
      return true;
    },
    [map.height, map.width, viewport.scale],
  );

  const restoreVertexPreview = useCallback(
    (
      interaction: Extract<
        NonNullable<typeof interactionRef.current>,
        { kind: "vertex" }
      >,
    ) => {
      renderVertexPreview(interaction, interaction.startPoint);
    },
    [renderVertexPreview],
  );

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (!entry) {
        return;
      }

      const nextSize: Size = {
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      };
      if (nextSize.width <= 0 || nextSize.height <= 0) return;
      const previousSize = sizeRef.current;
      // React may replay updater functions. Consume this ref outside the
      // updater so both evaluations choose the same initial-fit calculation.
      const firstMeasurement = !hasMeasuredRef.current;
      hasMeasuredRef.current = true;
      sizeRef.current = nextSize;
      setSize(nextSize);
      setViewport((current) => {
        if (firstMeasurement) {
          return fitViewport(
            { x: 0, y: 0, width: map.width, height: map.height },
            nextSize,
            VIEWPORT_PADDING,
          );
        }
        return resizeViewport(current, previousSize, nextSize);
      });
    });

    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [map.width, map.height]);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();

      const bounds = container.getBoundingClientRect();
      const pointer = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      };

      setViewport((current) =>
        zoomViewportAtPointer(
          current,
          pointer,
          event.deltaY,
          event.deltaMode,
        ),
      );
    };

    container.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, []);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      const interaction = interactionRef.current;
      if (event.key !== "Escape" || !interaction) {
        return;
      }

      if (interaction.kind === "feature") {
        interaction.element.removeAttribute("transform");
      } else if (interaction.kind === "vertex") {
        restoreVertexPreview(interaction);
      }
      interactionRef.current = null;
      if (containerRef.current?.hasPointerCapture(interaction.pointerId)) {
        containerRef.current.releasePointerCapture(interaction.pointerId);
      }
      setIsPanning(false);
      onCancelInteraction?.();
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onCancelInteraction, restoreVertexPreview]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.code === 'Space' && !target?.closest('input,textarea,select,[contenteditable=true]')) {
        event.preventDefault(); spaceRef.current = true;
      }
    };
    const up = (event: KeyboardEvent) => { if (event.code === 'Space') spaceRef.current = false; };
    const blur = () => { spaceRef.current = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);

  function zoomAtCenter(factor: number) {
    setViewport((current) => zoomViewportAtCenter(current, size, factor));
  }

  function resetView() {
    setViewport(
      resetViewport(
        { width: map.width, height: map.height },
        size,
        VIEWPORT_PADDING,
      ),
    );
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (mode !== "pan" && !spaceRef.current && event.button !== 1) {
      return;
    }

    if ((event.button !== 0 && event.button !== 1) || interactionRef.current !== null) {
      return;
    }

    event.preventDefault();
    suppressClickRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      last: { x: event.clientX, y: event.clientY },
    };
    setIsPanning(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (mode === "draw" && interactionRef.current === null) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const point = screenToWorld(
        { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
        viewport,
      );
      setDrawingPreviewPoint(point);
      onDrawingPreview?.(point);
    }

    const interaction = interactionRef.current;

    if (interaction?.kind === "feature" && interaction.pointerId === event.pointerId) {
      const delta: Vec2 = {
        x: (event.clientX - interaction.start.x) / interaction.scale,
        y: (event.clientY - interaction.start.y) / interaction.scale,
      };
      interaction.delta = delta;
      interaction.element.setAttribute(
        "transform",
        `translate(${delta.x} ${delta.y})`,
      );
      return;
    }

    if (interaction?.kind === "vertex" && interaction.pointerId === event.pointerId) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const point = screenToWorld(
        { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
        viewport,
      );
      if (renderVertexPreview(interaction, point)) {
        interaction.lastPoint = point;
      }
      return;
    }

    if (interaction?.kind !== "pan" || interaction.pointerId !== event.pointerId) {
      return;
    }

    const delta: Vec2 = {
      x: event.clientX - interaction.last.x,
      y: event.clientY - interaction.last.y,
    };

    interactionRef.current = {
      ...interaction,
      last: { x: event.clientX, y: event.clientY },
    };
    setViewport((current) => panViewport(current, delta));
  }

  function stopPanning(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;

    if (
      interaction &&
      interaction.kind !== "pan" &&
      interaction.pointerId === event.pointerId
    ) {
      interactionRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (interaction.kind === "feature") {
        interaction.element.removeAttribute("transform");
        if (interaction.delta.x !== 0 || interaction.delta.y !== 0) {
          onMoveFeature?.(interaction.featureId, interaction.delta);
        }
        onFeatureDragEnd?.();
      } else {
        if (
          interaction.lastPoint.x !== interaction.startPoint.x ||
          interaction.lastPoint.y !== interaction.startPoint.y
        ) {
          onMoveVertex?.(
            interaction.featureId,
            interaction.vertexIndex,
            interaction.lastPoint,
            interaction.ringIndex,
          );
        }
        onVertexDragEnd?.();
      }
      return;
    }

    if (!interaction || interaction.kind !== "pan" || interaction.pointerId !== event.pointerId) {
      return;
    }

    interactionRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsPanning(false);
  }

  function cancelInteraction(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) {
      return;
    }

    interactionRef.current = null;
    if (interaction.kind === "feature") interaction.element.removeAttribute("transform");
    else if (interaction.kind === "vertex") restoreVertexPreview(interaction);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setIsPanning(false);

    if (interaction.kind === "feature") {
      onFeatureDragCancel?.();
    } else if (interaction.kind === "vertex") {
      onVertexDragCancel?.();
    }
  }

  function handleLostPointerCapture() {
    const interaction = interactionRef.current;
    interactionRef.current = null;
    if (interaction?.kind === "feature") {
      interaction.element.removeAttribute("transform");
    } else if (interaction?.kind === "vertex") {
      restoreVertexPreview(interaction);
    }
    if (interaction?.kind === "feature") {
      onFeatureDragCancel?.();
    } else if (interaction?.kind === "vertex") {
      onVertexDragCancel?.();
    }
    setIsPanning(false);
  }

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
    if (mode === "pan" || !onCanvasClick) {
      return;
    }



    if (mode === "draw" && event.detail === 2) {
      onFinishDrawing?.();
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const point = screenToWorld(
      { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
      viewport,
    );
    if (!isPointInDocument(point, map)) return;
    const firstPoint = drawingPoints[0];
    if (
      mode === "draw" &&
      firstPoint &&
      Math.hypot(
        point.x * viewport.scale + viewport.x -
          (firstPoint.x * viewport.scale + viewport.x),
        point.y * viewport.scale + viewport.y -
          (firstPoint.y * viewport.scale + viewport.y),
      ) <= 12
    ) {
      onFinishDrawing?.();
      return;
    }
    onCanvasClick(point);
  }

  function handleFeaturePointerDown(
    event: ReactPointerEvent<SVGGElement>,
    featureId: string,
  ) {
    if (mode !== "select" || spaceRef.current || event.button === 1) return;
    onSelectFeature?.(featureId);
    suppressClickRef.current = true;

    if (mode !== "select" || event.button !== 0 || !featureIsEditable(map, featureId)) {
      return;
    }

    event.stopPropagation();
    suppressClickRef.current = true;
    containerRef.current?.setPointerCapture(event.pointerId);
    interactionRef.current = {
      kind: "feature",
      pointerId: event.pointerId,
      featureId,
      element: event.currentTarget,
      start: { x: event.clientX, y: event.clientY },
      scale: viewport.scale,
      delta: { x: 0, y: 0 },
    };
    onFeatureDragStart?.(featureId);
  }

  function handleVertexPointerDown(
    event: ReactPointerEvent<SVGCircleElement>,
    featureId: string,
    vertexIndex: number,
    ringIndex: number,
  ) {
    if (spaceRef.current || event.button === 1) return;
    event.stopPropagation();
    suppressClickRef.current = true;
    if (mode !== "select" || event.button !== 0 || !featureIsEditable(map, featureId)) {
      return;
    }
    const feature = map.features.find(
      (item): item is PolygonFeature =>
        item.id === featureId && item.kind === "polygon",
    );
    const ring =
      ringIndex === 0 ? feature?.points : feature?.holes?.[ringIndex - 1];
    const startPoint = ring?.[vertexIndex];
    const element = event.currentTarget.closest<SVGGElement>("[data-feature-id]");
    if (!feature || !startPoint || !element) {
      return;
    }
    containerRef.current?.setPointerCapture(event.pointerId);
    interactionRef.current = {
      kind: "vertex",
      pointerId: event.pointerId,
      featureId,
      vertexIndex,
      ringIndex,
      element,
      feature,
      startPoint,
      lastPoint: startPoint,
    };
    onVertexDragStart?.(featureId, vertexIndex, ringIndex);
  }

  const isGeographicMap = appearance !== "studio" && map.features.some(
    (feature) =>
      feature.kind === "polygon" &&
      (feature.geography?.role === "continent" ||
        feature.geography?.role === "island"),
  );
  const artwork = visibleFeatures(map);
  const nativeFeatures = new Map(map.sourceV2?.features.map(f => [f.id, f]));
  const layerAssignments = new Map(map.sourceV2?.features.map(f => [f.id, f.layerId]));
  const destinationLayer = map.sourceV2?.layers.find(l => l.visible && !l.locked)?.id;
  const allPolygons = artwork.filter(
    (feature): feature is PolygonFeature => feature.kind === "polygon",
  );
  const allLabels = artwork.filter((feature) => feature.kind === "label");

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#6FAEAA]">
      <div
        ref={containerRef}
        className={`absolute inset-0 touch-none select-none ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        }`}
        onPointerDownCapture={() => { if (!spaceRef.current) suppressClickRef.current = false; }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopPanning}
        onPointerCancel={cancelInteraction}
        onLostPointerCapture={handleLostPointerCapture}
        onClick={handleCanvasClick}
      >
        <svg
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="block h-full w-full"
          role="img"
          aria-label={`${map.name} map`}
        >
          <defs>
            <pattern
              id="map-grid"
              width={100}
              height={100}
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke="#657F61"
                strokeOpacity={0.14}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
            <pattern
              id="atlas-ocean-current"
              width={120}
              height={88}
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 18 C 18 10 34 27 54 18 S 91 10 120 18 M -20 56 C 2 47 21 64 44 56 S 82 48 104 56 S 129 62 146 55"
                fill="none"
                stroke="#d3ece0"
                strokeOpacity={0.22}
                strokeWidth={1.4}
              />
              <circle cx={19} cy={38} r={1.4} fill="#e1efe0" fillOpacity={0.3} />
              <circle cx={92} cy={75} r={1} fill="#e1efe0" fillOpacity={0.26} />
            </pattern>
            <pattern
              id="atlas-land-grain"
              width={30}
              height={30}
              patternUnits="userSpaceOnUse"
            >
              <circle cx={5} cy={8} r={1.2} fill="#706743" fillOpacity={0.32} />
              <circle cx={21} cy={18} r={1} fill="#f3e0a9" fillOpacity={0.44} />
              <path
                d="M 11 26 Q 15 22 19 25"
                fill="none"
                stroke="#7d8150"
                strokeOpacity={0.22}
                strokeWidth={0.8}
              />
            </pattern>
            <linearGradient id="atlas-land-gradient" x1="0" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stopColor="#d7c58c" />
              <stop offset="48%" stopColor="#bec17a" />
              <stop offset="100%" stopColor="#8da969" />
            </linearGradient>
            <filter
              id="atlas-land-shadow"
              x="-20%"
              y="-20%"
              width="150%"
              height="160%"
            >
              <feDropShadow
                dx={2}
                dy={4}
                stdDeviation={4}
                floodColor="#334e48"
                floodOpacity={0.38}
              />
            </filter>
          </defs>

          <rect
            width="100%"
            height="100%"
            data-map-background={appearance === "studio" ? "neutral" : "world"}
            fill={appearance === "studio" ? "#edf1f5" : isGeographicMap ? "#68aaa7" : "#8DB7B2"}
          />
          {isGeographicMap ? (
            <rect
              width="100%"
              height="100%"
              fill="url(#atlas-ocean-current)"
              pointerEvents="none"
            />
          ) : null}

          <g
            transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}
          >
            <rect
              x={0}
              y={0}
              width={map.width}
              height={map.height}
              fill={appearance === "studio" ? "#f8fafb" : isGeographicMap ? "#6eafaa" : "#D8C49A"}
              stroke={isGeographicMap ? "#456f68" : "#657F61"}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
            {isGeographicMap ? (
              <rect
                x={0}
                y={0}
                width={map.width}
                height={map.height}
                fill="url(#atlas-ocean-current)"
                pointerEvents="none"
              />
            ) : null}
            {appearance !== 'studio' && <rect
              x={0} y={0} width={map.width} height={map.height}
              fill="url(#map-grid)" opacity={isGeographicMap ? 0.26 : 1}
            />}

            {(map.sourceV2?.layers ?? [{id:'legacy'}]).map(layer => {
              const belongs = (id:string) => !map.sourceV2 || (layerAssignments.get(id) ?? destinationLayer) === layer.id;
              const polygonFeatures = allPolygons.filter(f => belongs(f.id));
              const labelFeatures = allLabels.filter(f => belongs(f.id));
              return <g key={layer.id} data-layer-id={layer.id}>
            {polygonFeatures.map((feature) => (
              <MapFeature
                key={feature.id}
                feature={feature}
                nativeFeature={nativeFeatures.get(feature.id)}
                interactive={mode === "select"}
                selected={selectedFeatureId === feature.id}
                invalid={invalidFeatureIds?.has(feature.id)}
                onSelect={(featureId) => {
                  if (mode === "select" && !spaceRef.current && !suppressClickRef.current) {
                    onSelectFeature?.(featureId);
                  }
                }}
                onPointerDown={handleFeaturePointerDown}
                onVertexPointerDown={handleVertexPointerDown}
                viewportScale={viewport.scale}
              />
            ))}
            {polygonFeatures.map((feature) =>
              (appearance !== 'studio' && (feature.geography?.role === "continent" ||
                feature.geography?.role === "island")) ? (
                <TerrainRelief
                  key={`${feature.id}-terrain`}
                  feature={feature}
                  width={map.width}
                  height={map.height}
                />
              ) : null,
            )}
            {polygonFeatures.map((feature) =>
              appearance !== 'studio' && (feature.geography?.role === "continent" ||
              feature.geography?.role === "island") ? (
                <CoastlineOutline
                  key={`${feature.id}-coastline`}
                  feature={feature}
                  width={map.width}
                  height={map.height}
                />
              ) : null,
            )}
            {labelFeatures.map((feature) => (
              <MapFeature
                key={feature.id}
                feature={feature}
                nativeFeature={nativeFeatures.get(feature.id)}
                interactive={mode === "select"}
                selected={selectedFeatureId === feature.id}
                invalid={invalidFeatureIds?.has(feature.id)}
                onSelect={(featureId) => {
                  if (mode === "select" && !spaceRef.current && !suppressClickRef.current) {
                    onSelectFeature?.(featureId);
                  }
                }}
                onPointerDown={handleFeaturePointerDown}
                onVertexPointerDown={handleVertexPointerDown}
                viewportScale={viewport.scale}
              />
            ))}
              </g>;
            })}
            {drawingPoints.length > 0 ? (
              <>
                <polyline
                  points={[...drawingPoints, ...(drawingPreviewPoint ? [drawingPreviewPoint] : [])]
                    .map((point) => `${point.x},${point.y}`)
                    .join(" ")}
                  fill="none"
                  stroke="#657F61"
                  strokeWidth={3}
                  strokeDasharray="8 6"
                  vectorEffect="non-scaling-stroke"
                />
                {drawingPoints.map((point, index) => (
                  <circle
                    key={`${point.x}-${point.y}-${index}`}
                    cx={point.x}
                    cy={point.y}
                    r={5}
                    fill="#657F61"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </>
            ) : null}
          </g>
        </svg>
      </div>

      <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded-full border border-[#353F39]/10 bg-white/95 p-1.5 text-[#353F39] shadow-[0_8px_24px_rgba(53,63,57,0.16)]">
        <button
          type="button"
          onClick={() => zoomAtCenter(1 / 1.25)}
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-full text-lg font-semibold transition hover:bg-[#F7F5EF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657F61]"
        >
          −
        </button>
        <span
          className="min-w-14 text-center text-xs font-medium tabular-nums"
          aria-live="polite"
        >
          {Math.round(viewport.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomAtCenter(1.25)}
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-full text-lg font-semibold transition hover:bg-[#F7F5EF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657F61]"
        >
          +
        </button>
        <span className="mx-1 h-5 w-px bg-[#353F39]/10" />
        <button
          type="button"
          onClick={resetView}
          className="rounded-full px-2 py-1 text-xs font-medium transition hover:bg-[#F7F5EF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657F61]"
        >
          Fit
        </button>
      </div>

      {map.features.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="rounded bg-white/90 px-4 py-2 text-sm font-medium text-zinc-700 shadow">
            This map is empty.
          </p>
        </div>
      ) : null}
    </div>
  );
}
