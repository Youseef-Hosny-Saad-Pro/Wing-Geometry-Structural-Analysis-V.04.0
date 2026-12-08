import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCustomPolygonAssembly } from '../analysis/SectionAnalysisEngine';
import {
  computeBoundsForPolygons,
  computeThinWalledSegmentsMoments,
  makeRectPolygon,
} from '../analysis/SectionGeometry';
import { ExtractedSectionComponent, ThinWalledSegment } from '../types/analysis';

function approx(actual: number, expected: number, relTol = 1e-6, label = '') {
  const denom = Math.max(1e-12, Math.abs(expected));
  const err = Math.abs(actual - expected) / denom;
  assert.ok(
    err <= relTol,
    `${label}: expected ${expected}, got ${actual} (rel err ${err.toExponential(3)})`
  );
}

test('Hollow rectangular section (polygon with cutout) matches exact (B*H^3 - b*h^3)/12', () => {
  const B = 0.3;
  const H = 0.5;
  const t = 0.02;
  const b = B - 2 * t;
  const h = H - 2 * t;

  const outer = makeRectPolygon(0, B, 0, H);
  const hole = makeRectPolygon(t, B - t, t, H - t);
  const comp: ExtractedSectionComponent = {
    id: 'hollow-box',
    parentId: null,
    name: 'Hollow Box',
    componentType: 'spar-web',
    materialRef: 'al-7075-t6',
    colorHex: '#38bdf8',
    visible: true,
    polygons: [{ outer, holes: [hole] }],
    midlines: [],
    wallThicknessM: t,
    bounds: computeBoundsForPolygons([{ outer }]),
  };

  const res = analyzeCustomPolygonAssembly([comp]);
  assert.equal(res.valid, true);

  const expectedA = B * H - b * h;
  const expectedIxx = (B * Math.pow(H, 3) - b * Math.pow(h, 3)) / 12;
  const expectedIyy = (H * Math.pow(B, 3) - h * Math.pow(b, 3)) / 12;

  approx(res.totalAreaM2, expectedA, 1e-9, 'Hollow Area');
  approx(res.centroidXM, B / 2, 1e-9, 'Hollow Cx');
  approx(res.centroidYM, H / 2, 1e-9, 'Hollow Cy');
  approx(res.ixxM4, expectedIxx, 1e-9, 'Hollow Ixx');
  approx(res.iyyM4, expectedIyy, 1e-9, 'Hollow Iyy');
  approx(res.sxxPosM3, expectedIxx / (H / 2), 1e-9, 'Hollow Sxx+');
  approx(res.syyPosM3, expectedIyy / (B / 2), 1e-9, 'Hollow Syy+');
});

test('Thin-walled rectangular section centerline integration matches exact multi-wall box', () => {
  // Box with midline width w_m = 0.40 m, midline height h_m = 0.20 m, uniform wall thickness t = 0.004 m
  const wm = 0.4;
  const hm = 0.2;
  const t = 0.004;

  const segments: ThinWalledSegment[] = [
    { id: 'top', start: { x: 0, y: hm / 2 }, end: { x: wm, y: hm / 2 }, thicknessM: t, lengthM: wm },
    { id: 'bot', start: { x: 0, y: -hm / 2 }, end: { x: wm, y: -hm / 2 }, thicknessM: t, lengthM: wm },
    { id: 'left', start: { x: 0, y: -hm / 2 }, end: { x: 0, y: hm / 2 }, thicknessM: t, lengthM: hm },
    { id: 'right', start: { x: wm, y: -hm / 2 }, end: { x: wm, y: hm / 2 }, thicknessM: t, lengthM: hm },
  ];

  const m = computeThinWalledSegmentsMoments(segments);
  const expectedA = 2 * (wm + hm) * t;
  const expectedIxx =
    2 * ((wm * Math.pow(t, 3)) / 12 + wm * t * Math.pow(hm / 2, 2)) +
    2 * ((t * Math.pow(hm, 3)) / 12);
  const expectedIyy =
    2 * ((t * Math.pow(wm, 3)) / 12) +
    2 * ((hm * Math.pow(t, 3)) / 12 + hm * t * Math.pow(wm / 2, 2));

  approx(m.areaM2, expectedA, 1e-9, 'Thin Box Area');
  approx(m.centroidXM, wm / 2, 1e-9, 'Thin Box Cx');
  approx(m.centroidYM, 0, 1e-9, 'Thin Box Cy');
  approx(m.ixxCentroidM4, expectedIxx, 1e-9, 'Thin Box Ixx');
  approx(m.iyyCentroidM4, expectedIyy, 1e-9, 'Thin Box Iyy');
});
