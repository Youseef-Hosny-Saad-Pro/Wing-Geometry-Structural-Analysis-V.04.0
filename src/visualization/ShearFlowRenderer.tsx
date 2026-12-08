import { Focus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Point2D, SectionAnalysisResult } from '../types/analysis';
import { UnitSystem } from '../types/engineering';
import {
  Phase3ColorMap,
  Phase3SectionResult,
  Phase3ViewerSettings,
  Phase3VisualizationMode,
  ShearWallResult,
} from '../types/phase3';

interface ShearFlowRendererProps {
  section: SectionAnalysisResult;
  phase3: Phase3SectionResult;
  comparePhase3?: Phase3SectionResult | null;
  settings: Phase3ViewerSettings;
  unitSystem: UnitSystem;
  selectedWallId: string | null;
  onSelectWall: (wallId: string | null) => void;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerpRgb(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const u = clamp01(t);
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * u);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * u);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * u);
  return `rgb(${r},${g},${b})`;
}

function sampleColorStops(stops: Array<[number, number, number]>, t: number): string {
  const u = clamp01(t);
  if (u <= 0) return `rgb(${stops[0].join(',')})`;
  if (u >= 1) return `rgb(${stops[stops.length - 1].join(',')})`;
  const scaled = u * (stops.length - 1);
  const idx = Math.floor(scaled);
  return lerpRgb(stops[idx], stops[idx + 1], scaled - idx);
}

const COLOR_STOPS: Record<Phase3ColorMap, Array<[number, number, number]>> = {
  viridis: [
    [68, 1, 84],
    [59, 82, 139],
    [33, 145, 140],
    [94, 201, 98],
    [253, 231, 37],
  ],
  coolwarm: [
    [59, 76, 192],
    [125, 160, 240],
    [221, 221, 221],
    [244, 154, 123],
    [180, 4, 38],
  ],
  plasma: [
    [13, 8, 135],
    [126, 3, 168],
    [204, 71, 120],
    [248, 149, 64],
    [240, 249, 33],
  ],
  'jet-eng': [
    [15, 76, 175],
    [14, 185, 224],
    [34, 197, 94],
    [250, 204, 21],
    [239, 68, 68],
  ],
};

function pointsToOpenPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  return pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(6)} ${(-p.y).toFixed(6)}`)
    .join(' ');
}

function pointsToClosedPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  return pointsToOpenPath(pts) + ' Z';
}

function rotateAroundPoint(pt: Point2D, pivot: Point2D, angleRad: number): Point2D {
  const dx = pt.x - pivot.x;
  const dy = pt.y - pivot.y;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: pivot.x + dx * c - dy * s,
    y: pivot.y + dx * s + dy * c,
  };
}

function wallPolyline(wall: ShearWallResult): Point2D[] {
  if (wall.points.length >= 2) {
    return wall.points.map((p) => ({ x: p.xM, y: p.yM }));
  }
  return [wall.startPoint, wall.endPoint];
}

function getWallDisplayValue(
  wall: ShearWallResult,
  mode: Phase3VisualizationMode,
  compareWall?: ShearWallResult
): number {
  switch (mode) {
    case 'open-path':
      return wall.qOpenAvgNm;
    case 'circulatory':
    case 'multi-cell':
      return wall.qFlexuralAvgNm - wall.qOpenAvgNm;
    case 'torsional':
      return wall.qTorsionAvgNm;
    case 'shear-stress':
      return wall.tauMaxAbsMPa;
    case 'compare-cases':
      return compareWall
        ? wall.qCombinedAvgNm - compareWall.qCombinedAvgNm
        : wall.qCombinedAvgNm;
    case 'twist-comparison':
    case 'combined':
    default:
      return wall.qCombinedAvgNm;
  }
}

function samplePolylinePointAndTangent(
  pts: Point2D[],
  frac: number
): { pt: Point2D; tx: number; ty: number } {
  if (pts.length < 2) {
    return { pt: pts[0] ?? { x: 0, y: 0 }, tx: 1, ty: 0 };
  }
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    cumLen.push(total);
  }
  if (total <= 1e-12) {
    return { pt: pts[0], tx: 1, ty: 0 };
  }
  const target = clamp01(frac) * total;
  for (let i = 0; i < pts.length - 1; i++) {
    if (target <= cumLen[i + 1] + 1e-12 || i === pts.length - 2) {
      const segLen = Math.max(1e-12, cumLen[i + 1] - cumLen[i]);
      const u = clamp01((target - cumLen[i]) / segLen);
      const dx = pts[i + 1].x - pts[i].x;
      const dy = pts[i + 1].y - pts[i].y;
      return {
        pt: { x: pts[i].x + u * dx, y: pts[i].y + u * dy },
        tx: dx / segLen,
        ty: dy / segLen,
      };
    }
  }
  return { pt: pts[0], tx: 1, ty: 0 };
}

export function exportPhase3SvgToPng(svgElement: SVGSVGElement, filename: string): Promise<void> {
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
      reject(new Error('Failed to rasterize Phase 3 SVG'));
    };
    img.src = url;
  });
}

export const ShearFlowRenderer: React.FC<ShearFlowRendererProps> = ({
  section,
  phase3,
  comparePhase3,
  settings,
  unitSystem,
  selectedWallId,
  onSelectWall,
  svgRef: externalSvgRef,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = externalSvgRef ?? internalSvgRef;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredWallId, setHoveredWallId] = useState<string | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  const compareWallMap = useMemo(() => {
    const map = new Map<string, ShearWallResult>();
    if (comparePhase3) {
      for (const w of comparePhase3.walls) {
        map.set(w.wallId, w);
      }
    }
    return map;
  }, [comparePhase3]);

  const cellPolygonMap = useMemo(() => {
    const map = new Map<string, Point2D[]>();
    for (const c of section.topology.closedCells) {
      map.set(c.id, c.boundaryPolygon);
    }
    return map;
  }, [section.topology.closedCells]);

  // Bounding box includes airfoil, walls, and shear center so SC never clips off-screen
  const baseBounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const expandPt = (p: Point2D) => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    };

    for (const p of section.extracted.airfoilContour) expandPt(p);
    for (const w of phase3.walls) {
      for (const p of wallPolyline(w)) expandPt(p);
    }
    if (phase3.valid && settings.showShearCenter) {
      expandPt({ x: phase3.shearCenter.xScM, y: phase3.shearCenter.yScM });
    }

    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 3;
      minY = -0.35;
      maxY = 0.35;
    }

    const spanX = Math.max(0.2, maxX - minX);
    const spanY = Math.max(0.14, maxY - minY);
    const padX = spanX * 0.14;
    const padY = Math.max(spanY * 0.65, spanX * 0.16);
    return {
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      width: spanX + padX * 2,
      height: Math.max(spanY + padY * 2, (spanX + padX * 2) * 0.46),
      minX,
      maxX,
      minY,
      maxY,
    };
  }, [section.extracted.airfoilContour, phase3, settings.showShearCenter]);

  const viewWidth = baseBounds.width / zoom;
  const viewHeight = baseBounds.height / zoom;
  const vbMinX = baseBounds.cx - pan.x - viewWidth * 0.5;
  const vbMinY = -baseBounds.cy - pan.y - viewHeight * 0.5;
  const viewBoxStr = `${vbMinX.toFixed(6)} ${vbMinY.toFixed(6)} ${viewWidth.toFixed(6)} ${viewHeight.toFixed(6)}`;
  const pxScale = viewWidth / 900;

  const isStressMode = settings.mode === 'shear-stress';
  const isSignedDiverging =
    settings.colorMap === 'coolwarm' || settings.mode === 'compare-cases';

  const scalarRange = useMemo(() => {
    let minVal = Infinity;
    let maxVal = -Infinity;
    let maxAbs = 0;
    for (const w of phase3.walls) {
      const v = getWallDisplayValue(w, settings.mode, compareWallMap.get(w.wallId));
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    }
    if (!Number.isFinite(minVal) || maxAbs <= 1e-12) {
      return { min: 0, max: 1, maxAbs: 1 };
    }
    return { min: minVal, max: maxVal, maxAbs };
  }, [phase3.walls, settings.mode, compareWallMap]);

  const mapScalarToColor = useCallback(
    (val: number): string => {
      const stops = COLOR_STOPS[settings.colorMap];
      if (isSignedDiverging) {
        const t = 0.5 + 0.5 * (val / Math.max(1e-12, scalarRange.maxAbs));
        return sampleColorStops(stops, t);
      }
      const mag = Math.abs(val);
      const t = mag / Math.max(1e-12, scalarRange.maxAbs);
      return sampleColorStops(stops, t);
    },
    [settings.colorMap, isSignedDiverging, scalarRange.maxAbs]
  );

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleFitBox = useCallback(() => {
    if (phase3.walls.length === 0) return handleResetView();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const w of phase3.walls) {
      for (const p of wallPolyline(w)) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
    const w = Math.max(0.1, maxX - minX);
    const h = Math.max(0.1, maxY - minY);
    const desired = Math.min(
      14,
      Math.max(1, Math.min(baseBounds.width / (w * 1.4), baseBounds.height / (h * 2.2)))
    );
    setZoom(desired);
    setPan({
      x: baseBounds.cx - (minX + maxX) * 0.5,
      y: -baseBounds.cy + (minY + maxY) * 0.5,
    });
  }, [phase3.walls, baseBounds, handleResetView]);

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
    if (Math.hypot(dxPx, dyPx) > 3) dragRef.current.moved = true;
    const scaleX = viewWidth / Math.max(1, rect.width);
    const scaleY = viewHeight / Math.max(1, rect.height);
    setPan({
      x: dragRef.current.panX + dxPx * scaleX,
      y: dragRef.current.panY + dyPx * scaleY,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const activeWall = useMemo(() => {
    const id = hoveredWallId ?? selectedWallId;
    if (!id) return null;
    return phase3.walls.find((w) => w.wallId === id) ?? null;
  }, [hoveredWallId, selectedWallId, phase3.walls]);

  const activeCompareWall = activeWall ? compareWallMap.get(activeWall.wallId) ?? null : null;

  // Twist deformation overlay geometry (rotates around computed shear center)
  const twistRadVisual = useMemo(() => {
    const rawRad = phase3.accumulatedTwistAtStationRad;
    const scaled = rawRad * settings.twistAmplification;
    const maxVis = (38 * Math.PI) / 180;
    return Math.max(-maxVis, Math.min(maxVis, scaled));
  }, [phase3.accumulatedTwistAtStationRad, settings.twistAmplification]);

  const twistPivot: Point2D = {
    x: phase3.shearCenter.xScM,
    y: phase3.shearCenter.yScM,
  };

  const twistedContour = useMemo(() => {
    if (settings.mode !== 'twist-comparison') return [];
    return section.extracted.airfoilContour.map((p) =>
      rotateAroundPoint(p, twistPivot, twistRadVisual)
    );
  }, [settings.mode, section.extracted.airfoilContour, twistPivot, twistRadVisual]);

  const peakWall = useMemo(() => {
    let best: ShearWallResult | null = null;
    let bestMag = -1;
    for (const w of phase3.walls) {
      const m = isStressMode ? w.tauMaxAbsMPa : w.qMaxAbsNm;
      if (m > bestMag) {
        bestMag = m;
        best = w;
      }
    }
    return best;
  }, [phase3.walls, isStressMode]);

  const formatStress = (mpa: number) =>
    unitSystem === 'IMPERIAL'
      ? `${(mpa * 0.145038).toFixed(2)} ksi`
      : `${mpa.toFixed(2)} MPa`;

  const formatFlow = (nPerM: number) =>
    unitSystem === 'IMPERIAL'
      ? `${(nPerM * 0.00571015).toFixed(2)} lbf/in`
      : `${(nPerM / 1000).toFixed(2)} kN/m`;

  const legendStops = COLOR_STOPS[settings.colorMap];
  const legendGradientCss = `linear-gradient(90deg, ${legendStops
    .map((c, idx) => `rgb(${c.join(',')}) ${Math.round((idx / (legendStops.length - 1)) * 100)}%`)
    .join(', ')})`;

  const arrowFracs = useMemo(() => {
    const n = Math.max(1, Math.min(4, Math.round(settings.arrowDensity)));
    if (n === 1) return [0.5];
    return Array.from({ length: n }, (_, i) => (i + 1) / (n + 1));
  }, [settings.arrowDensity]);

  return (
    <div className="relative bg-[#080C14] border border-slate-800 rounded-lg overflow-hidden select-none">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0F1521] border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <span className="font-semibold text-slate-100">
            {settings.mode === 'twist-comparison'
              ? '2D Cross-Section Twist Comparison (Deformed vs Undeformed)'
              : settings.mode === 'shear-stress'
                ? '2D Shear Stress Distribution (τ = q / t)'
                : settings.mode === 'compare-cases'
                  ? 'Load Case Delta Shear Flow (Δq = Case A − Case B)'
                  : '2D Thin-Walled Shear Flow & Shear Center Diagram'}
          </span>
          <span className="text-slate-500">·</span>
          <span className="font-mono-tabular text-sky-400">
            η = {(phase3.eta * 100).toFixed(1)}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(35, z * 1.25))}
            className="p-1.5 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, z / 1.25))}
            className="p-1.5 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitBox}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom to wing box"
          >
            <Focus className="w-3 h-3" />
            <span>Fit Box</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#151C28] border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="Reset view"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Main SVG Viewport */}
      <div className="relative h-[430px] w-full">
        <svg
          ref={svgRef}
          viewBox={viewBoxStr}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClick={() => {
            if (!dragRef.current.moved) onSelectWall(null);
          }}
        >
          <defs>
            <pattern id="p3-grid" width={0.25} height={0.25} patternUnits="userSpaceOnUse">
              <path
                d="M 0.25 0 L 0 0 0 0.25"
                fill="none"
                stroke="#131d2f"
                strokeWidth={pxScale * 0.7}
              />
            </pattern>
          </defs>
          <rect x={vbMinX} y={vbMinY} width={viewWidth} height={viewHeight} fill="url(#p3-grid)" />

          {/* Reference Airfoil OML Contour */}
          {section.extracted.airfoilContour.length > 0 && (
            <path
              d={pointsToClosedPath(section.extracted.airfoilContour)}
              fill="#0d1526"
              fillOpacity={0.55}
              stroke="#334155"
              strokeWidth={pxScale * 1.1}
              strokeDasharray={
                settings.mode === 'twist-comparison'
                  ? `${pxScale * 5} ${pxScale * 3}`
                  : undefined
              }
            />
          )}

          {/* Mode: Twist Comparison Deformed Cross-Section */}
          {settings.mode === 'twist-comparison' && twistedContour.length > 0 && (
            <>
              <path
                d={pointsToClosedPath(twistedContour)}
                fill="#0284c7"
                fillOpacity={0.14}
                stroke="#38bdf8"
                strokeWidth={pxScale * 1.8}
              />
              {phase3.walls.map((w) => {
                const rotPts = wallPolyline(w).map((p) =>
                  rotateAroundPoint(p, twistPivot, twistRadVisual)
                );
                return (
                  <path
                    key={`tw-${w.wallId}`}
                    d={pointsToOpenPath(rotPts)}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth={Math.max(pxScale * 3.2, w.thicknessM * 0.9)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}
            </>
          )}

          {/* Thin-Walled Midline Segments colored by Shear Flow / Stress */}
          {phase3.walls.map((wall) => {
            const pts = wallPolyline(wall);
            const cmpWall = compareWallMap.get(wall.wallId);
            const val = getWallDisplayValue(wall, settings.mode, cmpWall);
            const color =
              settings.mode === 'twist-comparison' ? '#64748b' : mapScalarToColor(val);
            const isSelected = selectedWallId === wall.wallId || hoveredWallId === wall.wallId;
            const baseStroke = Math.max(pxScale * 4.5, wall.thicknessM * 1.15);

            return (
              <g
                key={wall.wallId}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectWall(wall.wallId);
                }}
                onMouseEnter={() => setHoveredWallId(wall.wallId)}
                onMouseLeave={() => setHoveredWallId((cur) => (cur === wall.wallId ? null : cur))}
                className="cursor-pointer"
              >
                <path
                  d={pointsToOpenPath(pts)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={Math.max(pxScale * 16, baseStroke * 2.5)}
                />
                {isSelected && (
                  <path
                    d={pointsToOpenPath(pts)}
                    fill="none"
                    stroke="#f8fafc"
                    strokeOpacity={0.55}
                    strokeWidth={baseStroke + pxScale * 4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <path
                  d={pointsToOpenPath(pts)}
                  fill="none"
                  stroke={color}
                  strokeOpacity={settings.mode === 'twist-comparison' ? 0.55 : 0.96}
                  strokeWidth={baseStroke}
                  strokeDasharray={
                    settings.mode === 'twist-comparison'
                      ? `${pxScale * 4} ${pxScale * 3}`
                      : undefined
                  }
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* Shear Flow Directional Arrows */}
          {settings.showFlowArrows &&
            settings.mode !== 'twist-comparison' &&
            phase3.walls.map((wall) => {
              const pts = wallPolyline(wall);
              const val = getWallDisplayValue(wall, settings.mode, compareWallMap.get(wall.wallId));
              if (Math.abs(val) < 1e-6) return null;
              const signDir =
                settings.mode === 'shear-stress'
                  ? wall.qCombinedAvgNm >= 0
                    ? 1
                    : -1
                  : val >= 0
                    ? 1
                    : -1;
              const magNorm = clamp01(Math.abs(val) / Math.max(1e-9, scalarRange.maxAbs));
              const arrowLen = pxScale * (9 + 8 * magNorm) * settings.arrowScale;
              const arrowW = arrowLen * 0.45;

              return arrowFracs.map((f, idx) => {
                const { pt, tx, ty } = samplePolylinePointAndTangent(pts, f);
                const dx = tx * signDir;
                const dy = ty * signDir;
                const sx = pt.x;
                const sy = -pt.y;
                const tipX = sx + dx * arrowLen * 0.55;
                const tipY = sy - dy * arrowLen * 0.55;
                const backX = sx - dx * arrowLen * 0.45;
                const backY = sy + dy * arrowLen * 0.45;
                const nx = -dy;
                const ny = -dx;
                const p1x = backX + nx * arrowW;
                const p1y = backY + ny * arrowW;
                const p2x = backX - nx * arrowW;
                const p2y = backY - ny * arrowW;

                return (
                  <g key={`arr-${wall.wallId}-${idx}`} pointerEvents="none">
                    <polygon
                      points={`${tipX.toFixed(5)},${tipY.toFixed(5)} ${p1x.toFixed(5)},${p1y.toFixed(5)} ${p2x.toFixed(5)},${p2y.toFixed(5)}`}
                      fill="#f8fafc"
                      fillOpacity={0.92}
                      stroke="#020617"
                      strokeWidth={pxScale * 0.8}
                    />
                  </g>
                );
              });
            })}

          {/* Multi-Cell q0 Circulation Loops */}
          {settings.showCellLoops &&
            phase3.torsion.cells.map((cell) => {
              const pts = cellPolygonMap.get(cell.cellId) ?? [];
              if (pts.length === 0) return null;
              let cx = 0;
              let cy = 0;
              for (const p of pts) {
                cx += p.x;
                cy += p.y;
              }
              cx /= pts.length;
              cy /= pts.length;
              const radius = Math.max(
                pxScale * 14,
                Math.min(0.095, Math.sqrt(cell.enclosedAreaM2) * 0.2)
              );
              const qLoop =
                settings.mode === 'circulatory'
                  ? cell.q0FlexuralNm
                  : settings.mode === 'torsional'
                    ? cell.qTorsionCellNm
                    : cell.q0TotalNm;
              const ccw = qLoop >= 0;
              const labelY = -baseBounds.minY + pxScale * 24;

              return (
                <g key={`cell-loop-${cell.cellId}`} pointerEvents="none">
                  <circle
                    cx={cx}
                    cy={-cy}
                    r={radius}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity={0.65}
                    strokeWidth={pxScale * 1.4}
                    strokeDasharray={`${pxScale * 4} ${pxScale * 3}`}
                  />
                  <polygon
                    points={
                      ccw
                        ? `${(cx + radius).toFixed(5)},${(-cy - pxScale * 5.5).toFixed(5)} ${(cx + radius - pxScale * 3.8).toFixed(5)},${(-cy + pxScale * 2).toFixed(5)} ${(cx + radius + pxScale * 3.8).toFixed(5)},${(-cy + pxScale * 2).toFixed(5)}`
                        : `${(cx + radius).toFixed(5)},${(-cy + pxScale * 5.5).toFixed(5)} ${(cx + radius - pxScale * 3.8).toFixed(5)},${(-cy - pxScale * 2).toFixed(5)} ${(cx + radius + pxScale * 3.8).toFixed(5)},${(-cy - pxScale * 2).toFixed(5)}`
                    }
                    fill="#38bdf8"
                  />
                  <line
                    x1={cx}
                    y1={-cy + radius}
                    x2={cx}
                    y2={labelY - pxScale * 11}
                    stroke="#38bdf8"
                    strokeOpacity={0.45}
                    strokeWidth={pxScale * 0.9}
                    strokeDasharray={`${pxScale * 2.5} ${pxScale * 2.5}`}
                  />
                  <text
                    x={cx}
                    y={labelY}
                    textAnchor="middle"
                    fill="#bae6fd"
                    fontSize={pxScale * 9.5}
                    fontFamily="ui-monospace, monospace"
                    fontWeight="600"
                  >
                    {cell.cellId.replace('cell-', '').toUpperCase()}: {formatFlow(qLoop)}
                  </text>
                </g>
              );
            })}

          {/* Offset Dashed Vector between Centroid and Shear Center */}
          {settings.showCentroid && settings.showShearCenter && (
            <line
              x1={section.centroid.xM}
              y1={-section.centroid.yM}
              x2={phase3.shearCenter.xScM}
              y2={-phase3.shearCenter.yScM}
              stroke="#94a3b8"
              strokeWidth={pxScale * 1.3}
              strokeDasharray={`${pxScale * 4} ${pxScale * 3}`}
            />
          )}

          {/* Centroid Marker (CG) */}
          {settings.showCentroid && (() => {
            const cgLabelY = -baseBounds.minY + (settings.showCellLoops ? pxScale * 44 : pxScale * 24);
            return (
              <g pointerEvents="none">
                <circle
                  cx={section.centroid.xM}
                  cy={-section.centroid.yM}
                  r={pxScale * 6.5}
                  fill="#fbbf24"
                  fillOpacity={0.22}
                  stroke="#fbbf24"
                  strokeWidth={pxScale * 1.8}
                />
                <line
                  x1={section.centroid.xM - pxScale * 10}
                  y1={-section.centroid.yM}
                  x2={section.centroid.xM + pxScale * 10}
                  y2={-section.centroid.yM}
                  stroke="#fbbf24"
                  strokeWidth={pxScale * 1.3}
                />
                <line
                  x1={section.centroid.xM}
                  y1={-section.centroid.yM - pxScale * 10}
                  x2={section.centroid.xM}
                  y2={-section.centroid.yM + pxScale * 10}
                  stroke="#fbbf24"
                  strokeWidth={pxScale * 1.3}
                />
                <line
                  x1={section.centroid.xM}
                  y1={-section.centroid.yM + pxScale * 8}
                  x2={section.centroid.xM}
                  y2={cgLabelY - pxScale * 11}
                  stroke="#fbbf24"
                  strokeOpacity={0.55}
                  strokeWidth={pxScale * 0.95}
                  strokeDasharray={`${pxScale * 2.5} ${pxScale * 2.5}`}
                />
                <text
                  x={section.centroid.xM}
                  y={cgLabelY}
                  textAnchor="middle"
                  fill="#fde68a"
                  fontSize={pxScale * 10.5}
                  fontWeight="700"
                >
                  CG ({section.centroid.xM.toFixed(2)} m)
                </text>
              </g>
            );
          })()}

          {/* Shear Center Marker (SC) */}
          {settings.showShearCenter && (() => {
            const scLabelY = -baseBounds.maxY - pxScale * 24;
            return (
              <g pointerEvents="none">
                <circle
                  cx={phase3.shearCenter.xScM}
                  cy={-phase3.shearCenter.yScM}
                  r={pxScale * 7.5}
                  fill="#22d3ee"
                  fillOpacity={0.25}
                  stroke="#22d3ee"
                  strokeWidth={pxScale * 2}
                />
                <polygon
                  points={`${phase3.shearCenter.xScM.toFixed(5)},${(-phase3.shearCenter.yScM - pxScale * 11).toFixed(5)} ${(phase3.shearCenter.xScM + pxScale * 11).toFixed(5)},${(-phase3.shearCenter.yScM).toFixed(5)} ${phase3.shearCenter.xScM.toFixed(5)},${(-phase3.shearCenter.yScM + pxScale * 11).toFixed(5)} ${(phase3.shearCenter.xScM - pxScale * 11).toFixed(5)},${(-phase3.shearCenter.yScM).toFixed(5)}`}
                  fill="none"
                  stroke="#67e8f9"
                  strokeWidth={pxScale * 1.6}
                />
                <line
                  x1={phase3.shearCenter.xScM}
                  y1={-phase3.shearCenter.yScM - pxScale * 11}
                  x2={phase3.shearCenter.xScM}
                  y2={scLabelY + pxScale * 5}
                  stroke="#22d3ee"
                  strokeOpacity={0.6}
                  strokeWidth={pxScale * 0.95}
                  strokeDasharray={`${pxScale * 2.5} ${pxScale * 2.5}`}
                />
                <text
                  x={phase3.shearCenter.xScM}
                  y={scLabelY}
                  textAnchor="middle"
                  fill="#67e8f9"
                  fontSize={pxScale * 10.5}
                  fontWeight="700"
                >
                  SC ({phase3.shearCenter.chordwisePct.toFixed(1)}%c)
                </text>
              </g>
            );
          })()}

          {/* Peak Wall Marker */}
          {settings.showStressPeakMarker && peakWall && (
            <g pointerEvents="none">
              {(() => {
                const { pt } = samplePolylinePointAndTangent(wallPolyline(peakWall), 0.5);
                const tooCloseToSc =
                  settings.showShearCenter &&
                  Math.abs(pt.x - phase3.shearCenter.xScM) < pxScale * 110;
                const labelX = tooCloseToSc
                  ? pt.x >= phase3.shearCenter.xScM
                    ? phase3.shearCenter.xScM + pxScale * 125
                    : phase3.shearCenter.xScM - pxScale * 125
                  : pt.x;
                const labelY = -baseBounds.maxY - pxScale * 24;
                return (
                  <>
                    <circle
                      cx={pt.x}
                      cy={-pt.y}
                      r={pxScale * 8}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth={pxScale * 2}
                    />
                    <line
                      x1={pt.x}
                      y1={-pt.y - pxScale * 8}
                      x2={labelX}
                      y2={labelY + pxScale * 5}
                      stroke="#f43f5e"
                      strokeOpacity={0.65}
                      strokeWidth={pxScale * 0.95}
                      strokeDasharray={`${pxScale * 2.5} ${pxScale * 2.5}`}
                    />
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor="middle"
                      fill="#fda4af"
                      fontSize={pxScale * 10}
                      fontWeight="700"
                    >
                      Peak:{' '}
                      {isStressMode
                        ? formatStress(peakWall.tauMaxAbsMPa)
                        : formatFlow(peakWall.qCombinedAvgNm)}
                    </text>
                  </>
                );
              })()}
            </g>
          )}

          {/* Wall Labels */}
          {settings.showValueLabels &&
            phase3.walls.map((w) => {
              const { pt } = samplePolylinePointAndTangent(wallPolyline(w), 0.5);
              const val = getWallDisplayValue(w, settings.mode, compareWallMap.get(w.wallId));
              return (
                <text
                  key={`lbl-${w.wallId}`}
                  x={pt.x}
                  y={-pt.y - pxScale * 7}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize={pxScale * 9}
                  fontFamily="ui-monospace, monospace"
                  pointerEvents="none"
                >
                  {isStressMode ? formatStress(w.tauMaxAbsMPa) : formatFlow(val)}
                </text>
              );
            })}
        </svg>

        {/* Bottom-Left Scalar Colorbar Legend */}
        {settings.mode !== 'twist-comparison' ? (
          <div className="pointer-events-none absolute bottom-3 left-3 bg-[#0B0F17]/90 border border-slate-700/80 rounded px-2.5 py-1.5 text-[11px] backdrop-blur-sm">
            <div className="flex items-center justify-between gap-4 text-slate-300 font-medium mb-1">
              <span>
                {isStressMode
                  ? 'Shear Stress τ'
                  : settings.mode === 'compare-cases'
                    ? 'Delta Shear Flow Δq'
                    : 'Shear Flow q'}
              </span>
              <span className="font-mono-tabular text-slate-400">
                {isSignedDiverging
                  ? `±${isStressMode ? `${scalarRange.maxAbs.toFixed(1)} MPa` : formatFlow(scalarRange.maxAbs)}`
                  : `0 → ${isStressMode ? `${scalarRange.maxAbs.toFixed(1)} MPa` : formatFlow(scalarRange.maxAbs)}`}
              </span>
            </div>
            <div
              className="h-2 w-44 rounded-sm border border-slate-700"
              style={{ background: legendGradientCss }}
            />
          </div>
        ) : (
          <div className="pointer-events-none absolute bottom-3 left-3 bg-[#0B0F17]/90 border border-slate-700/80 rounded px-2.5 py-1.5 text-[11px] text-slate-200 backdrop-blur-sm space-y-0.5">
            <div className="font-semibold text-sky-300">
              Visual Twist Amplification: {settings.twistAmplification}x (visual scale only)
            </div>
            <div className="font-mono-tabular text-slate-400">
              Actual θ(η) = {phase3.accumulatedTwistAtStationDeg.toFixed(3)}° · Rendered ={' '}
              {((twistRadVisual * 180) / Math.PI).toFixed(2)}°
            </div>
          </div>
        )}

        {/* Hover / Selection Inspector Tooltip */}
        {activeWall && (
          <div className="pointer-events-none absolute top-3 right-3 bg-[#0B0F17]/95 border border-slate-700 rounded-md px-3 py-2 text-[11px] text-slate-200 shadow-xl w-64 space-y-1">
            <div className="font-semibold text-sky-300 truncate">{activeWall.componentName}</div>
            <div className="text-[10px] text-slate-400 font-mono-tabular">
              {activeWall.wallId} · t = {(activeWall.thicknessM * 1000).toFixed(2)} mm · G ={' '}
              {activeWall.shearModulusGPa.toFixed(1)} GPa
            </div>
            <div className="border-t border-slate-800 pt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono-tabular">
              <span className="text-slate-400">q_open:</span>
              <span className="text-right">{formatFlow(activeWall.qOpenAvgNm)}</span>
              <span className="text-slate-400">q_flex (closed):</span>
              <span className="text-right">{formatFlow(activeWall.qFlexuralAvgNm)}</span>
              <span className="text-slate-400">q_torsion:</span>
              <span className="text-right">{formatFlow(activeWall.qTorsionAvgNm)}</span>
              <span className="text-slate-200 font-semibold">q_combined:</span>
              <span className="text-right text-sky-300 font-semibold">
                {formatFlow(activeWall.qCombinedAvgNm)}
              </span>
              <span className="text-slate-200 font-semibold">Max |τ|:</span>
              <span className="text-right text-amber-300 font-semibold">
                {formatStress(activeWall.tauMaxAbsMPa)}
              </span>
              {activeCompareWall && (
                <>
                  <span className="text-slate-400">Δq (A − B):</span>
                  <span className="text-right text-emerald-300">
                    {formatFlow(activeWall.qCombinedAvgNm - activeCompareWall.qCombinedAvgNm)}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
