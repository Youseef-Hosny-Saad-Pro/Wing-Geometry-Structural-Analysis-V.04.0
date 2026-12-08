import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCustomPolygonAssembly } from '../analysis/SectionAnalysisEngine';
import {
  computeBoundsForPolygons,
  makeCirclePolygon,
  makeRectPolygon,
} from '../analysis/SectionGeometry';
import { ExtractedSectionComponent } from '../types/analysis';

function approx(actual: number, expected: number, relTol = 1e-6, label = '') {
  const denom = Math.max(1e-12, Math.abs(expected));
  const err = Math.abs(actual - expected) / denom;
  assert.ok(
    err <= relTol,
    `${label}: expected ${expected}, got ${actual} (rel err ${err.toExponential(3)})`
  );
}

function makeComp(
  id: string,
  outer: Array<{ x: number; y: number }>,
  holes?: Array<Array<{ x: number; y: number }>>
): ExtractedSectionComponent {
  const polygons = [{ outer, holes }];
  return {
    id,
    parentId: null,
    name: id,
    componentType: 'spar-web',
    materialRef: 'al-7075-t6',
    colorHex: '#38bdf8',
    visible: true,
    polygons,
    midlines: [],
    wallThicknessM: null,
    bounds: computeBoundsForPolygons(polygons),
  };
}

test('Solid rectangular section matches exact analytical Area, Centroid, Ixx, Iyy, Ixy, Sxx, Syy', () => {
  // Rectangle centered at (x=0.35, y=0.10), width b=0.20 m, height h=0.40 m
  const b = 0.2;
  const h = 0.4;
  const cx = 0.35;
  const cy = 0.1;
  const poly = makeRectPolygon(cx - b / 2, cx + b / 2, cy - h / 2, cy + h / 2);

  const res = analyzeCustomPolygonAssembly([makeComp('rect', poly)]);
  assert.equal(res.valid, true);

  const expectedA = b * h;
  const expectedIxx = (b * Math.pow(h, 3)) / 12;
  const expectedIyy = (h * Math.pow(b, 3)) / 12;
  const expectedSxx = (b * h * h) / 6;
  const expectedSyy = (h * b * b) / 6;

  approx(res.totalAreaM2, expectedA, 1e-9, 'Area');
  approx(res.centroidXM, cx, 1e-9, 'Centroid X');
  approx(res.centroidYM, cy, 1e-9, 'Centroid Y');
  approx(res.ixxM4, expectedIxx, 1e-9, 'Ixx');
  approx(res.iyyM4, expectedIyy, 1e-9, 'Iyy');
  assert.ok(Math.abs(res.ixyM4) < 1e-14, 'Ixy should vanish for aligned rectangle');
  approx(res.i1M4, Math.max(expectedIxx, expectedIyy), 1e-9, 'I1');
  approx(res.i2M4, Math.min(expectedIxx, expectedIyy), 1e-9, 'I2');
  approx(res.sxxPosM3, expectedSxx, 1e-9, 'Sxx+');
  approx(res.sxxNegM3, expectedSxx, 1e-9, 'Sxx-');
  approx(res.syyPosM3, expectedSyy, 1e-9, 'Syy+');
  approx(res.syyNegM3, expectedSyy, 1e-9, 'Syy-');
});

test('Circular section matches analytical pi*r^2 and (pi/4)*r^4 within discretization tolerance', () => {
  const r = 0.15;
  const cx = 0.2;
  const cy = -0.05;
  const circle = makeCirclePolygon(cx, cy, r, 256);

  const res = analyzeCustomPolygonAssembly([makeComp('circle', circle)]);
  assert.equal(res.valid, true);

  const expectedA = Math.PI * r * r;
  const expectedI = (Math.PI * Math.pow(r, 4)) / 4;
  approx(res.totalAreaM2, expectedA, 1e-3, 'Circle Area');
  approx(res.centroidXM, cx, 1e-6, 'Circle Cx');
  approx(res.centroidYM, cy, 1e-6, 'Circle Cy');
  approx(res.ixxM4, expectedI, 1e-3, 'Circle Ixx');
  approx(res.iyyM4, expectedI, 1e-3, 'Circle Iyy');
  approx(res.i1M4, expectedI, 1e-3, 'Circle I1');
  approx(res.i2M4, expectedI, 1e-3, 'Circle I2');
});
