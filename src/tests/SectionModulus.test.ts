import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCustomPolygonAssembly,
  analyzeWingSectionAtEta,
} from '../analysis/SectionAnalysisEngine';
import { computeBoundsForPolygons, makeRectPolygon } from '../analysis/SectionGeometry';
import { getInitialBoeing737Phase1State } from '../engineering/defaultState';
import { buildWingGeometryModel } from '../geometry/wingGeometryEngine';
import { ExtractedSectionComponent } from '../types/analysis';

function makeRectComp(
  id: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): ExtractedSectionComponent {
  const outer = makeRectPolygon(x0, x1, y0, y1);
  return {
    id,
    parentId: null,
    name: id,
    componentType: 'spar-cap',
    materialRef: 'al-7075-t6',
    colorHex: '#fbbf24',
    visible: true,
    polygons: [{ outer }],
    midlines: [],
    wallThicknessM: 0.01,
    bounds: computeBoundsForPolygons([{ outer }]),
  };
}

test('SectionModulus rejects invalid/degenerate/overlapping geometries and never produces silent bogus results', () => {
  // 1. Zero-area polygon (collinear line)
  const zeroArea: ExtractedSectionComponent = {
    id: 'degenerate',
    parentId: null,
    name: 'Degenerate',
    componentType: 'spar-web',
    materialRef: 'al-7075-t6',
    colorHex: '#fff',
    visible: true,
    polygons: [
      {
        outer: [
          { x: 0, y: 0 },
          { x: 0.1, y: 0 },
          { x: 0.2, y: 0 },
        ],
      },
    ],
    midlines: [],
    wallThicknessM: 0.01,
    bounds: { minX: 0, maxX: 0.2, minY: 0, maxY: 0 },
  };
  const rZero = analyzeCustomPolygonAssembly([zeroArea]);
  assert.equal(rZero.valid, false);
  assert.ok(rZero.issues.some((i) => i.code === 'ZERO_AREA'));

  // 2. Overlapping components (double counting prevented)
  const r1 = makeRectComp('r1', 0, 0.2, 0, 0.1);
  const r2 = makeRectComp('r2', 0.1, 0.3, 0.05, 0.15);
  const rOverlap = analyzeCustomPolygonAssembly([r1, r2]);
  assert.equal(rOverlap.valid, false);
  assert.ok(rOverlap.issues.some((i) => i.code === 'OVERLAPPING_COMPONENTS'));

  // 3. Invalid wing spar order (Front Spar >= Rear Spar)
  const init = getInitialBoeing737Phase1State();
  const badSpar = { ...init.spar, frontSparChordFrac: 0.72, rearSparChordFrac: 0.64 };
  const badModel = buildWingGeometryModel(
    init.aircraft,
    init.geometry,
    badSpar,
    init.rib,
    init.skinStringer
  );
  const rBadSpar = analyzeWingSectionAtEta(
    0.5,
    init.aircraft.id,
    init.geometry,
    badSpar,
    init.rib,
    init.skinStringer,
    badModel.ribs,
    badModel.components
  );
  assert.equal(rBadSpar.valid, false);
  assert.equal(rBadSpar.status, 'calculation-failed');

  // 4. Negative wall thickness rejected
  const badThick = { ...init.skinStringer, upperSkinThicknessMm: -2 };
  const rBadThick = analyzeWingSectionAtEta(
    0.5,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    badThick,
    badModel.ribs,
    badModel.components
  );
  assert.equal(rBadThick.valid, false);
  assert.ok(rBadThick.validationIssues.some((i) => i.code === 'THIN_OR_NEGATIVE_WALL'));

  // 5. Disconnected / missing primary wing box walls triggers explicit warning
  const disconnectedOverrides = {
    ...badModel.components,
    'upper-skin': { ...badModel.components['upper-skin'], visible: false },
  };
  const rOpen = analyzeWingSectionAtEta(
    0.5,
    init.aircraft.id,
    init.geometry,
    init.spar,
    init.rib,
    init.skinStringer,
    badModel.ribs,
    disconnectedOverrides
  );
  assert.ok(
    rOpen.validationIssues.some((i) => i.code === 'DISCONNECTED_REGION'),
    'Hiding upper skin should warn of open/disconnected wing-box region'
  );
});
