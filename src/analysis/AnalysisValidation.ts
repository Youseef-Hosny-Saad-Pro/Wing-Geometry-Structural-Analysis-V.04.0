import {
  AnalysisValidationIssue,
  ExtractedSectionComponent,
  Point2D,
} from '../types/analysis';
import { RibDesignParams, SkinStringerParams, SparDesignParams, WingGeometryParams } from '../types/engineering';
import { computePolygonsAggregateMoments, doBoundsOverlap } from './SectionGeometry';

/**
 * Checks whether two 2D polygons actually intersect by testing edge crossings and point-in-polygon.
 */
function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const cross = (o: Point2D, p: Point2D, q: Point2D) =>
    (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(b1, b2, a1);
  const d2 = cross(b1, b2, a2);
  const d3 = cross(a1, a2, b1);
  const d4 = cross(a1, a2, b2);
  const eps = 1e-8;
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-16) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonsStrictlyOverlap(a: Point2D[], b: Point2D[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  // Check interior centroid or mid-point containment (inset slightly to ignore boundary touch)
  const centroidA = a.reduce(
    (acc, p) => ({ x: acc.x + p.x / a.length, y: acc.y + p.y / a.length }),
    { x: 0, y: 0 }
  );
  const centroidB = b.reduce(
    (acc, p) => ({ x: acc.x + p.x / b.length, y: acc.y + p.y / b.length }),
    { x: 0, y: 0 }
  );
  if (pointInPolygon(centroidA, b) || pointInPolygon(centroidB, a)) return true;
  return false;
}

/**
 * Validates extracted wing section geometry or arbitrary custom polygon assemblies
 * so degenerate, overlapping, zero-area, or invalid geometries are never silently accepted.
 */
export function validateExtractedSection(
  components: ExtractedSectionComponent[],
  params?: {
    geometry: WingGeometryParams;
    spar: SparDesignParams;
    rib: RibDesignParams;
    skinStringer: SkinStringerParams;
  }
): AnalysisValidationIssue[] {
  const issues: AnalysisValidationIssue[] = [];

  if (params) {
    const { geometry, spar, skinStringer } = params;
    if (
      geometry.wingspanM <= 0 ||
      geometry.rootChordM <= 0 ||
      geometry.tipChordM <= 0 ||
      geometry.thicknessToChordRoot <= 0.01 ||
      geometry.thicknessToChordTip <= 0.01
    ) {
      issues.push({
        id: 'sec-invalid-planform',
        severity: 'error',
        code: 'INVALID_PLANFORM',
        message: 'Wing span, chord, or airfoil thickness-to-chord ratio is non-positive or degenerate.',
        componentIds: [],
      });
    }

    if (
      spar.frontSparChordFrac >= spar.rearSparChordFrac ||
      spar.frontSparChordFrac < 0.03 ||
      spar.rearSparChordFrac > 0.95
    ) {
      issues.push({
        id: 'sec-invalid-spar-order',
        severity: 'error',
        code: 'INVALID_TOPOLOGY',
        message: 'Front spar chord position must be strictly forward of rear spar within [3%, 95%] chord.',
        componentIds: ['front-spar-web', 'rear-spar-web'],
      });
    }

    if (
      spar.sparCount === 3 &&
      (spar.intermediateSparChordFrac <= spar.frontSparChordFrac + 0.02 ||
        spar.intermediateSparChordFrac >= spar.rearSparChordFrac - 0.02)
    ) {
      issues.push({
        id: 'sec-midspar-collision',
        severity: 'error',
        code: 'OVERLAPPING_COMPONENTS',
        message: 'Intermediate spar overlaps or violates minimum 2% chord clearance from primary spars.',
        componentIds: ['mid-spar-web', 'front-spar-web', 'rear-spar-web'],
      });
    }

    if (
      spar.webThicknessMm <= 0 ||
      spar.upperCapThicknessMm <= 0 ||
      spar.lowerCapThicknessMm <= 0 ||
      skinStringer.upperSkinThicknessMm <= 0 ||
      skinStringer.lowerSkinThicknessMm <= 0 ||
      skinStringer.stringerThicknessMm <= 0
    ) {
      issues.push({
        id: 'sec-nonpositive-wall',
        severity: 'error',
        code: 'THIN_OR_NEGATIVE_WALL',
        message: 'Structural wall thickness must be strictly positive (> 0 mm).',
        componentIds: [],
      });
    }
  }

  const visibleComponents = components.filter((c) => c.visible);
  if (visibleComponents.length === 0) {
    issues.push({
      id: 'sec-no-visible',
      severity: 'error',
      code: 'ZERO_AREA',
      message: 'No visible structural components remain in the cross-section.',
      componentIds: [],
    });
    return issues;
  }

  let totalArea = 0;
  const zeroAreaIds: string[] = [];
  const ultraThinIds: string[] = [];

  for (const c of visibleComponents) {
    const m = computePolygonsAggregateMoments(c.polygons);
    if (m.areaM2 <= 1e-10) {
      zeroAreaIds.push(c.id);
    } else {
      totalArea += m.areaM2;
    }
    if (c.wallThicknessM !== null && c.wallThicknessM < 0.0003) {
      ultraThinIds.push(c.id);
    }
  }

  if (zeroAreaIds.length > 0) {
    issues.push({
      id: 'sec-component-zero-area',
      severity: 'error',
      code: 'ZERO_AREA',
      message: `Component(s) have zero or negative cross-sectional area (possibly collapsed due to excessive cap/skin thickness): ${zeroAreaIds.join(', ')}.`,
      componentIds: zeroAreaIds,
    });
  }

  if (totalArea <= 1e-10) {
    issues.push({
      id: 'sec-total-zero-area',
      severity: 'error',
      code: 'ZERO_AREA',
      message: 'Total extracted cross-sectional area is zero.',
      componentIds: [],
    });
  }

  if (ultraThinIds.length > 0) {
    issues.push({
      id: 'sec-ultrathin-warning',
      severity: 'warning',
      code: 'THIN_OR_NEGATIVE_WALL',
      message: `Very thin wall (< 0.3 mm) detected on: ${ultraThinIds.join(', ')}.`,
      componentIds: ultraThinIds,
    });
  }

  // Pairwise polygon intersection check across visible components
  for (let i = 0; i < visibleComponents.length; i++) {
    for (let j = i + 1; j < visibleComponents.length; j++) {
      const a = visibleComponents[i];
      const b = visibleComponents[j];
      if (!doBoundsOverlap(a.bounds, b.bounds, 1e-5)) continue;

      let overlaps = false;
      for (const pa of a.polygons) {
        for (const pb of b.polygons) {
          if (polygonsStrictlyOverlap(pa.outer, pb.outer)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) break;
      }

      if (overlaps) {
        issues.push({
          id: `sec-overlap-${a.id}-${b.id}`,
          severity: 'error',
          code: 'OVERLAPPING_COMPONENTS',
          message: `Geometric overlap detected between "${a.name}" and "${b.name}" (double-counting prohibited).`,
          componentIds: [a.id, b.id],
        });
      }
    }
  }

  // Disconnected structural cell check (if both primary box skins and spars are visible, check proximity)
  const hasUpperSkin = visibleComponents.some((c) => c.id === 'upper-skin');
  const hasLowerSkin = visibleComponents.some((c) => c.id === 'lower-skin');
  const hasFrontSpar = visibleComponents.some((c) => c.id === 'front-spar-web');
  const hasRearSpar = visibleComponents.some((c) => c.id === 'rear-spar-web');
  if (!(hasUpperSkin && hasLowerSkin && hasFrontSpar && hasRearSpar)) {
    issues.push({
      id: 'sec-open-box-warning',
      severity: 'warning',
      code: 'DISCONNECTED_REGION',
      message: 'One or more primary wing-box walls (upper/lower skin, front/rear spar) are hidden or disconnected; section may represent an open profile.',
      componentIds: [],
    });
  }

  return issues;
}
