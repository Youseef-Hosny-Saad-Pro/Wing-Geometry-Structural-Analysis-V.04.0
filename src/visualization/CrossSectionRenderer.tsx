import { AlertTriangle, Focus, Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  CrossSectionViewerSettings,
  ExtractedSectionComponent,
  Point2D,
  PolygonRegion,
  SectionAnalysisResult,
} from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import { getSectionUnitFormatter, SectionMetricScale } from '../utils/sectionUnits';

interface CrossSectionRendererProps {
  result: SectionAnalysisResult;
  settings: CrossSectionViewerSettings;
  selectedComponentIds: string[];
  isolatedComponentId: string | null;
  unitSystem: UnitSystem;
  metricScale: SectionMetricScale;
  onSelectComponent: (id: string | null, additive: boolean) => void;
  onToggleIsolateComponent: (id: string) => void;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

function pointsToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  return (
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(6)} ${(-p.y).toFixed(6)}`).join(' ') +
    ' Z'
  );
}

function polygonRegionToSvgPath(poly: PolygonRegion): string {
  let d = pointsToSvgPath(poly.outer);
  if (poly.holes) {
    for (const hole of poly.holes) {
      d += ' ' + pointsToSvgPath(hole);
    }
  }
  return d;
}

function isLayerEnabled(
  comp: ExtractedSectionComponent,
  settings: CrossSectionViewerSettings
): boolean {
  switch (comp.componentType) {
    case 'upper-skin':
    case 'lower-skin':
    case 'leading-edge-skin':
    case 'trailing-edge-skin':
      return settings.showSkins;
    case 'spar-web':
    case 'spar-cap':
      return settings.showSparsAndCaps;
    case 'stringer':
      return settings.showStringers;
    case 'reinforcement':
      return settings.showReinforcements;
    default:
      return true;
  }
}

export function exportCrossSectionSvgToPng(
  svgElement: SVGSVGElement,
  filename: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const clone = svgElement.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const width = 1600;
    const height = 880;
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(clone);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.fillStyle = '#080C14';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      resolve();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize cross-section SVG'));
    };
    img.src = url;
  });
}

export const CrossSectionRenderer: React.FC<CrossSectionRendererProps> = ({
  result,
  settings,
  selectedComponentIds,
  isolatedComponentId,
  unitSystem,
  metricScale,
  onSelectComponent,
  onToggleIsolateComponent,
  svgRef: externalSvgRef,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = externalSvgRef ?? internalSvgRef;
  const fmt = getSectionUnitFormatter(unitSystem, metricScale);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; panX: number; panY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  // Compute data bounding box from airfoil contour + visible components
  const baseBounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const p of result.extracted.airfoilContour) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    for (const c of result.extracted.components) {
      if (!c.visible) continue;
      if (c.bounds.minX < minX) minX = c.bounds.minX;
      if (c.bounds.maxX > maxX) maxX = c.bounds.maxX;
      if (c.bounds.minY < minY) minY = c.bounds.minY;
      if (c.bounds.maxY > maxY) maxY = c.bounds.maxY;
    }

    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 3;
      minY = -0.35;
      maxY = 0.35;
    }

    const spanX = Math.max(0.2, maxX - minX);
    const spanY = Math.max(0.12, maxY - minY);
    const padX = spanX * 0.12;
    const padY = Math.max(spanY * 0.55, spanX * 0.12);
    return {
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      width: spanX + padX * 2,
      height: Math.max(spanY + padY * 2, (spanX + padX * 2) * 0.45),
      minX,
      maxX,
      minY,
      maxY,
    };
  }, [result.extracted]);

  const viewWidth = baseBounds.width / zoom;
  const viewHeight = baseBounds.height / zoom;
  const vbMinX = baseBounds.cx - pan.x - viewWidth * 0.5;
  const vbMinY = -baseBounds.cy - pan.y - viewHeight * 0.5;
  const viewBoxStr = `${vbMinX.toFixed(6)} ${vbMinY.toFixed(6)} ${viewWidth.toFixed(6)} ${viewHeight.toFixed(6)}`;

  // Stroke scale invariant to zoom so CAD lines stay crisp
  const pxScale = viewWidth / 900;

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleFitSelected = useCallback(() => {
    if (selectedComponentIds.length === 0) {
      handleResetView();
      return;
    }
    const selComps = result.extracted.components.filter((c) =>
      selectedComponentIds.includes(c.id)
    );
    if (selComps.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of selComps) {
      minX = Math.min(minX, c.bounds.minX);
      maxX = Math.max(maxX, c.bounds.maxX);
      minY = Math.min(minY, c.bounds.minY);
      maxY = Math.max(maxY, c.bounds.maxY);
    }
    const w = Math.max(0.05, maxX - minX);
    const h = Math.max(0.05, maxY - minY);
    const desiredZoom = Math.min(18, Math.max(1.2, Math.min(baseBounds.width / (w * 2.4), baseBounds.height / (h * 2.4))));
    setZoom(desiredZoom);
    setPan({
      x: baseBounds.cx - (minX + maxX) * 0.5,
      y: -baseBounds.cy + (minY + maxY) * 0.5,
    });
  }, [selectedComponentIds, result.extracted.components, baseBounds, handleResetView]);

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setZoom((z) => Math.max(0.45, Math.min(35, z * factor)));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    if (Math.hypot(dxPx, dyPx) > 3) {
      dragRef.current.moved = true;
    }
    const worldPerPxX = viewWidth / Math.max(1, rect.width);
    const worldPerPxY = viewHeight / Math.max(1, rect.height);
    setPan({
      x: dragRef.current.panX + dxPx * worldPerPxX,
      y: dragRef.current.panY + dyPx * worldPerPxY,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const metricsMap = useMemo(() => {
    const map = new Map(result.componentContributions.map((m) => [m.id, m]));
    return map;
  }, [result.componentContributions]);

  const activeComps = useMemo(
    () =>
      result.extracted.components.filter(
        (c) =>
          c.visible &&
          isLayerEnabled(c, settings) &&
          (!isolatedComponentId || c.id === isolatedComponentId)
      ),
    [result.extracted.components, settings, isolatedComponentId]
  );

  const hoveredComp = hoveredId
    ? result.extracted.components.find((c) => c.id === hoveredId) ?? null
    : null;
  const hoveredMetric = hoveredId ? metricsMap.get(hoveredId) ?? null : null;

  // Principal axes endpoints passing through overall centroid, clamped smoothly to visible aspect
  const cx = result.centroid.xM;
  const cy = result.centroid.yM;
  const maxAxisX = Math.max(0.25, result.extracted.effectivePlaneChordM * 0.42);
  const maxAxisY = Math.max(0.18, baseBounds.height * 0.34);
  const clampAxisLen = (ang: number, scale = 1.0) => {
    const c = Math.abs(Math.cos(ang));
    const s = Math.abs(Math.sin(ang));
    const limX = c > 1e-6 ? maxAxisX / c : 1e6;
    const limY = s > 1e-6 ? maxAxisY / s : 1e6;
    return Math.min(maxAxisX, limX, limY) * scale;
  };
  const theta = result.principal.principalAngleRad;
  const len1 = clampAxisLen(theta, 1.0);
  const p1A = { x: cx - Math.cos(theta) * len1, y: cy - Math.sin(theta) * len1 };
  const p1B = { x: cx + Math.cos(theta) * len1, y: cy + Math.sin(theta) * len1 };
  const theta2 = theta + Math.PI / 2;
  const len2 = clampAxisLen(theta2, 0.92);
  const p2A = { x: cx - Math.cos(theta2) * len2, y: cy - Math.sin(theta2) * len2 };
  const p2B = { x: cx + Math.cos(theta2) * len2, y: cy + Math.sin(theta2) * len2 };

  const airfoilPath = pointsToSvgPath(result.extracted.airfoilContour);

  // Subtle background engineering grid spacing
  const gridStep = result.extracted.effectivePlaneChordM > 2.5 ? 0.5 : 0.25;
  const gridXs: number[] = [];
  const gridYs: number[] = [];
  const startGx = Math.floor((vbMinX - gridStep) / gridStep) * gridStep;
  const endGx = vbMinX + viewWidth + gridStep;
  for (let gx = startGx; gx <= endGx && gridXs.length < 60; gx += gridStep) {
    gridXs.push(Number(gx.toFixed(4)));
  }
  const startGy = Math.floor((vbMinY - gridStep) / gridStep) * gridStep;
  const endGy = vbMinY + viewHeight + gridStep;
  for (let gy = startGy; gy <= endGy && gridYs.length < 60; gy += gridStep) {
    gridYs.push(Number(gy.toFixed(4)));
  }

  return (
    <div className="relative flex flex-col h-full bg-[#080C14] border border-slate-800 rounded-lg overflow-hidden select-none">
      {/* Top Toolbar */}
      <div className="px-3 py-1.5 bg-[#0F1521] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-sky-300 font-semibold">
            η = {(result.geometrySummary.eta * 100).toFixed(1)}%
          </span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-300 font-mono-tabular">
            y = {fmt.formatLengthM(result.geometrySummary.yM)}
          </span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-400">
            Plane: <strong className="text-slate-200">{result.coordinateSystem.planeOrientation === 'normal-to-sweep' ? 'Normal to Sweep' : 'Streamwise'}</strong>
          </span>
          {result.extracted.intersectsRib && (
            <span className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-700/60 text-sky-300 text-[10px] font-mono-tabular">
              At {result.extracted.nearestRibId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {selectedComponentIds.length === 1 && (
            <button
              type="button"
              onClick={() => onToggleIsolateComponent(selectedComponentIds[0])}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                isolatedComponentId
                  ? 'border-amber-500 bg-amber-950/40 text-amber-300'
                  : 'border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300'
              }`}
            >
              <Focus className="w-3 h-3" />
              <span>{isolatedComponentId ? 'Exit Isolate' : 'Isolate'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(35, z * 1.25))}
            title="Zoom In"
            aria-label="Zoom in cross-section"
            className="p-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, z / 1.25))}
            title="Zoom Out"
            aria-label="Zoom out cross-section"
            className="p-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitSelected}
            title="Fit View / Selected"
            aria-label="Fit cross-section view"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-[11px] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Reset Pan & Zoom"
            aria-label="Reset cross-section view"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-[#151C28] hover:border-slate-500 text-slate-300 text-[11px] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
          <span className="ml-1 font-mono-tabular text-[11px] text-slate-400">
            {zoom.toFixed(1)}x
          </span>
        </div>
      </div>

      {/* Main Interactive SVG Canvas */}
      <div className="relative flex-1 min-h-0">
        <svg
          ref={svgRef}
          viewBox={viewBoxStr}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            handlePointerUp();
            setHoveredId(null);
          }}
          onClick={(e) => {
            if (dragRef.current.moved) return;
            if (e.target === e.currentTarget) {
              onSelectComponent(null, false);
            }
          }}
          role="img"
          aria-label={`Interactive 2D cross-section viewer at ${(result.geometrySummary.eta * 100).toFixed(0)} percent span`}
        >
          {/* Background Engineering Grid */}
          <g stroke="#141e30" strokeWidth={0.75 * pxScale}>
            {gridXs.map((gx) => (
              <line key={`gx-${gx}`} x1={gx} y1={vbMinY} x2={gx} y2={vbMinY + viewHeight} />
            ))}
            {gridYs.map((gy) => (
              <line key={`gy-${gy}`} x1={vbMinX} y1={gy} x2={vbMinX + viewWidth} y2={gy} />
            ))}
          </g>

          {/* Geometric Reference Axes (LE Datum x=0, Chord Line y=0) */}
          {settings.showGeometricAxes && (
            <g>
              <line
                x1={baseBounds.minX - 0.25}
                y1={0}
                x2={baseBounds.maxX + 0.25}
                y2={0}
                stroke="#334155"
                strokeDasharray={`${5 * pxScale} ${4 * pxScale}`}
                strokeWidth={1.1 * pxScale}
              />
              <line
                x1={0}
                y1={-baseBounds.maxY - 0.18}
                x2={0}
                y2={-baseBounds.minY + 0.18}
                stroke="#334155"
                strokeDasharray={`${5 * pxScale} ${4 * pxScale}`}
                strokeWidth={1.1 * pxScale}
              />
            </g>
          )}

          {/* Enclosed Cell Topology Highlight (D-Nose + Main Box Cells) */}
          {settings.showTopologyCells &&
            result.topology.closedCells.map((cell, idx) => (
              <polygon
                key={cell.id}
                points={cell.boundaryPolygon.map((p) => `${p.x},${-p.y}`).join(' ')}
                fill={idx === 0 ? 'rgba(56, 189, 248, 0.08)' : 'rgba(245, 158, 11, 0.08)'}
                stroke={idx === 0 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(245, 158, 11, 0.35)'}
                strokeDasharray={`${4 * pxScale} ${3 * pxScale}`}
                strokeWidth={1 * pxScale}
                pointerEvents="none"
              />
            ))}

          {/* Airfoil Outer Reference Contour */}
          {settings.showAirfoilContour && airfoilPath && (
            <path
              d={airfoilPath}
              fill="none"
              stroke="#475569"
              strokeWidth={1.5 * pxScale}
              strokeDasharray={`${4 * pxScale} ${3 * pxScale}`}
              pointerEvents="none"
            />
          )}

          {/* Extracted Non-Overlapping Structural Component Polygons */}
          {activeComps.map((comp) => {
            const isSelected = selectedComponentIds.includes(comp.id);
            const isHovered = hoveredId === comp.id;
            const dimmed =
              selectedComponentIds.length > 0 && !isSelected && !isolatedComponentId;

            return (
              <g
                key={comp.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(comp.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragRef.current.moved) return;
                  onSelectComponent(comp.id, e.ctrlKey || e.metaKey || e.shiftKey);
                }}
              >
                {comp.polygons.map((poly, pIdx) => (
                  <path
                    key={`${comp.id}-p-${pIdx}`}
                    d={polygonRegionToSvgPath(poly)}
                    fill={comp.colorHex}
                    fillRule="evenodd"
                    fillOpacity={dimmed ? 0.25 : isSelected || isHovered ? 0.96 : 0.85}
                    stroke={isSelected ? '#38bdf8' : isHovered ? '#fbbf24' : '#0b0f17'}
                    strokeWidth={(isSelected ? 2.4 : isHovered ? 1.8 : 0.9) * pxScale}
                  />
                ))}
              </g>
            );
          })}

          {/* Individual Component Centroids */}
          {settings.showCentroids &&
            result.componentContributions.map((mc) => {
              const comp = activeComps.find((c) => c.id === mc.id);
              if (!comp) return null;
              const r = 3.2 * pxScale;
              return (
                <g key={`c-${mc.id}`} pointerEvents="none">
                  <line
                    x1={mc.centroidXM - r}
                    y1={-mc.centroidYM}
                    x2={mc.centroidXM + r}
                    y2={-mc.centroidYM}
                    stroke="#e2e8f0"
                    strokeWidth={1 * pxScale}
                  />
                  <line
                    x1={mc.centroidXM}
                    y1={-mc.centroidYM - r}
                    x2={mc.centroidXM}
                    y2={-mc.centroidYM + r}
                    stroke="#e2e8f0"
                    strokeWidth={1 * pxScale}
                  />
                </g>
              );
            })}

          {/* Overall Section Centroidal Axes (Horizontal & Vertical through Centroid) */}
          {result.valid && settings.showCentroidalAxes && (
            <g pointerEvents="none">
              <line
                x1={cx - maxAxisX}
                y1={-cy}
                x2={cx + maxAxisX}
                y2={-cy}
                stroke="#38bdf8"
                strokeWidth={1.35 * pxScale}
                strokeDasharray={`${6 * pxScale} ${3 * pxScale}`}
              />
              <line
                x1={cx}
                y1={-(cy - maxAxisY)}
                x2={cx}
                y2={-(cy + maxAxisY)}
                stroke="#38bdf8"
                strokeWidth={1.35 * pxScale}
                strokeDasharray={`${6 * pxScale} ${3 * pxScale}`}
              />
            </g>
          )}

          {/* Principal Axes (I1 Major & I2 Minor rotated by Principal Angle) */}
          {result.valid && settings.showPrincipalAxes && (
            <g pointerEvents="none">
              <line
                x1={p1A.x}
                y1={-p1A.y}
                x2={p1B.x}
                y2={-p1B.y}
                stroke="#f59e0b"
                strokeWidth={1.7 * pxScale}
              />
              <line
                x1={p2A.x}
                y1={-p2A.y}
                x2={p2B.x}
                y2={-p2B.y}
                stroke="#fb923c"
                strokeWidth={1.3 * pxScale}
                strokeDasharray={`${3 * pxScale} ${2.5 * pxScale}`}
              />
              <text
                x={p1B.x + 4 * pxScale}
                y={-p1B.y}
                fill="#fbbf24"
                fontSize={10 * pxScale}
                fontFamily="monospace"
              >
                I₁ ({result.principal.principalAngleDeg.toFixed(1)}°)
              </text>
            </g>
          )}

          {/* Overall Section Centroid Marker */}
          {result.valid && (settings.showCentroids || settings.showCentroidalAxes) && (
            <g pointerEvents="none">
              <circle
                cx={cx}
                cy={-cy}
                r={5.5 * pxScale}
                fill="#0ea5e9"
                stroke="#ffffff"
                strokeWidth={1.6 * pxScale}
              />
              <text
                x={cx + 8 * pxScale}
                y={-cy - 8 * pxScale}
                fill="#38bdf8"
                fontSize={10 * pxScale}
                fontWeight="bold"
                fontFamily="monospace"
              >
                CG ({fmt.formatCoordM(cx, 0)}, {fmt.formatCoordM(cy, 1)})
              </text>
            </g>
          )}

          {/* Measurement Annotations (Chord, Wing Box Bounds, Extreme Fibers) */}
          {settings.showAnnotations && (
            <g pointerEvents="none">
              {/* Chord dimension bar */}
              <line
                x1={0}
                y1={-baseBounds.minY + 0.08}
                x2={result.geometrySummary.effectivePlaneChordM}
                y2={-baseBounds.minY + 0.08}
                stroke="#64748b"
                strokeWidth={1.1 * pxScale}
              />
              <text
                x={result.geometrySummary.effectivePlaneChordM * 0.5}
                y={-baseBounds.minY + 0.08 + 13 * pxScale}
                fill="#94a3b8"
                fontSize={10 * pxScale}
                textAnchor="middle"
                fontFamily="monospace"
              >
                c_eff = {fmt.formatLengthM(result.geometrySummary.effectivePlaneChordM, 3)} | Box W ={' '}
                {fmt.formatLengthM(result.extracted.wingBoxWidthM, 3)}
              </text>
              <text
                x={0}
                y={-baseBounds.maxY - 12 * pxScale}
                fill="#64748b"
                fontSize={9.5 * pxScale}
                fontFamily="monospace"
              >
                LE (0, 0)
              </text>
            </g>
          )}
        </svg>

        {/* Hover Inspection Tooltip */}
        {hoveredComp && hoveredMetric && (
          <div className="pointer-events-none absolute top-3 left-3 bg-[#0F1521]/95 border border-slate-700 rounded px-2.5 py-2 text-[11px] shadow-xl max-w-[260px]">
            <div className="flex items-center gap-2 font-semibold text-slate-100">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: hoveredComp.colorHex }}
              />
              <span className="truncate">{hoveredComp.name}</span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono-tabular text-[10px] text-slate-300">
              <span className="text-slate-400">Area:</span>
              <span>{fmt.formatAreaM2(hoveredMetric.areaM2)} ({hoveredMetric.areaSharePct.toFixed(1)}%)</span>
              <span className="text-slate-400">Centroid:</span>
              <span>
                ({fmt.formatCoordM(hoveredMetric.centroidXM, 0)}, {fmt.formatCoordM(hoveredMetric.centroidYM, 1)})
              </span>
              <span className="text-slate-400">Ixx Contrib:</span>
              <span>{fmt.formatInertiaM4(hoveredMetric.contributionIxxM4)}</span>
            </div>
          </div>
        )}

        {/* Coordinate System & Axis Legend */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 bg-[#0F1521]/90 border border-slate-800 rounded px-2.5 py-1.5 text-[10px] text-slate-300 flex flex-wrap items-center gap-3">
          <span className="font-mono-tabular text-slate-400">Origin: LE Datum · +X Aft · +Y Up</span>
          {settings.showCentroidalAxes && (
            <span className="flex items-center gap-1 text-sky-300">
              <span className="w-3 h-0.5 bg-sky-400 inline-block" /> Centroidal Xc/Yc
            </span>
          )}
          {settings.showPrincipalAxes && (
            <span className="flex items-center gap-1 text-amber-300">
              <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Principal I₁/I₂
            </span>
          )}
        </div>

        {/* Invalid Geometry Overlay */}
        {!result.valid && (
          <div className="absolute inset-x-4 top-12 bg-rose-950/90 border border-rose-600/80 rounded-lg p-3 flex items-start gap-2.5 text-xs text-rose-100 shadow-xl">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Section Calculation Failed — Invalid Geometry</div>
              <ul className="mt-1 space-y-0.5 text-[11px] text-rose-200">
                {result.validationIssues
                  .filter((i) => i.severity === 'error')
                  .map((err) => (
                    <li key={err.id}>• [{err.code}] {err.message}</li>
                  ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
