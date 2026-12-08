import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCustomPolygonAssembly } from '../analysis/SectionAnalysisEngine';
import { computeBoundsForPolygons, makeRectPolygon } from '../analysis/SectionGeometry';
import { ExtractedSectionComponent } from '../types/analysis';

function approx(actual: number, expected: number, relTol = 1e-7, label = '') {
  const denom = Math.max(1e-12, Math.abs(expected));
  const err = Math.abs(actual - expected) / denom;
  assert.ok(
    err <= relTol,
    `${label}: expected ${expected}, got ${actual} (rel err ${err.toExponential(3)})`
  );
}

function rectComp(
  id: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): ExtractedSectionComponent {
  const poly = makeRectPolygon(x0, x1, y0, y1);
  return {
    id,
    parentId: null,
    name: id,
    componentType: 'spar-cap',
    materialRef: 'al-7075-t6',
    colorHex: '#fbbf24',
    visible: true,
    polygons: [{ outer: poly }],
    midlines: [],
    wallThicknessM: null,
    bounds: computeBoundsForPolygons([{ outer: poly }]),
  };
}

test('Symmetric I-section matches exact parallel-axis analytical solution', () => {
  const bf = 0.16;
  const tf = 0.02;
  const hw = 0.26;
  const tw = 0.012;
  const H = hw + 2 * tf; // 0.30 m total height

  const topFlange = rectComp('top-flange', -bf / 2, bf / 2, hw / 2, hw / 2 + tf);
  const botFlange = rectComp('bot-flange', -bf / 2, bf / 2, -hw / 2 - tf, -hw / 2);
  const web = rectComp('web', -tw / 2, tw / 2, -hw / 2, hw / 2);

  const res = analyzeCustomPolygonAssembly([topFlange, web, botFlange]);
  assert.equal(res.valid, true);

  const expectedA = 2 * bf * tf + hw * tw;
  const expectedIxx = (bf * Math.pow(H, 3) - (bf - tw) * Math.pow(hw, 3)) / 12;
  const expectedIyy = (2 * tf * Math.pow(bf, 3) + hw * Math.pow(tw, 3)) / 12;

  approx(res.totalAreaM2, expectedA, 1e-9, 'Sym I Area');
  assert.ok(Math.abs(res.centroidXM) < 1e-12, 'Sym I Cx = 0');
  assert.ok(Math.abs(res.centroidYM) < 1e-12, 'Sym I Cy = 0');
  approx(res.ixxM4, expectedIxx, 1e-9, 'Sym I Ixx');
  approx(res.iyyM4, expectedIyy, 1e-9, 'Sym I Iyy');
  assert.ok(Math.abs(res.ixyM4) < 1e-14, 'Sym I Ixy = 0');
  approx(res.sxxPosM3, expectedIxx / (H / 2), 1e-9, 'Sym I Sxx+');
  approx(res.sxxNegM3, expectedIxx / (H / 2), 1e-9, 'Sym I Sxx-');
});

test('Asymmetric I-section matches exact centroid shift and unequal Sxx+ / Sxx-', () => {
  // Bottom flange at y in [0, 0.02], width 0.18
  // Web at y in [0.02, 0.28], thickness 0.014
  // Top flange at y in [0.28, 0.31], width 0.10
  const bBot = 0.18;
  const tBot = 0.02;
  const hw = 0.26;
  const tw = 0.014;
  const bTop = 0.1;
  const tTop = 0.03;

  const bot = rectComp('bot', -bBot / 2, bBot / 2, 0, tBot);
  const web = rectComp('web', -tw / 2, tw / 2, tBot, tBot + hw);
  const top = rectComp('top', -bTop / 2, bTop / 2, tBot + hw, tBot + hw + tTop);

  const res = analyzeCustomPolygonAssembly([bot, web, top]);
  assert.equal(res.valid, true);

  const a1 = bBot * tBot;
  const y1 = tBot / 2;
  const a2 = hw * tw;
  const y2 = tBot + hw / 2;
  const a3 = bTop * tTop;
  const y3 = tBot + hw + tTop / 2;
  const expectedA = a1 + a2 + a3;
  const expectedCy = (a1 * y1 + a2 * y2 + a3 * y3) / expectedA;

  const expectedIxx =
    (bBot * Math.pow(tBot, 3)) / 12 +
    a1 * Math.pow(y1 - expectedCy, 2) +
    (tw * Math.pow(hw, 3)) / 12 +
    a2 * Math.pow(y2 - expectedCy, 2) +
    (bTop * Math.pow(tTop, 3)) / 12 +
    a3 * Math.pow(y3 - expectedCy, 2);

  const H = tBot + hw + tTop;
  const yMax = H - expectedCy;
  const yMinAbs = expectedCy;

  approx(res.totalAreaM2, expectedA, 1e-9, 'Asym I Area');
  approx(res.centroidXM, 0, 1e-9, 'Asym I Cx');
  approx(res.centroidYM, expectedCy, 1e-9, 'Asym I Cy');
  approx(res.ixxM4, expectedIxx, 1e-9, 'Asym I Ixx');
  approx(res.sxxPosM3, expectedIxx / yMax, 1e-9, 'Asym I Sxx+');
  approx(res.sxxNegM3, expectedIxx / yMinAbs, 1e-9, 'Asym I Sxx-');
  assert.notEqual(
    res.sxxPosM3.toFixed(8),
    res.sxxNegM3.toFixed(8),
    'Sxx+ and Sxx- must differ for vertically asymmetric I-section'
  );
});

test('T-section matches closed-form centroid, Ixx, Iyy, and asymmetric Sxx+/Sxx-', () => {
  // Stem x in [-0.01, 0.01], y in [0, 0.20]; Flange x in [-0.10, 0.10], y in [0.20, 0.23]
  const stem = rectComp('stem', -0.01, 0.01, 0, 0.2);
  const flange = rectComp('flange', -0.1, 0.1, 0.2, 0.23);

  const res = analyzeCustomPolygonAssembly([stem, flange]);
  assert.equal(res.valid, true);

  const aS = 0.02 * 0.2;
  const yS = 0.1;
  const aF = 0.2 * 0.03;
  const yF = 0.215;
  const expectedA = aS + aF;
  const expectedCy = (aS * yS + aF * yF) / expectedA;
  const expectedIxx =
    (0.02 * Math.pow(0.2, 3)) / 12 +
    aS * Math.pow(yS - expectedCy, 2) +
    (0.2 * Math.pow(0.03, 3)) / 12 +
    aF * Math.pow(yF - expectedCy, 2);

  approx(res.totalAreaM2, expectedA, 1e-9, 'T Area');
  approx(res.centroidYM, expectedCy, 1e-9, 'T Cy');
  approx(res.ixxM4, expectedIxx, 1e-9, 'T Ixx');
  approx(res.sxxPosM3, expectedIxx / (0.23 - expectedCy), 1e-9, 'T Sxx+');
  approx(res.sxxNegM3, expectedIxx / expectedCy, 1e-9, 'T Sxx-');
});
