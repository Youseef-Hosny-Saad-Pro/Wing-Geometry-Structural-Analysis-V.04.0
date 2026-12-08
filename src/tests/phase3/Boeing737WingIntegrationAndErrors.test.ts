import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeWingSectionAtEta } from '../../analysis/SectionAnalysisEngine';
import {
  createDefaultLoadCases,
  ILLUSTRATIVE_LOAD_DISCLAIMER,
} from '../../analysis/phase3/LoadCaseManager';
import {
  analyzePhase3FromSection,
  computePhase3Spanwise,
} from '../../analysis/phase3/Phase3Engine';
import { getAircraftById } from '../../data/aircraftDatabase';
import {
  buildDefaultGeometry,
  buildDefaultRibParams,
  buildDefaultSkinStringerParams,
  buildDefaultSparParams,
} from '../../engineering/defaultState';
import { buildWingGeometryModel } from '../../geometry/wingGeometryEngine';

function buildBoeing737Baseline() {
  const ac = getAircraftById('b737-800');
  const geometry = buildDefaultGeometry(ac);
  const spar = buildDefaultSparParams(ac);
  const rib = buildDefaultRibParams(ac);
  const skinStringer = buildDefaultSkinStringerParams(ac);
  const model = buildWingGeometryModel(ac, geometry, spar, rib, skinStringer, {});
  return { ac, geometry, spar, rib, skinStringer, model };
}

test('Boeing 737-800 extracted wing sections (eta = 0.25, 0.50, 0.75) integrate cleanly with Phase 1 & 2 and satisfy exact equilibrium', () => {
  const { ac, geometry, spar, rib, skinStringer, model } = buildBoeing737Baseline();
  const loadCases = createDefaultLoadCases();
  const combinedLc = loadCases[0];
  assert.ok(combinedLc.disclaimer?.includes('Illustrative') ?? false);
  assert.ok(ILLUSTRATIVE_LOAD_DISCLAIMER.includes('NOT proprietary'));

  const semiSpan = geometry.wingspanM / 2;
  const results = [0.25, 0.5, 0.75].map((eta) => {
    const p2 = analyzeWingSectionAtEta(
      eta,
      ac.id,
      geometry,
      spar,
      rib,
      skinStringer,
      model.ribs,
      model.components
    );
    assert.equal(p2.valid, true);
    return analyzePhase3FromSection(p2, combinedLc, semiSpan);
  });

  for (const r of results) {
    assert.equal(r.valid, true);
    assert.equal(r.status, 'updated');
    assert.equal(r.topologyClass, 'mixed-open-closed'); // D-nose + main box closed, TE panels open
    assert.equal(r.torsion.cells.length, 2);
    assert.equal(r.equilibrium.passed, true, `Equilibrium failed at eta=${r.eta}`);
    assert.ok(r.torsion.torsionalConstantJM4 > 1e-4);
    assert.ok(r.shearCenter.chordwisePct > 10 && r.shearCenter.chordwisePct < 75);
  }

  // Root-inboard section (eta=0.25) must have higher torsional rigidity J than outboard (eta=0.75)
  assert.ok(results[0].torsion.torsionalConstantJM4 > results[2].torsion.torsionalConstantJM4);
});

test('Modifying Phase 1 geometry (spar thickness & 3-spar configuration) automatically invalidates and updates Phase 3 outputs', () => {
  const { ac, geometry, spar, rib, skinStringer, model } = buildBoeing737Baseline();
  const loadCase = createDefaultLoadCases()[0];
  const semiSpan = geometry.wingspanM / 2;

  const p2Base = analyzeWingSectionAtEta(
    0.35,
    ac.id,
    geometry,
    spar,
    rib,
    skinStringer,
    model.ribs,
    model.components
  );
  const p3Base = analyzePhase3FromSection(p2Base, loadCase, semiSpan);

  // Edit 1: Increase spar web thickness
  const thickerSpar = { ...spar, webThicknessMm: spar.webThicknessMm * 2.2 };
  const p2Thick = analyzeWingSectionAtEta(
    0.35,
    ac.id,
    geometry,
    thickerSpar,
    rib,
    skinStringer,
    model.ribs,
    model.components
  );
  const p3Thick = analyzePhase3FromSection(p2Thick, loadCase, semiSpan);
  assert.notEqual(p3Thick.configHash, p3Base.configHash);
  assert.ok(p3Thick.torsion.torsionalConstantJM4 > p3Base.torsion.torsionalConstantJM4);
  assert.notEqual(p3Thick.shearCenter.xScM, p3Base.shearCenter.xScM);

  // Edit 2: Switch to 3-spar configuration (adds intermediate spar -> 3 enclosed cells)
  const threeSpar = {
    ...spar,
    sparCount: 3 as const,
    intermediateSparChordFrac: 0.38,
    intermediateSparSpanEndEta: 0.85,
  };
  const model3 = buildWingGeometryModel(ac, geometry, threeSpar, rib, skinStringer, {});
  const p2Three = analyzeWingSectionAtEta(
    0.35,
    ac.id,
    geometry,
    threeSpar,
    rib,
    skinStringer,
    model3.ribs,
    model3.components
  );
  const p3Three = analyzePhase3FromSection(p2Three, loadCase, semiSpan);
  assert.equal(p3Three.valid, true);
  assert.equal(p3Three.torsion.cells.length, 3);
  assert.equal(p3Three.equilibrium.passed, true);
  assert.ok(p3Three.torsion.torsionalConstantJM4 > p3Base.torsion.torsionalConstantJM4);
});

test('Spanwise twist integration produces coherent cantilever theta(eta) and reverses sign under -T', () => {
  const { ac, geometry, spar, rib, skinStringer, model } = buildBoeing737Baseline();
  const loadCases = createDefaultLoadCases();
  const posT = loadCases.find((c) => c.id === 'lc-pure-torsion-pos')!;
  const negT = loadCases.find((c) => c.id === 'lc-pure-torsion-neg')!;

  const spanPos = computePhase3Spanwise({
    aircraftId: ac.id,
    geometry,
    spar,
    rib,
    skinStringer,
    ribs: model.ribs,
    componentsMeta: model.components,
    loadCase: posT,
    stationCount: 17,
  });
  const spanNeg = computePhase3Spanwise({
    aircraftId: ac.id,
    geometry,
    spar,
    rib,
    skinStringer,
    ribs: model.ribs,
    componentsMeta: model.components,
    loadCase: negT,
    stationCount: 17,
  });

  assert.ok(spanPos.tipTwistDeg > 0.1);
  assert.ok(Math.abs(spanPos.tipTwistDeg + spanNeg.tipTwistDeg) < 1e-6);
  // Monotonically increasing magnitude from root to tip under uniform +T
  for (let i = 1; i < spanPos.stations.length; i++) {
    assert.ok(spanPos.stations[i].accumulatedTwistDeg > spanPos.stations[i - 1].accumulatedTwistDeg);
  }
});

test('Error handling explicitly fails on zero/negative thickness, invalid G, NaN loads, or disconnected walls', () => {
  const { ac, geometry, spar, rib, skinStringer, model } = buildBoeing737Baseline();
  const baseLc = createDefaultLoadCases()[0];
  const semiSpan = geometry.wingspanM / 2;

  // 1. Non-finite load
  const p2Valid = analyzeWingSectionAtEta(
    0.5,
    ac.id,
    geometry,
    spar,
    rib,
    skinStringer,
    model.ribs,
    model.components
  );
  const badLoadRes = analyzePhase3FromSection(
    p2Valid,
    { ...baseLc, appliedTorqueKNm: Number.NaN },
    semiSpan
  );
  assert.equal(badLoadRes.valid, false);
  assert.equal(badLoadRes.status, 'calculation-failed');

  // 2. Non-positive shear modulus override G <= 0
  const badGRes = analyzePhase3FromSection(
    p2Valid,
    { ...baseLc, materialMode: 'uniform-override', uniformShearModulusGPa: 0 },
    semiSpan
  );
  assert.equal(badGRes.valid, false);
  assert.equal(badGRes.status, 'calculation-failed');

  // 3. Invalid negative skin thickness from Phase 1
  const badSkin = { ...skinStringer, upperSkinThicknessMm: 0 };
  const p2BadThick = analyzeWingSectionAtEta(
    0.5,
    ac.id,
    geometry,
    spar,
    rib,
    badSkin,
    model.ribs,
    model.components
  );
  const p3BadThick = analyzePhase3FromSection(p2BadThick, baseLc, semiSpan);
  assert.equal(p3BadThick.valid, false);

  // 4. Disconnected structural walls (hide upper-skin, lower-skin, leading-edge, trailing-edge -> floating spars)
  const brokenMeta = { ...model.components };
  for (const id of ['upper-skin', 'lower-skin', 'leading-edge', 'trailing-edge']) {
    brokenMeta[id] = { ...brokenMeta[id], visible: false };
  }
  const p2Disconnected = analyzeWingSectionAtEta(
    0.5,
    ac.id,
    geometry,
    spar,
    rib,
    skinStringer,
    model.ribs,
    brokenMeta
  );
  const p3Disconnected = analyzePhase3FromSection(p2Disconnected, baseLc, semiSpan);
  assert.equal(p3Disconnected.valid, false);
  assert.equal(p3Disconnected.status, 'invalid-structural-topology');
});
