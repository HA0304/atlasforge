import { safePaint } from "@/lib/map/styles";
import type { MouseEvent, PointerEvent } from "react";
import { memo, useMemo } from "react";

import type { LabelFeature, MapFeature, PolygonFeature } from "@/lib/map/types";
import {
  simplifyRingIndices,
  smoothPolygonRings,
} from "@/lib/generation/smoothing";
import { createTerrainRelief } from "@/lib/generation/terrain";

export interface MapFeatureProps {
  feature: MapFeature;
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
}: {
  feature: PolygonFeature | LabelFeature;
  invalid: boolean;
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
          fill={isLandmass ? "url(#atlas-land-gradient)" : safePaint(feature.fill)}
          fillOpacity={isCountry ? 0.24 : undefined}
          fillRule="evenodd"
          stroke={invalid ? "#C9463D" : isCountry ? "#877852" : "none"}
          strokeOpacity={isCountry ? 0.72 : undefined}
          strokeWidth={invalid ? 3 : isCountry ? 1.15 : 0}
          strokeDasharray={invalid ? "5 4" : undefined}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          filter={isLandmass ? "url(#atlas-land-shadow)" : undefined}
        />
        {isLandmass ? (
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

export function MapFeature({
  feature,
  selected,
  invalid = false,
  onSelect,
  onPointerDown,
  onVertexPointerDown,
  viewportScale,
}: MapFeatureProps) {
  function handleClick(event: MouseEvent<SVGGElement>) {
    event.stopPropagation();
    onSelect(feature.id);
  }

  return (
    <g
      data-feature-id={feature.id}
      onClick={handleClick}
      onPointerDown={(event) => onPointerDown(event, feature.id)}
      aria-label={`${feature.kind === "polygon" ? feature.name : feature.text}${invalid ? " — spatial validation issue" : ""}`}
    >
      <FeatureShape feature={feature} invalid={invalid} />
      {selected && feature.kind === "polygon" ? (
        <>
          <path
            data-map-selection-outline
            d={polygonPath(feature)}
            fill="none"
            stroke="#657f61"
            strokeWidth={3}
            strokeDasharray="8 6"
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
                r={7}
                fill="#ffffff"
                stroke="#657f61"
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
          stroke="#657f61"
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
}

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
