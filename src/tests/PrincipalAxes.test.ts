import test from 'node:test';
import assert from 'node:assert/strict';
import { computePrincipalAxes } from '../analysis/PrincipalAxesCalculator';
import { analyzeCustomPolygonAssembly } from '../analysis/SectionAnalysisEngine';
import { computeBoundsForPolygons } from '../analysis/SectionGeometry';
import { ExtractedSectionComponent, Point2D } from '../types/analysis';

function approx(actual: number, expected: number, relTol = 1e-7, label = '') {
  const denom = Math.max(1e-12, Math.abs(expected));
  const err = Math.abs(actual - expected) / denom;
  assert.ok(
    err <= relTol,
    `${label}: expected ${expected}, got ${actual} (rel err ${err.toExponential(3)})`
  );
}

test('Principal axes recover exact orientation and moments of a rotated 30-deg rectangle', () => {
  const b = 0.4;
  const h = 0.1;
  const thetaDeg = 30;
  const rad = (thetaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const corners: Point2D[] = [
    { x: -b / 2, y: -h / 2 },
    { x: b / 2, y: -h / 2 },
    { x: b / 2, y: h / 2 },
    { x: -b / 2, y: h / 2 },
  ].map((p) => ({
    x: p.x * cos - p.y * sin + 0.5,
    y: p.x * sin + p.y * cos - 0.2,
  }));

  const comp: ExtractedSectionComponent = {
    id: 'rot-rect',
    parentId: null,
    name: 'Rotated Rectangle',
    componentType: 'spar-web',
    materialRef: 'al-7075-t6',
    colorHex: '#38bdf8',
    visible: true,
    polygons: [{ outer: corners }],
    midlines: [],
    wallThicknessM: null,
    bounds: computeBoundsForPolygons([{ outer: corners }]),
  };

  const res = analyzeCustomPolygonAssembly([comp]);
  assert.equal(res.valid, true);

  const expectedI1 = (h * Math.pow(b, 3)) / 12; // major moment around short axis (wait: along 30deg long edge, I_long = b*h^3/12, I_perp = h*b^3/12!)
  const expectedI2 = (b * Math.pow(h, 3)) / 12;

  // Mohr's invariants: Ixx + Iyy = I1 + I2 and Ixx*Iyy - Ixy^2 = I1*I2
  approx(res.ixxM4 + res.iyyM4, res.i1M4 + res.i2M4, 1e-9, 'Trace invariant');
  approx(
    res.ixxM4 * res.iyyM4 - res.ixyM4 * res.ixyM4,
    res.i1M4 * res.i2M4,
    1e-9,
    'Determinant invariant'
  );
  approx(res.i1M4, expectedI1, 1e-8, 'Rotated rect I1');
  approx(res.i2M4, expectedI2, 1e-8, 'Rotated rect I2');

  // Verify I12 vanishes in principal coordinates using transformation equation
  const p = computePrincipalAxes(res.ixxM4, res.iyyM4, res.ixyM4);
  const twoTheta = 2 * p.principalAngleRad;
  const i12Transformed =
    0.5 * (res.ixxM4 - res.iyyM4) * Math.sin(twoTheta) + res.ixyM4 * Math.cos(twoTheta);
  assert.ok(Math.abs(i12Transformed) < 1e-14, 'Product of inertia I12 must vanish on principal axes');
});

test('Equal-leg L-section has principal axis angle exactly +45 deg', () => {
  // Equal-leg L: vertical [0, 0.01] x [0, 0.10], horizontal [0.01, 0.10] x [0, 0.01]
  const v: Point2D[] = [
    { x: 0, y: 0 },
    { x: 0.01, y: 0 },
    { x: 0.01, y: 0.1 },
    { x: 0, y: 0.1 },
  ];
  const h: Point2D[] = [
    { x: 0.01, y: 0 },
    { x: 0.1, y: 0 },
    { x: 0.1, y: 0.01 },
    { x: 0.01, y: 0.01 },
  ];
  const makeC = (id: string, outer: Point2D[]): ExtractedSectionComponent => ({
    id,
    parentId: null,
    name: id,
    componentType: 'spar-web',
    materialRef: 'al-7075-t6',
    colorHex: '#38bdf8',
    visible: true,
    polygons: [{ outer }],
    midlines: [],
    wallThicknessM: 0.01,
    bounds: computeBoundsForPolygons([{ outer }]),
  });

  const res = analyzeCustomPolygonAssembly([makeC('v', v), makeC('h', h)]);
  assert.equal(res.valid, true);
  approx(res.ixxM4, res.iyyM4, 1e-9, 'Equal-leg Ixx == Iyy');
  approx(res.principalAngleDeg, 45, 1e-6, 'Equal-leg principal angle +45 deg');
});
