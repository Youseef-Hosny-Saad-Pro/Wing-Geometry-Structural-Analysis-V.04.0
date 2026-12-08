import assert from 'node:assert/strict';
import test from 'node:test';
import { solveCustomThinWalledSection } from '../../analysis/phase3/CustomSectionBenchmarks';
import { EngineeringLoadCase } from '../../types/phase3';

function makeMultiCellLoad(overrides: Partial<EngineeringLoadCase>): EngineeringLoadCase {
  return {
    id: 'test-multi',
    name: 'Multi-Cell Test Load',
    description: 'Multi-cell benchmark',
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

test('Two-cell box beam matches exact analytical multi-cell twist compatibility, shared web flow, and effective J', () => {
  // Cell 1: width b1 = 0.3m, height h = 0.2m
  // Cell 2: width b2 = 0.5m, height h = 0.2m
  // Outer walls thickness t = 0.003m, shared center web thickness tw = 0.005m
  const b1 = 0.3;
  const b2 = 0.5;
  const h = 0.2;
  const t = 0.003;
  const tw = 0.005;
  const T_Nm = 100_000;
  const G_Pa = 28e9;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'fl', xM: 0, yM: -h / 2 },
      { id: 'ml', xM: b1, yM: -h / 2 },
      { id: 'rl', xM: b1 + b2, yM: -h / 2 },
      { id: 'fu', xM: 0, yM: h / 2 },
      { id: 'mu', xM: b1, yM: h / 2 },
      { id: 'ru', xM: b1 + b2, yM: h / 2 },
    ],
    walls: [
      { id: 'c1-bot', componentName: 'C1 Bot', startNodeId: 'fl', endNodeId: 'ml', thicknessM: t, cellIds: ['cell-1'] },
      { id: 'c1-top', componentName: 'C1 Top', startNodeId: 'mu', endNodeId: 'fu', thicknessM: t, cellIds: ['cell-1'] },
      { id: 'c1-left', componentName: 'Front Web', startNodeId: 'fu', endNodeId: 'fl', thicknessM: t, cellIds: ['cell-1'] },
      { id: 'shared-web', componentName: 'Shared Center Web', startNodeId: 'ml', endNodeId: 'mu', thicknessM: tw, cellIds: ['cell-1', 'cell-2'] },
      { id: 'c2-bot', componentName: 'C2 Bot', startNodeId: 'ml', endNodeId: 'rl', thicknessM: t, cellIds: ['cell-2'] },
      { id: 'c2-right', componentName: 'Rear Web', startNodeId: 'rl', endNodeId: 'ru', thicknessM: t, cellIds: ['cell-2'] },
      { id: 'c2-top', componentName: 'C2 Top', startNodeId: 'ru', endNodeId: 'mu', thicknessM: t, cellIds: ['cell-2'] },
    ],
    cells: [
      {
        id: 'cell-1',
        name: 'Cell 1',
        loopWalls: [
          { wallId: 'c1-bot', sign: 1 },
          { wallId: 'shared-web', sign: 1 },
          { wallId: 'c1-top', sign: 1 },
          { wallId: 'c1-left', sign: 1 },
        ],
      },
      {
        id: 'cell-2',
        name: 'Cell 2',
        loopWalls: [
          { wallId: 'c2-bot', sign: 1 },
          { wallId: 'c2-right', sign: 1 },
          { wallId: 'c2-top', sign: 1 },
          { wallId: 'shared-web', sign: -1 },
        ],
      },
    ],
    loadCase: makeMultiCellLoad({
      appliedTorqueKNm: T_Nm / 1000,
      verticalShearKN: 40,
      uniformShearModulusGPa: G_Pa / 1e9,
    }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.topologyClass, 'multi-cell');
  assert.equal(res.equilibrium.passed, true);

  // Closed-form 2-cell analytical calculation
  const A1 = b1 * h;
  const A2 = b2 * h;
  const d11 = (2 * b1 + h) / t + h / tw;
  const d22 = (2 * b2 + h) / t + h / tw;
  const d12 = -h / tw;
  const det = d11 * d22 - d12 * d12;
  // Solving [d11 d12; d12 d22][q1; q2] = G * theta' * [2A1; 2A2]
  const c1 = (d22 * 2 * A1 - d12 * 2 * A2) / det; // q1 / (G*theta')
  const c2 = (-d12 * 2 * A1 + d11 * 2 * A2) / det; // q2 / (G*theta')
  const jExpected = 2 * A1 * c1 + 2 * A2 * c2;
  const thetaPrimeExpected = T_Nm / (G_Pa * jExpected);
  const q1TExpected = c1 * G_Pa * thetaPrimeExpected;
  const q2TExpected = c2 * G_Pa * thetaPrimeExpected;

  assert.ok(Math.abs(res.torsion.torsionalConstantJM4 - jExpected) < 1e-11);
  assert.ok(Math.abs(res.torsion.twistRateRadPerM - thetaPrimeExpected) < 1e-9);
  assert.ok(Math.abs(res.torsion.cells[0].qTorsionCellNm - q1TExpected) < 1e-2);
  assert.ok(Math.abs(res.torsion.cells[1].qTorsionCellNm - q2TExpected) < 1e-2);
  // Both cells must twist at the exact same rate
  assert.ok(
    Math.abs(res.torsion.cells[0].cellTwistRateRadPerM - res.torsion.cells[1].cellTwistRateRadPerM) <
      1e-9
  );
  // Shared web torsional flow must equal q1 - q2
  const sharedWall = res.walls.find((w) => w.wallId === 'shared-web')!;
  assert.ok(Math.abs(sharedWall.qTorsionAvgNm - (q1TExpected - q2TExpected)) < 1e-2);
});

test('Mixed open + closed section isolates torsion inside closed cell while open branches stay zero-circulation', () => {
  const B = 0.5;
  const H = 0.2;
  const t = 0.004;
  const Lte = 0.35;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'bl', xM: 0, yM: -H / 2 },
      { id: 'br', xM: B, yM: -H / 2 },
      { id: 'tr', xM: B, yM: H / 2 },
      { id: 'tl', xM: 0, yM: H / 2 },
      { id: 'te-up', xM: B + Lte, yM: 0.01 },
      { id: 'te-lo', xM: B + Lte, yM: -0.01 },
    ],
    walls: [
      { id: 'bot', componentName: 'Lower Skin', startNodeId: 'bl', endNodeId: 'br', thicknessM: t, cellIds: ['c1'] },
      { id: 'rear', componentName: 'Rear Spar', startNodeId: 'br', endNodeId: 'tr', thicknessM: t, cellIds: ['c1'] },
      { id: 'top', componentName: 'Upper Skin', startNodeId: 'tr', endNodeId: 'tl', thicknessM: t, cellIds: ['c1'] },
      { id: 'front', componentName: 'Front Spar', startNodeId: 'tl', endNodeId: 'bl', thicknessM: t, cellIds: ['c1'] },
      { id: 'te-upper-open', componentName: 'TE Upper Open', startNodeId: 'tr', endNodeId: 'te-up', thicknessM: 0.002, cellIds: [] },
      { id: 'te-lower-open', componentName: 'TE Lower Open', startNodeId: 'br', endNodeId: 'te-lo', thicknessM: 0.002, cellIds: [] },
    ],
    cells: [
      {
        id: 'c1',
        name: 'Closed Wing Box',
        loopWalls: [
          { wallId: 'bot', sign: 1 },
          { wallId: 'rear', sign: 1 },
          { wallId: 'top', sign: 1 },
          { wallId: 'front', sign: 1 },
        ],
      },
    ],
    loadCase: makeMultiCellLoad({ verticalShearKN: 30, appliedTorqueKNm: 25 }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.topologyClass, 'mixed-open-closed');
  assert.equal(res.equilibrium.passed, true);

  const teUpper = res.walls.find((w) => w.wallId === 'te-upper-open')!;
  const teLower = res.walls.find((w) => w.wallId === 'te-lower-open')!;
  assert.equal(teUpper.qTorsionAvgNm, 0, 'Open trailing edge branch must carry 0 Bredt-Batho circulatory flow');
  assert.equal(teLower.qTorsionAvgNm, 0);
  // At free tip, open flexural shear flow must vanish to 0
  assert.ok(Math.abs(teUpper.points[teUpper.points.length - 1].qCombinedNm) < 1e-6);
  assert.ok(Math.abs(teLower.points[teLower.points.length - 1].qCombinedNm) < 1e-6);
});
