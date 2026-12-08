import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialBoeing737Phase1State } from '../engineering/defaultState';
import {
  computeMeanAerodynamicChord,
  evaluateSupercriticalAirfoil,
  getWingStationFrame,
  sampleAirfoilSection,
} from './airfoilGenerator';
import { generateCrossSectionGeometry } from './crossSectionGenerator';
import { validateWingGeometry } from './geometryValidation';
import {
  buildWingGeometryModel,
  computeDirtyGeometryGroups,
  computeRibSpanEtas,
  computeStringerChordPositions,
} from './wingGeometryEngine';

test('WingGeometry: Boeing 737-800 baseline airfoil, MAC, sweep & dihedral frames', () => {
  const init = getInitialBoeing737Phase1State();
  assert.equal(init.aircraft.id, 'b737-800');
  assert.equal(init.aircraft.designation, 'Boeing 737-800');

  const semiSpan = init.geometry.wingspanM / 2;
  const rootFrame = getWingStationFrame(0, semiSpan, init.geometry);
  const tipFrame = getWingStationFrame(semiSpan, semiSpan, init.geometry);

  assert.equal(rootFrame.chordM, init.geometry.rootChordM);
  assert.ok(Math.abs(tipFrame.chordM - init.geometry.tipChordM) < 1e-6);
  assert.ok(tipFrame.zLeadingEdge > rootFrame.zLeadingEdge, '25% sweep moves tip aft');
  assert.ok(tipFrame.yVertical > rootFrame.yVertical, 'positive dihedral raises tip');

  const afMid = evaluateSupercriticalAirfoil(0.35, 0.14);
  assert.ok(afMid.yUpper > afMid.yLower, 'airfoil has positive thickness');

  const afSample = sampleAirfoilSection(0.145, 5.72, 32);
  assert.equal(afSample.length, 33);
  assert.equal(afSample[0].xc, 0);
  assert.ok(Math.abs(afSample[afSample.length - 1].xc - 1) < 1e-9);

  const mac = computeMeanAerodynamicChord(init.geometry.rootChordM, init.geometry.tipChordM);
  assert.ok(mac > init.geometry.tipChordM && mac < init.geometry.rootChordM);
});

test('SparGeometry: builds 2-spar and 3-spar hierarchical web + upper/lower cap CAD nodes', () => {
  const init = getInitialBoeing737Phase1State();
  const model2 = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer
  );

  assert.ok(model2.components['front-spar']);
  assert.ok(model2.components['front-spar-web']);
  assert.ok(model2.components['front-spar-upper-cap']);
  assert.ok(model2.components['front-spar-lower-cap']);
  assert.ok(model2.components['rear-spar-web']);
  assert.equal(model2.components['mid-spar'], undefined);
  assert.equal(model2.components['front-spar-upper-cap'].parentId, 'front-spar');
  assert.equal(model2.components['front-spar-upper-cap'].explodeGroup, 'spar-caps');

  const model3 = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    { ...init.spar, sparCount: 3, profile: 'box-beam' },
    init.rib,
    init.skinStringer
  );
  assert.ok(model3.components['mid-spar']);
  assert.ok(model3.components['mid-spar-web']);
  assert.equal(model3.components['mid-spar'].geometricDefinition.profile, 'box-beam');
});

test('RibGeometry: supports count, spacing, and user-defined spanwise distributions', () => {
  const init = getInitialBoeing737Phase1State();
  const semiSpan = init.geometry.wingspanM / 2;

  const etasCount = computeRibSpanEtas(semiSpan, init.geometry.fuselageHalfWidthM, {
    ...init.rib,
    generationMode: 'count',
    ribCount: 18,
  });
  assert.equal(etasCount.length, 18);

  const etasSpacing = computeRibSpanEtas(semiSpan, init.geometry.fuselageHalfWidthM, {
    ...init.rib,
    generationMode: 'spacing',
    ribSpacingM: 1.0,
  });
  assert.ok(etasSpacing.length >= 14 && etasSpacing.length <= 20);

  const etasCustom = computeRibSpanEtas(semiSpan, init.geometry.fuselageHalfWidthM, {
    ...init.rib,
    generationMode: 'user-defined',
    userDefinedEtas: [0.12, 0.3, 0.55, 0.85],
  });
  assert.deepEqual(etasCustom, [0.12, 0.3, 0.55, 0.85]);

  const model = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    { ...init.rib, generationMode: 'count', ribCount: 15 },
    init.skinStringer
  );
  assert.equal(model.ribs.length, 15);
  assert.ok(model.components['rib-001']);
  assert.ok(model.components['rib-015']);
});

test('SkinAndStringerGeometry: separate upper/lower skins, stringer placement & cross-section geometry', () => {
  const init = getInitialBoeing737Phase1State();
  const model = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer
  );

  assert.ok(model.components['upper-skin']);
  assert.ok(model.components['lower-skin']);
  assert.ok(model.components['leading-edge']);
  assert.ok(model.components['trailing-edge']);
  assert.notEqual(model.components['upper-skin'].id, model.components['lower-skin'].id);

  const strXcs = computeStringerChordPositions(0.18, 0.64, 8, 0.96);
  assert.equal(strXcs.length, 8);
  assert.ok(strXcs.every((xc) => xc > 0.18 && xc < 0.64));

  const cs = generateCrossSectionGeometry(
    0.5,
    init.geometry,
    init.spar,
    init.skinStringer,
    model.ribs
  );
  assert.equal(cs.eta, 0.5);
  assert.ok(cs.localChordM > init.geometry.tipChordM && cs.localChordM < init.geometry.rootChordM);
  assert.ok(cs.wingBoxWidthM > 0.5);
  assert.ok(cs.frontSparHeightM > cs.rearSparHeightM);
  assert.equal(cs.upperStringerPositionsXc.length, 8);
});

test('Dependency-Aware Dirty Groups: editing stringers or ribs only marks affected groups dirty', () => {
  const init = getInitialBoeing737Phase1State();
  const base = {
    aircraftId: init.aircraft.id,
    geometry: init.geometry,
    spar: init.spar,
    rib: init.rib,
    skinStringer: init.skinStringer,
  };

  const dirtyStringer = computeDirtyGeometryGroups(base, {
    ...base,
    skinStringer: { ...base.skinStringer, stringerCount: 20 },
  });
  assert.deepEqual(Array.from(dirtyStringer), ['stringers']);

  const dirtySkins = computeDirtyGeometryGroups(base, {
    ...base,
    skinStringer: { ...base.skinStringer, upperSkinThicknessMm: 12 },
  });
  assert.deepEqual(Array.from(dirtySkins), ['skins']);
});

test('GeometryValidation: Boeing 737-800 defaults pass; invalid spar order, thickness & stringers flag errors', () => {
  const init = getInitialBoeing737Phase1State();
  const model = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer
  );

  const baselineIssues = validateWingGeometry(
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer,
    model.ribs
  );
  assert.equal(baselineIssues.filter((i) => i.severity === 'error').length, 0);

  const badSparIssues = validateWingGeometry(
    init.geometry,
    { ...init.spar, frontSparChordFrac: 0.72, rearSparChordFrac: 0.64 },
    init.rib,
    init.skinStringer,
    model.ribs
  );
  assert.ok(badSparIssues.some((i) => i.id === 'val-spar-bounds' && i.severity === 'error'));

  const badThickIssues = validateWingGeometry(
    init.geometry,
    init.spar,
    { ...init.rib, ribThicknessMm: 0.1 },
    init.skinStringer,
    model.ribs
  );
  assert.ok(badThickIssues.some((i) => i.id === 'val-thickness-invalid' && i.severity === 'error'));

  const badStringerIssues = validateWingGeometry(
    init.geometry,
    init.spar,
    init.rib,
    { ...init.skinStringer, stringerStartEta: 0.8, stringerEndEta: 0.6 },
    model.ribs
  );
  assert.ok(badStringerIssues.some((i) => i.id === 'val-stringers-oob' && i.severity === 'error'));
});
