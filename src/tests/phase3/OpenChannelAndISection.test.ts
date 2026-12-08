import assert from 'node:assert/strict';
import test from 'node:test';
import { solveCustomThinWalledSection } from '../../analysis/phase3/CustomSectionBenchmarks';
import { EngineeringLoadCase } from '../../types/phase3';

function makeLoad(overrides: Partial<EngineeringLoadCase>): EngineeringLoadCase {
  return {
    id: 'test-open',
    name: 'Test Open Load',
    description: 'Analytical open section test',
    source: 'user-defined',
    referenceSystem: 'local-section',
    verticalShearKN: 0,
    horizontalShearKN: 0,
    bendingMomentMxKNm: 0,
    bendingMomentMyKNm: 0,
    appliedTorqueKNm: 0,
    torqueOriginMode: 'shear-center',
    materialMode: 'uniform-override',
    uniformShearModulusGPa: 28.0,
    boundaryCondition: 'cantilever-root-fixed',
    torqueDistribution: 'uniform',
    ...overrides,
  };
}

test('Open C-channel matches exact analytical shear center, web max shear flow, and J = sum(b*t^3/3)', () => {
  // Web at x = 0 from y = -h/2 to +h/2; top & bottom flanges extending to x = +b
  const h = 0.2;
  const b = 0.1;
  const t = 0.004;
  const VyKN = 10; // 10,000 N upward

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'bot-tip', xM: b, yM: -h / 2 },
      { id: 'bot-web', xM: 0, yM: -h / 2 },
      { id: 'top-web', xM: 0, yM: h / 2 },
      { id: 'top-tip', xM: b, yM: h / 2 },
    ],
    walls: [
      { id: 'bot-flange', componentName: 'Bottom Flange', startNodeId: 'bot-tip', endNodeId: 'bot-web', thicknessM: t },
      { id: 'web', componentName: 'Web', startNodeId: 'bot-web', endNodeId: 'top-web', thicknessM: t },
      { id: 'top-flange', componentName: 'Top Flange', startNodeId: 'top-web', endNodeId: 'top-tip', thicknessM: t },
    ],
    cells: [],
    loadCase: makeLoad({ verticalShearKN: VyKN, appliedTorqueKNm: 0.2 }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.topologyClass, 'open');
  assert.equal(res.equilibrium.passed, true);

  // Analytical shear center distance left of web: e = 3 * b^2 / (h + 6*b)
  const eExpected = (3 * b * b) / (h + 6 * b);
  assert.ok(Math.abs(res.shearCenter.xScM - (-eExpected)) < 1e-6, `Expected x_sc = ${-eExpected}, got ${res.shearCenter.xScM}`);
  assert.ok(Math.abs(res.shearCenter.yScM) < 1e-9);

  // Analytical Ixx = t*h^3/12 + 2*(b*t*(h/2)^2)
  const ixxAnalytic = (t * Math.pow(h, 3)) / 12 + 2 * b * t * Math.pow(h / 2, 2);
  assert.ok(Math.abs(res.secondMoments.ixxM4 - ixxAnalytic) < 1e-10);

  // Max web flexural shear flow at neutral axis y=0: q_max = Vy/Ixx * (b*t*(h/2) + t*h^2/8)
  const qMaxExpected = ((VyKN * 1000) / ixxAnalytic) * (b * t * (h / 2) + (t * h * h) / 8);
  const webWall = res.walls.find((w) => w.wallId === 'web')!;
  const midPt = webWall.points[Math.floor(webWall.points.length / 2)];
  assert.ok(Math.abs(midPt.qFlexuralNm - qMaxExpected) < 1e-3, `Expected q_max=${qMaxExpected}, got ${midPt.qFlexuralNm}`);

  // Analytical Saint-Venant J = sum(L * t^3 / 3)
  const jExpected = ((h + 2 * b) * Math.pow(t, 3)) / 3;
  assert.ok(Math.abs(res.torsion.torsionalConstantJM4 - jExpected) < 1e-13);
});

test('Open symmetric I-section places shear center at centroid and satisfies exact equilibrium', () => {
  const h = 0.3;
  const bf = 0.16;
  const t = 0.005;
  const VyKN = 25;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'bl', xM: -bf / 2, yM: -h / 2 },
      { id: 'bc', xM: 0, yM: -h / 2 },
      { id: 'br', xM: bf / 2, yM: -h / 2 },
      { id: 'tc', xM: 0, yM: h / 2 },
      { id: 'tl', xM: -bf / 2, yM: h / 2 },
      { id: 'tr', xM: bf / 2, yM: h / 2 },
    ],
    walls: [
      { id: 'bfl', componentName: 'Bot Left Flange', startNodeId: 'bl', endNodeId: 'bc', thicknessM: t },
      { id: 'bfr', componentName: 'Bot Right Flange', startNodeId: 'br', endNodeId: 'bc', thicknessM: t },
      { id: 'web', componentName: 'Web', startNodeId: 'bc', endNodeId: 'tc', thicknessM: t },
      { id: 'tfl', componentName: 'Top Left Flange', startNodeId: 'tc', endNodeId: 'tl', thicknessM: t },
      { id: 'tfr', componentName: 'Top Right Flange', startNodeId: 'tc', endNodeId: 'tr', thicknessM: t },
    ],
    cells: [],
    loadCase: makeLoad({ verticalShearKN: VyKN }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.equilibrium.passed, true);
  assert.ok(Math.abs(res.shearCenter.xScM) < 1e-9);
  assert.ok(Math.abs(res.shearCenter.yScM) < 1e-9);

  const ixxAnalytic = (t * Math.pow(h, 3)) / 12 + 2 * bf * t * Math.pow(h / 2, 2);
  const qWebMidExpected = ((VyKN * 1000) / ixxAnalytic) * (bf * t * (h / 2) + (t * h * h) / 8);
  const webWall = res.walls.find((w) => w.wallId === 'web')!;
  const midPt = webWall.points[Math.floor(webWall.points.length / 2)];
  assert.ok(Math.abs(midPt.qFlexuralNm - qWebMidExpected) < 1e-3);

  const jExpected = ((h + 2 * bf) * Math.pow(t, 3)) / 3;
  assert.ok(Math.abs(res.torsion.torsionalConstantJM4 - jExpected) < 1e-13);
});

test('Asymmetric L-section (Ixy != 0) recovers corner shear center and coupled shear equilibrium', () => {
  const h = 0.15;
  const b = 0.1;
  const t = 0.004;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'top', xM: 0, yM: h },
      { id: 'corner', xM: 0, yM: 0 },
      { id: 'right', xM: b, yM: 0 },
    ],
    walls: [
      { id: 'vert-leg', componentName: 'Vertical Leg', startNodeId: 'corner', endNodeId: 'top', thicknessM: t },
      { id: 'horiz-leg', componentName: 'Horizontal Leg', startNodeId: 'corner', endNodeId: 'right', thicknessM: t },
    ],
    cells: [],
    loadCase: makeLoad({ verticalShearKN: 12, horizontalShearKN: 8, torqueOriginMode: 'centroid' }),
  });

  assert.equal(res.valid, true);
  assert.ok(Math.abs(res.secondMoments.ixyM4) > 1e-7, 'L-section must have non-zero Ixy');
  // Shear center of an L-section lies exactly at the flange-web intersection (0, 0)
  assert.ok(Math.abs(res.shearCenter.xScM) < 1e-8);
  assert.ok(Math.abs(res.shearCenter.yScM) < 1e-8);
  assert.equal(res.equilibrium.passed, true);
  assert.ok(res.equilibrium.errorFxN < 1e-6);
  assert.ok(res.equilibrium.errorFyN < 1e-6);
  assert.ok(res.equilibrium.errorMomentNm < 1e-6);
});
