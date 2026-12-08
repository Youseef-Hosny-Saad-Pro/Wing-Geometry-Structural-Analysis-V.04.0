import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCustomPolygonAssembly, analyzeWingSectionAtEta } from '../analysis/SectionAnalysisEngine';
import { computeBoundsForPolygons, makeRectPolygon } from '../analysis/SectionGeometry';
import { getInitialBoeing737Phase1State } from '../engineering/defaultState';
import { buildWingGeometryModel } from '../geometry/wingGeometryEngine';
import { ExtractedSectionComponent } from '../types/analysis';

function approx(actual: number, expected: number, relTol = 1e-6, label = '') {
  const denom = Math.max(1e-12, Math.abs(expected));
  const err = Math.abs(actual - expected) / denom;
  assert.ok(
    err <= relTol,
    `${label}: expected ${expected}, got ${actual} (rel err ${err.toExponential(3)})`
  );
}

test('Asymmetric L-section matches analytical Area, Centroid, Ixx, Iyy, and negative Ixy', () => {
  // L-section in first quadrant:
  // Vertical leg: x in [0, 0.02], y in [0, 0.20]
  // Horizontal leg: x in [0.02, 0.14], y in [0, 0.02] (non-overlapping corner)
  const vPoly = makeRectPolygon(0, 0.02, 0, 0.2);
  const hPoly = makeRectPolygon(0.02, 0.14, 0, 0.02);

  const comps: ExtractedSectionComponent[] = [
    {
      id: 'v-leg',
      parentId: null,
      name: 'Vertical Leg',
      componentType: 'spar-web',
      materialRef: 'al-7075-t6',
      colorHex: '#38bdf8',
      visible: true,
      polygons: [{ outer: vPoly }],
      midlines: [],
      wallThicknessM: 0.02,
      bounds: computeBoundsForPolygons([{ outer: vPoly }]),
    },
    {
      id: 'h-leg',
      parentId: null,
      name: 'Horizontal Leg',
      componentType: 'spar-cap',
      materialRef: 'al-7075-t6',
      colorHex: '#fbbf24',
      visible: true,
      polygons: [{ outer: hPoly }],
      midlines: [],
      wallThicknessM: 0.02,
      bounds: computeBoundsForPolygons([{ outer: hPoly }]),
    },
  ];

  const res = analyzeCustomPolygonAssembly(comps);
  assert.equal(res.valid, true);

  const a1 = 0.02 * 0.2;
  const x1 = 0.01;
  const y1 = 0.1;
  const a2 = 0.12 * 0.02;
  const x2 = 0.08;
  const y2 = 0.01;
  const expectedA = a1 + a2;
  const expectedCx = (a1 * x1 + a2 * x2) / expectedA;
  const expectedCy = (a1 * y1 + a2 * y2) / expectedA;

  const expectedIxx =
    (0.02 * Math.pow(0.2, 3)) / 12 +
    a1 * Math.pow(y1 - expectedCy, 2) +
    (0.12 * Math.pow(0.02, 3)) / 12 +
    a2 * Math.pow(y2 - expectedCy, 2);
  const expectedIyy =
    (0.2 * Math.pow(0.02, 3)) / 12 +
    a1 * Math.pow(x1 - expectedCx, 2) +
    (0.02 * Math.pow(0.12, 3)) / 12 +
    a2 * Math.pow(x2 - expectedCx, 2);
  const expectedIxy =
    a1 * (x1 - expectedCx) * (y1 - expectedCy) +
    a2 * (x2 - expectedCx) * (y2 - expectedCy);

  approx(res.totalAreaM2, expectedA, 1e-9, 'L Area');
  approx(res.centroidXM, expectedCx, 1e-9, 'L Cx');
  approx(res.centroidYM, expectedCy, 1e-9, 'L Cy');
  approx(res.ixxM4, expectedIxx, 1e-9, 'L Ixx');
  approx(res.iyyM4, expectedIyy, 1e-9, 'L Iyy');
  approx(res.ixyM4, expectedIxy, 1e-9, 'L Ixy');
  assert.ok(res.ixyM4 < 0, 'L-section in Q1 must have negative Ixy');
});

test('Multi-component built-up Boeing 737-800 wing box section responds accurately to Phase 1 geometry edits', () => {
  const init = getInitialBoeing737Phase1State();
  const model = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer
  );

  const mid = analyzeWingSectionAtEta(
    0.5,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer,
    model.ribs,
    model.components
  );

  assert.equal(mid.valid, true);
  assert.equal(mid.status, 'updated');
  assert.ok(mid.geometrySummary.totalAreaM2 > 0.01, 'Wing box must have positive area');
  assert.equal(mid.geometrySummary.enclosedCellCount, 2, 'Should detect LE D-nose + main box cells');

  // Traceability check: sum of component areas and Ixx contributions must match totals exactly
  const sumCompArea = mid.componentContributions.reduce((s, c) => s + c.areaM2, 0);
  const sumCompIxx = mid.componentContributions.reduce((s, c) => s + c.contributionIxxM4, 0);
  approx(sumCompArea, mid.geometrySummary.totalAreaM2, 1e-9, 'Sum component areas');
  approx(sumCompIxx, mid.secondMoments.ixxM4, 1e-9, 'Sum component Ixx contributions');

  // Increasing upper skin thickness must increase total area and raise centroid Y
  const thickerSkin = { ...init.skinStringer, upperSkinThicknessMm: 20 };
  const thickerModel = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    init.rib,
    thickerSkin
  );
  const midThick = analyzeWingSectionAtEta(
    0.5,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    thickerSkin,
    thickerModel.ribs,
    thickerModel.components
  );
  assert.equal(midThick.valid, true);
  assert.ok(midThick.geometrySummary.totalAreaM2 > mid.geometrySummary.totalAreaM2);
  assert.ok(midThick.centroid.yM > mid.centroid.yM);
  assert.ok(midThick.secondMoments.ixxM4 > mid.secondMoments.ixxM4);

  // Adding a 3rd intermediate spar splits main box into 2 box cells -> 3 enclosed cells total
  const threeSpar = { ...init.spar, sparCount: 3 as const, intermediateSparChordFrac: 0.42 };
  const threeModel = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    threeSpar,
    init.rib,
    init.skinStringer
  );
  const midThree = analyzeWingSectionAtEta(
    0.4,
    init.aircraft.id,
    init.geometry,
    threeSpar,
    init.rib,
    init.skinStringer,
    threeModel.ribs,
    threeModel.components
  );
  assert.equal(midThree.valid, true);
  assert.equal(midThree.geometrySummary.enclosedCellCount, 3, '3 spars + D-nose = 3 enclosed cells');

  // Root section must have larger Ixx than tip section
  const root = analyzeWingSectionAtEta(
    0.05,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer,
    model.ribs,
    model.components
  );
  const tip = analyzeWingSectionAtEta(
    0.95,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer,
    model.ribs,
    model.components
  );
  assert.ok(root.secondMoments.ixxM4 > tip.secondMoments.ixxM4 * 5);
});
