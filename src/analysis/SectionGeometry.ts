import { Point2D, PolygonRegion, RawMoments, ThinWalledSegment } from '../types/analysis';

/**
 * Signed polygon area & moments using exact Green's Theorem integration
 * around a closed vertex loop. Positive for counter-clockwise orientation.
 */
export function computeSimplePolygonMoments(vertices: Point2D[]): RawMoments {
  const n = vertices.length;
  if (n < 3) {
    return {
      areaM2: 0,
      qxM3: 0,
      qyM3: 0,
      ixxOriginM4: 0,
      iyyOriginM4: 0,
      ixyOriginM4: 0,
      centroidXM: 0,
      centroidYM: 0,
      ixxCentroidM4: 0,
      iyyCentroidM4: 0,
      ixyCentroidM4: 0,
    };
  }

  let twiceArea = 0;
  let sixQy = 0; // int x dA
  let sixQx = 0; // int y dA
  let twelveIxx = 0; // int y^2 dA
  let twelveIyy = 0; // int x^2 dA
  let twentyFourIxy = 0; // int x*y dA

  for (let i = 0; i < n; i++) {
    const p0 = vertices[i];
    const p1 = vertices[(i + 1) % n];
    const cross = p0.x * p1.y - p1.x * p0.y;

    twiceArea += cross;
    sixQy += (p0.x + p1.x) * cross;
    sixQx += (p0.y + p1.y) * cross;
    twelveIxx += (p0.y * p0.y + p0.y * p1.y + p1.y * p1.y) * cross;
    twelveIyy += (p0.x * p0.x + p0.x * p1.x + p1.x * p1.x) * cross;
    twentyFourIxy +=
      (p0.x * p1.y + 2 * p0.x * p0.y + 2 * p1.x * p1.y + p1.x * p0.y) * cross;
  }

  const area = 0.5 * twiceArea;
  const qy = sixQy / 6;
  const qx = sixQx / 6;
  const ixx0 = twelveIxx / 12;
  const iyy0 = twelveIyy / 12;
  const ixy0 = twentyFourIxy / 24;

  const absA = Math.abs(area);
  const cx = absA > 1e-16 ? qy / area : 0;
  const cy = absA > 1e-16 ? qx / area : 0;

  return {
    areaM2: area,
    qxM3: qx,
    qyM3: qy,
    ixxOriginM4: ixx0,
    iyyOriginM4: iyy0,
    ixyOriginM4: ixy0,
    centroidXM: cx,
    centroidYM: cy,
    ixxCentroidM4: ixx0 - area * cy * cy,
    iyyCentroidM4: iyy0 - area * cx * cx,
    ixyCentroidM4: ixy0 - area * cx * cy,
  };
}

/**
 * Ensures positive (CCW) or negative (CW) polygon orientation.
 */
export function ensurePolygonOrientation(vertices: Point2D[], ccw = true): Point2D[] {
  const m = computeSimplePolygonMoments(vertices);
  if ((ccw && m.areaM2 < 0) || (!ccw && m.areaM2 > 0)) {
    return [...vertices].reverse();
  }
  return vertices;
}

/**
 * Computes exact section moments for a polygon region with optional interior holes.
 * Outer boundary is normalized CCW (+), holes are normalized CW (-).
 */
export function computePolygonRegionMoments(region: PolygonRegion): RawMoments {
  const outer = ensurePolygonOrientation(region.outer, true);
  const base = computeSimplePolygonMoments(outer);

  let area = base.areaM2;
  let qx = base.qxM3;
  let qy = base.qyM3;
  let ixx0 = base.ixxOriginM4;
  let iyy0 = base.iyyOriginM4;
  let ixy0 = base.ixyOriginM4;

  if (region.holes) {
    for (const h of region.holes) {
      const cwHole = ensurePolygonOrientation(h, false);
      const hm = computeSimplePolygonMoments(cwHole);
      area += hm.areaM2;
      qx += hm.qxM3;
      qy += hm.qyM3;
      ixx0 += hm.ixxOriginM4;
      iyy0 += hm.iyyOriginM4;
      ixy0 += hm.ixyOriginM4;
    }
  }

  const cx = Math.abs(area) > 1e-16 ? qy / area : 0;
  const cy = Math.abs(area) > 1e-16 ? qx / area : 0;

  return {
    areaM2: area,
    qxM3: qx,
    qyM3: qy,
    ixxOriginM4: ixx0,
    iyyOriginM4: iyy0,
    ixyOriginM4: ixy0,
    centroidXM: cx,
    centroidYM: cy,
    ixxCentroidM4: ixx0 - area * cy * cy,
    iyyCentroidM4: iyy0 - area * cx * cx,
    ixyCentroidM4: ixy0 - area * cx * cy,
  };
}

/**
 * Aggregates exact moments over a collection of PolygonRegions (disjoint parts of one component).
 */
export function computePolygonsAggregateMoments(regions: PolygonRegion[]): RawMoments {
  let area = 0;
  let qx = 0;
  let qy = 0;
  let ixx0 = 0;
  let iyy0 = 0;
  let ixy0 = 0;

  for (const r of regions) {
    const m = computePolygonRegionMoments(r);
    area += m.areaM2;
    qx += m.qxM3;
    qy += m.qyM3;
    ixx0 += m.ixxOriginM4;
    iyy0 += m.iyyOriginM4;
    ixy0 += m.ixyOriginM4;
  }

  const cx = Math.abs(area) > 1e-16 ? qy / area : 0;
  const cy = Math.abs(area) > 1e-16 ? qx / area : 0;

  return {
    areaM2: area,
    qxM3: qx,
    qyM3: qy,
    ixxOriginM4: ixx0,
    iyyOriginM4: iyy0,
    ixyOriginM4: ixy0,
    centroidXM: cx,
    centroidYM: cy,
    ixxCentroidM4: ixx0 - area * cy * cy,
    iyyCentroidM4: iyy0 - area * cx * cx,
    ixyCentroidM4: ixy0 - area * cx * cy,
  };
}

/**
 * Line-integral moments along thin-walled structural segment(s) with thickness t.
 * Exact thin-wall centerline formulation:
 * Ixx_c = (t * L^3 / 12) * sin^2(alpha) + (L * t^3 / 12) * cos^2(alpha)
 */
export function computeThinWalledSegmentsMoments(segments: ThinWalledSegment[]): RawMoments {
  let area = 0;
  let qx = 0;
  let qy = 0;
  let ixx0 = 0;
  let iyy0 = 0;
  let ixy0 = 0;

  for (const seg of segments) {
    const dx = seg.end.x - seg.start.x;
    const dy = seg.end.y - seg.start.y;
    const L = Math.hypot(dx, dy);
    const t = seg.thicknessM;
    if (L <= 1e-12 || t <= 0) continue;

    const aSeg = L * t;
    const cx = 0.5 * (seg.start.x + seg.end.x);
    const cy = 0.5 * (seg.start.y + seg.end.y);

    const cosA = dx / L;
    const sinA = dy / L;
    const ixxLocal = (t * L * L * L * sinA * sinA + L * t * t * t * cosA * cosA) / 12;
    const iyyLocal = (t * L * L * L * cosA * cosA + L * t * t * t * sinA * sinA) / 12;
    const ixyLocal = ((t * L * L * L - L * t * t * t) / 12) * sinA * cosA;

    area += aSeg;
    qx += aSeg * cy;
    qy += aSeg * cx;
    ixx0 += ixxLocal + aSeg * cy * cy;
    iyy0 += iyyLocal + aSeg * cx * cx;
    ixy0 += ixyLocal + aSeg * cx * cy;
  }

  const cxTot = area > 1e-16 ? qy / area : 0;
  const cyTot = area > 1e-16 ? qx / area : 0;

  return {
    areaM2: area,
    qxM3: qx,
    qyM3: qy,
    ixxOriginM4: ixx0,
    iyyOriginM4: iyy0,
    ixyOriginM4: ixy0,
    centroidXM: cxTot,
    centroidYM: cyTot,
    ixxCentroidM4: ixx0 - area * cyTot * cyTot,
    iyyCentroidM4: iyy0 - area * cxTot * cxTot,
    ixyCentroidM4: ixy0 - area * cxTot * cyTot,
  };
}

/**
 * Helper to construct a closed axis-aligned rectangle polygon (CCW).
 */
export function makeRectPolygon(xMin: number, xMax: number, yMin: number, yMax: number): Point2D[] {
  const x0 = Math.min(xMin, xMax);
  const x1 = Math.max(xMin, xMax);
  const y0 = Math.min(yMin, yMax);
  const y1 = Math.max(yMin, yMax);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Helper to construct a closed circle polygon (for analytical verification tests).
 */
export function makeCirclePolygon(cx: number, cy: number, radius: number, segments = 128): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (2 * Math.PI * i) / segments;
    pts.push({
      x: cx + radius * Math.cos(theta),
      y: cy + radius * Math.sin(theta),
    });
  }
  return pts;
}

/**
 * Computes axis-aligned bounding box for a set of polygon regions.
 */
export function computeBoundsForPolygons(regions: PolygonRegion[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const r of regions) {
    for (const p of r.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Axis-aligned bounding box overlap check with geometric epsilon tolerance.
 */
export function doBoundsOverlap(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number },
  tol = 1e-6
): boolean {
  return (
    a.maxX - tol > b.minX &&
    b.maxX - tol > a.minX &&
    a.maxY - tol > b.minY &&
    b.maxY - tol > a.minY
  );
}
