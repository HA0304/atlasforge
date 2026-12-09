import type { FeatureV2 } from '@/lib/map/v2';
import { safePaint } from "@/lib/map/styles";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { memo, useMemo } from "react";

import type { LabelFeature, MapFeature as MapFeatureModel, PolygonFeature } from "@/lib/map/types";
import {
  simplifyRingIndices,
  smoothPolygonRings,
} from "@/lib/generation/smoothing";
import { createTerrainRelief } from "@/lib/generation/terrain";
import styles from "./MapFeature.module.css";

export interface MapFeatureProps {
  feature: MapFeatureModel;
  selected: boolean;
  invalid?: boolean;
  onSelect: (featureId: string) => void;
  onPointerDown: (event: PointerEvent<SVGGElement>, featureId: string) => void;
  onVertexPointerDown: (
    event: PointerEvent<SVGCircleElement>,
    featureId: string,
    vertexIndex: number,
    ringIndex: number,
  ) => void;
  viewportScale: number;
  nativeFeature?: FeatureV2;
  interactive?: boolean;
  /** Roving tabindex: exactly one feature is in the tab sequence. */
  tabbable?: boolean;
  /** Matched by the current query. */
  highlighted?: boolean;
  onKeyDown?: (event: KeyboardEvent<SVGGElement>, featureId: string) => void;
}

function ringPath(points: PolygonFeature["points"]): string {
  if (points.length === 0) {
    return "";
  }
  return `${points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`,
    )
    .join(" ")} Z`;
}

function polygonPath(polygon: PolygonFeature): string {
  return [polygon.points, ...(polygon.holes ?? [])].map(ringPath).join(" ");
}

export function polygonPathForFeature(polygon: PolygonFeature): string {
  return polygonPath(polygon);
}

function FeatureShape({
  feature,
  invalid,
  nativeFeature,
}: {
  feature: PolygonFeature | LabelFeature;
  invalid: boolean;
  nativeFeature?: FeatureV2;
}) {
  if (feature.kind === "polygon") {
    const isLandmass =
      feature.geography?.role === "continent" ||
      feature.geography?.role === "island";
    const isCountry = feature.geography?.role === "country";
    return (
      <>
        <path
          data-map-feature-shape
          d={polygonPath(feature)}
          fill={isLandmass && !nativeFeature ? "url(#atlas-land-gradient)" : safePaint(feature.fill)}
          fillOpacity={isCountry ? 0.24 : undefined}
          fillRule="evenodd"
          stroke={invalid ? "var(--err)" : nativeFeature ? safePaint(feature.stroke) : isCountry ? "#877852" : "none"}
          strokeOpacity={isCountry ? 0.72 : undefined}
          strokeWidth={invalid ? 3 : nativeFeature || isCountry ? 1.15 : 0}
          strokeDasharray={invalid ? "5 4" : undefined}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          filter={isLandmass ? "url(#atlas-land-shadow)" : undefined}
        />
        {isLandmass && !nativeFeature ? (
          <path
            d={polygonPath(feature)}
            fill="url(#atlas-land-grain)"
            fillOpacity={0.25}
            fillRule="evenodd"
            pointerEvents="none"
          />
        ) : null}
      </>
    );
  }

  if(nativeFeature?.kind==='settlement') return <g data-settlement-kind={nativeFeature.settlementKind}>
    <circle cx={feature.position.x} cy={feature.position.y} r={nativeFeature.radius} fill={safePaint(feature.color)} stroke="#fff" strokeWidth={1.5}/>
    <text x={feature.position.x} y={feature.position.y-nativeFeature.radius-7} fill={safePaint(feature.color)} fontSize={Math.max(12,nativeFeature.radius*2)} textAnchor="middle">{feature.text}</text>
  </g>;
  return (
    <text
      x={feature.position.x}
      y={feature.position.y}
      fill={safePaint(feature.color)}
      fontSize={feature.fontSize}
      fontFamily="Georgia, 'Times New Roman', serif"
      fontStyle="italic"
      letterSpacing="0.35"
      paintOrder="stroke"
      stroke="#e9ddbd"
      strokeOpacity={0.72}
      strokeWidth={2.2}
      strokeLinejoin="round"
      textAnchor="middle"
      dominantBaseline="middle"
      style={{ userSelect: "none" }}
    >
      {feature.text}
    </text>
  );
}

export const MapFeature = memo(function MapFeature({
  feature,
  selected,
  invalid = false,
  onSelect,
  onPointerDown,
  onVertexPointerDown,
  viewportScale,
  nativeFeature,
  interactive = true,
  tabbable = false,
  highlighted = false,
  onKeyDown,
}: MapFeatureProps) {
  function handleClick(event: MouseEvent<SVGGElement>) {
    if(!interactive)return;
    event.stopPropagation();
    onSelect(feature.id);
  }

  return (
    <g
      className={styles.feature}
      data-feature-id={feature.id}
      data-selected={selected || undefined}
      onClick={handleClick}
      onPointerDown={(event) => onPointerDown(event, feature.id)}
      onKeyDown={onKeyDown ? (event) => onKeyDown(event, feature.id) : undefined}
      role={interactive ? "button" : "img"}
      tabIndex={interactive ? (tabbable ? 0 : -1) : undefined}
      aria-pressed={interactive ? selected : undefined}
      aria-label={`${feature.kind === "polygon" ? feature.name : feature.text}${invalid ? " — spatial validation issue" : ""}`}
    >
      <FeatureShape feature={feature} invalid={invalid} nativeFeature={nativeFeature} />
      {highlighted && feature.kind === "polygon" ? (
        <path
          data-map-highlight
          d={polygonPath(feature)}
          fill="none"
          style={{ stroke: "var(--accent)" }}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
      {invalid && feature.kind === "polygon" && feature.points[0] ? (
        <path
          data-map-invalid-marker
          d="M 0 -8 L 7 0 L 0 8 L -7 0 Z"
          transform={`translate(${feature.points[0].x} ${feature.points[0].y}) scale(${1 / Math.max(viewportScale, 0.05)})`}
          style={{ fill: "var(--err)", stroke: "var(--sheet)" }}
          strokeWidth={1.5}
          pointerEvents="none"
        />
      ) : null}
      {selected && feature.kind === "polygon" ? (
        <>
          <path
            data-map-selection-outline
            d={polygonPath(feature)}
            fill="none"
            style={{ stroke: "var(--flag)" }}
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          {[feature.points, ...(feature.holes ?? [])].map((ring, ringIndex) =>
            simplifyRingIndices(ring, 5 / Math.max(viewportScale, 0.05)).map(
              (index) => {
                const point = ring[index];
                return (
              <circle
                key={`${feature.id}-ring-${ringIndex}-vertex-${index}`}
                cx={point.x}
                cy={point.y}
                r={6}
                style={{ fill: "var(--sheet)", stroke: "var(--flag)" }}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                data-vertex-handle
                data-ring-index={ringIndex}
                data-vertex-index={index}
                transform={`translate(${point.x} ${point.y}) scale(${1 / viewportScale}) translate(${-point.x} ${-point.y})`}
                onPointerDown={(event) =>
                  onVertexPointerDown(event, feature.id, index, ringIndex)
                }
              />
                );
              },
            ),
          )}
        </>
      ) : null}
      {selected && feature.kind === "label" ? (
        <rect
          x={feature.position.x - feature.text.length * feature.fontSize * 0.3}
          y={feature.position.y - feature.fontSize * 0.7}
          width={feature.text.length * feature.fontSize * 0.6}
          height={feature.fontSize * 1.4}
          fill="none"
          style={{ stroke: "var(--flag)" }}
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
});

export const CoastlineOutline = memo(function CoastlineOutline({
  feature,
  width,
  height,
}: {
  feature: PolygonFeature;
  width: number;
  height: number;
}) {
  const d = useMemo(() => {
    const smoothed = smoothPolygonRings(
      feature.points,
      feature.holes ?? [],
      feature.geography?.coastlineComplexity ?? 3,
      width,
      height,
    );
    return polygonPath({ ...feature, ...smoothed });
  }, [feature, width, height]);
  return (
    <path
      d={d}
      fill="none"
      stroke="#645a40"
      strokeWidth={1.6}
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  );
});

export const TerrainRelief = memo(function TerrainRelief({
  feature,
  width,
  height,
}: {
  feature: PolygonFeature;
  width: number;
  height: number;
}) {
  const relief = useMemo(
    () => createTerrainRelief(feature, width, height),
    [feature, width, height],
  );
  return (
    <g pointerEvents="none">
      <defs>
        <clipPath id={relief.clipId}>
          <path d={relief.clipPath} clipRule="evenodd" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${relief.clipId})`}>
        {relief.ridges.map((ridge, index) => (
          <polyline
            key={`${relief.clipId}-ridge-${index}`}
            points={ridge.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="none"
            stroke="#847557"
            strokeOpacity={0.62}
            strokeWidth={1.7}
            strokeDasharray="2 3"
            strokeLinecap="round"
          />
        ))}
        {relief.peaks.map((peak, index) => {
          const top = peak.y - peak.height * 0.65;
          const base = peak.y + peak.height * 0.35;
          return (
            <g key={`${relief.clipId}-peak-${index}`}>
              <path
                d={`M ${peak.x} ${top} L ${peak.x - peak.width / 2} ${base} L ${peak.x + peak.width / 2} ${base} Z`}
                fill="#b5a783"
                fillOpacity={0.82}
                stroke="#716449"
                strokeOpacity={0.78}
                strokeWidth={1.1}
                strokeLinejoin="round"
              />
              {peak.snow ? (
                <path
                  d={`M ${peak.x} ${top} L ${peak.x - peak.width * 0.16} ${peak.y - peak.height * 0.16} L ${peak.x + peak.width * 0.2} ${peak.y - peak.height * 0.08} Z`}
                  fill="#f3edda"
                  fillOpacity={0.92}
                  stroke="none"
                />
              ) : null}
            </g>
          );
        })}
      </g>
    </g>
  );
});
