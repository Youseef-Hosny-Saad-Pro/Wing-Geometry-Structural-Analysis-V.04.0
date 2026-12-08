import assert from 'node:assert/strict';
import test from 'node:test';
import { solveCustomThinWalledSection } from '../../analysis/phase3/CustomSectionBenchmarks';
import { EngineeringLoadCase } from '../../types/phase3';

function makeBoxLoad(overrides: Partial<EngineeringLoadCase>): EngineeringLoadCase {
  return {
    id: 'test-box',
    name: 'Closed Box Load',
    description: 'Closed section benchmark',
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

test('Single-cell rectangular box matches exact Bredt-Batho q = T/(2*Am), J = 4*Am^2/sum(ds/t), and twist rate', () => {
  const B = 0.6;
  const H = 0.2;
  const t = 0.004;
  const T_kNm = 48; // 48,000 N·m
  const G_GPa = 28.0;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'bl', xM: 0, yM: -H / 2 },
      { id: 'br', xM: B, yM: -H / 2 },
      { id: 'tr', xM: B, yM: H / 2 },
      { id: 'tl', xM: 0, yM: H / 2 },
    ],
    walls: [
      { id: 'bot', componentName: 'Lower Skin', startNodeId: 'bl', endNodeId: 'br', thicknessM: t, cellIds: ['c1'] },
      { id: 'rear', componentName: 'Rear Spar', startNodeId: 'br', endNodeId: 'tr', thicknessM: t, cellIds: ['c1'] },
      { id: 'top', componentName: 'Upper Skin', startNodeId: 'tr', endNodeId: 'tl', thicknessM: t, cellIds: ['c1'] },
      { id: 'front', componentName: 'Front Spar', startNodeId: 'tl', endNodeId: 'bl', thicknessM: t, cellIds: ['c1'] },
    ],
    cells: [
      {
        id: 'c1',
        name: 'Single Box Cell',
        loopWalls: [
          { wallId: 'bot', sign: 1 },
          { wallId: 'rear', sign: 1 },
          { wallId: 'top', sign: 1 },
          { wallId: 'front', sign: 1 },
        ],
      },
    ],
    loadCase: makeBoxLoad({ appliedTorqueKNm: T_kNm, uniformShearModulusGPa: G_GPa }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.topologyClass, 'single-cell');
  assert.equal(res.equilibrium.passed, true);

  const Am = B * H;
  const perim = 2 * (B + H);
  const jExpected = (4 * Am * Am) / (perim / t);
  const qExpected = (T_kNm * 1000) / (2 * Am);
  const tauExpectedMPa = (qExpected / t) * 1e-6;
  const twistRateExpected = (T_kNm * 1000) / (G_GPa * 1e9 * jExpected);

  assert.ok(Math.abs(res.torsion.torsionalConstantJM4 - jExpected) < 1e-11);
  assert.ok(Math.abs(res.torsion.cells[0].qTorsionCellNm - qExpected) < 1e-3);
  assert.ok(Math.abs(res.stressSummary.maxAbsStressMPa - tauExpectedMPa) < 1e-4);
  assert.ok(Math.abs(res.torsion.twistRateRadPerM - twistRateExpected) < 1e-9);
  assert.ok(Math.abs(res.shearCenter.xScM - B / 2) < 1e-8);
  assert.ok(Math.abs(res.shearCenter.yScM) < 1e-8);
});

test('Asymmetric single-cell box (thick front spar vs thin rear spar) shifts shear center toward stiffer spar', () => {
  const B = 0.6;
  const H = 0.2;
  const tSkin = 0.004;
  const tFront = 0.012;
  const tRear = 0.003;

  const res = solveCustomThinWalledSection({
    nodes: [
      { id: 'bl', xM: 0, yM: -H / 2 },
      { id: 'br', xM: B, yM: -H / 2 },
      { id: 'tr', xM: B, yM: H / 2 },
      { id: 'tl', xM: 0, yM: H / 2 },
    ],
    walls: [
      { id: 'bot', componentName: 'Lower Skin', startNodeId: 'bl', endNodeId: 'br', thicknessM: tSkin, cellIds: ['c1'] },
      { id: 'rear', componentName: 'Rear Spar', startNodeId: 'br', endNodeId: 'tr', thicknessM: tRear, cellIds: ['c1'] },
      { id: 'top', componentName: 'Upper Skin', startNodeId: 'tr', endNodeId: 'tl', thicknessM: tSkin, cellIds: ['c1'] },
      { id: 'front', componentName: 'Front Spar', startNodeId: 'tl', endNodeId: 'bl', thicknessM: tFront, cellIds: ['c1'] },
    ],
    cells: [
      {
        id: 'c1',
        name: 'Asymmetric Box',
        loopWalls: [
          { wallId: 'bot', sign: 1 },
          { wallId: 'rear', sign: 1 },
          { wallId: 'top', sign: 1 },
          { wallId: 'front', sign: 1 },
        ],
      },
    ],
    loadCase: makeBoxLoad({ verticalShearKN: 80, torqueOriginMode: 'shear-center' }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.equilibrium.passed, true);
  // Stiffer front spar at x=0 pulls shear center forward (x_sc < centroid X < B/2)
  assert.ok(res.shearCenter.xScM < B / 2, `Expected SC forward of B/2, got ${res.shearCenter.xScM}`);
  // Applying Vy through SC produces zero twist rate
  assert.ok(Math.abs(res.torsion.twistRateRadPerM) < 1e-12);

  // Now apply the same Vy at the Centroid instead -> non-zero twist due to SC-CG offset!
  const resAtCg = solveCustomThinWalledSection({
    nodes: [
      { id: 'bl', xM: 0, yM: -H / 2 },
      { id: 'br', xM: B, yM: -H / 2 },
      { id: 'tr', xM: B, yM: H / 2 },
      { id: 'tl', xM: 0, yM: H / 2 },
    ],
    walls: [
      { id: 'bot', componentName: 'Lower Skin', startNodeId: 'bl', endNodeId: 'br', thicknessM: tSkin, cellIds: ['c1'] },
      { id: 'rear', componentName: 'Rear Spar', startNodeId: 'br', endNodeId: 'tr', thicknessM: tRear, cellIds: ['c1'] },
      { id: 'top', componentName: 'Upper Skin', startNodeId: 'tr', endNodeId: 'tl', thicknessM: tSkin, cellIds: ['c1'] },
      { id: 'front', componentName: 'Front Spar', startNodeId: 'tl', endNodeId: 'bl', thicknessM: tFront, cellIds: ['c1'] },
    ],
    cells: [
      {
        id: 'c1',
        name: 'Asymmetric Box',
        loopWalls: [
          { wallId: 'bot', sign: 1 },
          { wallId: 'rear', sign: 1 },
          { wallId: 'top', sign: 1 },
          { wallId: 'front', sign: 1 },
        ],
      },
    ],
    loadCase: makeBoxLoad({ verticalShearKN: 80, torqueOriginMode: 'centroid' }),
  });

  assert.ok(Math.abs(resAtCg.torsion.twistRateRadPerM) > 1e-5, 'Shear at CG should induce measurable twist when SC != CG');
  assert.equal(resAtCg.equilibrium.passed, true);
});

test('Thin-walled circular tube (96-segment discretization) matches exact J = 2*pi*R^3*t and Bredt-Batho stress', () => {
  const R = 0.25;
  const t = 0.003;
  const N = 96;
  const T_kNm = 35;

  const nodes = Array.from({ length: N }, (_, i) => {
    const theta = (2 * Math.PI * i) / N;
    return { id: `n-${i}`, xM: R * Math.cos(theta), yM: R * Math.sin(theta) };
  });
  const walls = Array.from({ length: N }, (_, i) => ({
    id: `w-${i}`,
    componentName: 'Tube Wall',
    startNodeId: `n-${i}`,
    endNodeId: `n-${(i + 1) % N}`,
    thicknessM: t,
    cellIds: ['c-tube'],
  }));
  const cells = [
    {
      id: 'c-tube',
      name: 'Circular Tube',
      loopWalls: walls.map((w) => ({ wallId: w.id, sign: 1 as const })),
    },
  ];

  const res = solveCustomThinWalledSection({
    nodes,
    walls,
    cells,
    loadCase: makeBoxLoad({ appliedTorqueKNm: T_kNm }),
  });

  assert.equal(res.valid, true);
  assert.equal(res.equilibrium.passed, true);

  const jAnalytic = 2 * Math.PI * Math.pow(R, 3) * t;
  const qAnalytic = (T_kNm * 1000) / (2 * Math.PI * R * R);
  const relErrJ = Math.abs(res.torsion.torsionalConstantJM4 - jAnalytic) / jAnalytic;
  const relErrQ = Math.abs(res.stressSummary.maxAbsShearFlowNm - qAnalytic) / qAnalytic;

  assert.ok(relErrJ < 0.004, `96-gon tube J error ${(relErrJ * 100).toFixed(3)}% should be < 0.4%`);
  assert.ok(relErrQ < 0.003, `96-gon tube q error ${(relErrQ * 100).toFixed(3)}% should be < 0.3%`);
  assert.ok(Math.abs(res.shearCenter.xScM) < 1e-8);
  assert.ok(Math.abs(res.shearCenter.yScM) < 1e-8);
});
