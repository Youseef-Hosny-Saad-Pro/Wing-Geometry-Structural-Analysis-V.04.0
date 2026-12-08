import { MATERIALS_DATABASE } from '../data/materialsDatabase';
import {
  evaluateSupercriticalAirfoil,
  getWingStationFrame,
  sampleAirfoilSection,
} from '../geometry/airfoilGenerator';
import { computeStringerChordPositions } from '../geometry/wingGeometryEngine';
import {
  CoordinateSystemSpec,
  ExtractedSectionComponent,
  ExtractedSectionModel,
  Point2D,
  PolygonRegion,
  SectionPlaneMode,
  ThinWalledSegment,
} from '../types/analysis';
import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryParams,
} from '../types/engineering';
import { validateExtractedSection } from './AnalysisValidation';
import { computeBoundsForPolygons, makeRectPolygon } from './SectionGeometry';
import { buildShearCenterTopologyFramework } from './ShearCenterTopology';

export interface ExtractSectionOptions {
  planeMode?: SectionPlaneMode;
  includeAerodynamicSkins?: boolean;
  customColors?: Record<string, string>;
}

/**
 * Helper to transform airfoil-local (xc, yAf) into twisted cutting-plane section (x, y) in meters.
 * Origin at local LE zero-twist datum; +X aft along chord, +Y upward.
 * Accounts for wing taper, twist rotation around quarter-chord, and sweep plane cosine projection.
 */
function transformToSectionPoint(
  xc: number,
  yAfFrac: number,
  chordM: number,
  twistRad: number,
  cosSweepFactor: number
): Point2D {
  const zLocal = (xc - 0.25) * chordM;
  const yLocal = yAfFrac * chordM;
  const cosT = Math.cos(twistRad);
  const sinT = Math.sin(twistRad);
  const zRot = zLocal * cosT - yLocal * sinT;
  const yRot = zLocal * sinT + yLocal * cosT;
  return {
    x: (0.25 * chordM + zRot) * cosSweepFactor,
    y: yRot,
  };
}

/**
 * Builds a smooth non-overlapping closed skin strip polygon between [xcStart, xcEnd]
 * by offsetting the outer mold line (OML) inward along the local unit normal by thicknessM.
 */
function buildCurvedSkinPolygon(
  xcStart: number,
  xcEnd: number,
  isUpper: boolean,
  thicknessM: number,
  tc: number,
  chordM: number,
  twistRad: number,
  cosSweepFactor: number,
  samples = 22
): {
  polygon: PolygonRegion;
  midline: ThinWalledSegment[];
  midlinePts: Point2D[];
} {
  const outerPts: Point2D[] = [];
  const innerPts: Point2D[] = [];
  const midlinePts: Point2D[] = [];

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const xc = xcStart + (xcEnd - xcStart) * t;
    const af = evaluateSupercriticalAirfoil(xc, tc);
    const yFrac = isUpper ? af.yUpper : af.yLower;
    const pOml = transformToSectionPoint(xc, yFrac, chordM, twistRad, cosSweepFactor);

    // Finite-difference surface tangent to get exact inward normal
    const eps = 1e-4;
    const xcA = Math.max(0.001, xc - eps);
    const xcB = Math.min(0.999, xc + eps);
    const afA = evaluateSupercriticalAirfoil(xcA, tc);
    const afB = evaluateSupercriticalAirfoil(xcB, tc);
    const pA = transformToSectionPoint(
      xcA,
      isUpper ? afA.yUpper : afA.yLower,
      chordM,
      twistRad,
      cosSweepFactor
    );
    const pB = transformToSectionPoint(
      xcB,
      isUpper ? afB.yUpper : afB.yLower,
      chordM,
      twistRad,
      cosSweepFactor
    );
    const tx = pB.x - pA.x;
    const ty = pB.y - pA.y;
    const tLen = Math.max(1e-9, Math.hypot(tx, ty));
    // Upper inward normal points downward (-y); Lower inward normal points upward (+y)
    let nx = ty / tLen;
    let ny = -tx / tLen;
    if (isUpper && ny > 0) {
      nx = -nx;
      ny = -ny;
    } else if (!isUpper && ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const pIml: Point2D = {
      x: pOml.x + nx * thicknessM,
      y: pOml.y + ny * thicknessM,
    };
    const pMid: Point2D = {
      x: pOml.x + nx * (thicknessM * 0.5),
      y: pOml.y + ny * (thicknessM * 0.5),
    };

    outerPts.push(pOml);
    innerPts.push(pIml);
    midlinePts.push(pMid);
  }

  const closedLoop = [...outerPts, ...[...innerPts].reverse()];
  const midline: ThinWalledSegment[] = [];
  for (let i = 0; i < midlinePts.length - 1; i++) {
    const a = midlinePts[i];
    const b = midlinePts[i + 1];
    midline.push({
      id: `seg-${i}`,
      start: a,
      end: b,
      thicknessM,
      lengthM: Math.hypot(b.x - a.x, b.y - a.y),
    });
  }

  return {
    polygon: { outer: closedLoop },
    midline,
    midlinePts,
  };
}

/**
 * Builds the continuous D-nose Leading Edge skin polygon from xcFront (lower) around LE (0) to xcFront (upper).
 */
function buildLeadingEdgePolygon(
  xcFront: number,
  thicknessM: number,
  tc: number,
  chordM: number,
  twistRad: number,
  cosSweepFactor: number,
  halfSamples = 18
): {
  polygon: PolygonRegion;
  midline: ThinWalledSegment[];
  midlinePts: Point2D[];
} {
  // Sweep parameter theta from -pi/2 (lower front spar) through 0 (LE) to +pi/2 (upper front spar)
  const outerPts: Point2D[] = [];
  const innerPts: Point2D[] = [];
  const midlinePts: Point2D[] = [];

  const total = halfSamples * 2;
  for (let i = 0; i <= total; i++) {
    const s = i / total; // 0 -> 1
    // Cosine cluster near nose (s = 0.5)
    const u = s * 2 - 1; // -1 (upper) to +1 (lower) -> flip so upper to lower cleanly
    const xc = xcFront * (u * u);
    const isUpper = u <= 0;
    const af = evaluateSupercriticalAirfoil(xc, tc);
    const yFrac = isUpper ? af.yUpper : af.yLower;
    const pOml = transformToSectionPoint(xc, yFrac, chordM, twistRad, cosSweepFactor);

    // Local inward vector toward nose center (0.4 * xcFront * c, 0) blended with normal
    const pCenter = transformToSectionPoint(
      Math.max(0.02, xcFront * 0.55),
      0,
      chordM,
      twistRad,
      cosSweepFactor
    );
    const dx = pCenter.x - pOml.x;
    const dy = pCenter.y - pOml.y;
    const len = Math.max(1e-9, Math.hypot(dx, dy));
    // Use vertical/radial inward unit vector clamped by half local thickness at nose
    const nx = dx / len;
    const ny = dy / len;
    const effT = Math.min(thicknessM, len * 0.45);

    outerPts.push(pOml);
    innerPts.push({ x: pOml.x + nx * effT, y: pOml.y + ny * effT });
    midlinePts.push({ x: pOml.x + nx * effT * 0.5, y: pOml.y + ny * effT * 0.5 });
  }

  const closedLoop = [...outerPts, ...[...innerPts].reverse()];
  const midline: ThinWalledSegment[] = [];
  for (let i = 0; i < midlinePts.length - 1; i++) {
    const a = midlinePts[i];
    const b = midlinePts[i + 1];
    midline.push({
      id: `le-seg-${i}`,
      start: a,
      end: b,
      thicknessM,
      lengthM: Math.hypot(b.x - a.x, b.y - a.y),
    });
  }

  return {
    polygon: { outer: closedLoop },
    midline,
    midlinePts,
  };
}

/**
 * Builds non-overlapping longitudinal stringer polygon strictly seated on the skin inner mold line (IML).
 * Supports z-section, hat-section, blade, and l-section geometries.
 */
function buildStringerPolygon(
  xCenter: number,
  yIml: number,
  isUpper: boolean,
  profile: SkinStringerParams['stringerProfile'],
  heightM: number,
  thickM: number
): { polygons: PolygonRegion[]; midlines: ThinWalledSegment[] } {
  const dir = isUpper ? -1 : 1; // inward into the wing box
  const t = Math.min(thickM, heightM * 0.35);
  const h = Math.max(t * 2.2, heightM);
  const flangeW = Math.max(t * 2.5, h * 0.55);

  const yBase = yIml;
  const yTip = yIml + dir * h;
  const y0 = (a: number, b: number) => Math.min(a, b);
  const y1 = (a: number, b: number) => Math.max(a, b);

  if (profile === 'blade') {
    const outer = makeRectPolygon(xCenter - t / 2, xCenter + t / 2, y0(yBase, yTip), y1(yBase, yTip));
    return {
      polygons: [{ outer }],
      midlines: [
        {
          id: 'blade-web',
          start: { x: xCenter, y: yBase },
          end: { x: xCenter, y: yTip },
          thicknessM: t,
          lengthM: h,
        },
      ],
    };
  }

  if (profile === 'l-section') {
    // Disjoint base foot + vertical web (zero double-counting!)
    const foot = makeRectPolygon(
      xCenter - t / 2,
      xCenter + flangeW,
      y0(yBase, yBase + dir * t),
      y1(yBase, yBase + dir * t)
    );
    const web = makeRectPolygon(
      xCenter - t / 2,
      xCenter + t / 2,
      y0(yBase + dir * t, yTip),
      y1(yBase + dir * t, yTip)
    );
    return {
      polygons: [{ outer: foot }, { outer: web }],
      midlines: [
        {
          id: 'l-foot',
          start: { x: xCenter, y: yBase + dir * (t * 0.5) },
          end: { x: xCenter + flangeW, y: yBase + dir * (t * 0.5) },
          thicknessM: t,
          lengthM: flangeW,
        },
        {
          id: 'l-web',
          start: { x: xCenter, y: yBase + dir * (t * 0.5) },
          end: { x: xCenter, y: yTip },
          thicknessM: t,
          lengthM: Math.max(1e-5, h - t * 0.5),
        },
      ],
    };
  }

  if (profile === 'hat-section') {
    const crownHalf = flangeW * 0.48;
    const legSpread = flangeW * 0.72;
    const crown = makeRectPolygon(
      xCenter - crownHalf,
      xCenter + crownHalf,
      y0(yTip - dir * t, yTip),
      y1(yTip - dir * t, yTip)
    );
    const leftLeg = makeRectPolygon(
      xCenter - legSpread,
      xCenter - crownHalf,
      y0(yBase, yBase + dir * t),
      y1(yBase, yBase + dir * t)
    );
    const rightLeg = makeRectPolygon(
      xCenter + crownHalf,
      xCenter + legSpread,
      y0(yBase, yBase + dir * t),
      y1(yBase, yBase + dir * t)
    );
    const leftWeb = makeRectPolygon(
      xCenter - crownHalf,
      xCenter - crownHalf + t,
      y0(yBase, yTip - dir * t),
      y1(yBase, yTip - dir * t)
    );
    const rightWeb = makeRectPolygon(
      xCenter + crownHalf - t,
      xCenter + crownHalf,
      y0(yBase, yTip - dir * t),
      y1(yBase, yTip - dir * t)
    );
    return {
      polygons: [
        { outer: leftLeg },
        { outer: rightLeg },
        { outer: leftWeb },
        { outer: rightWeb },
        { outer: crown },
      ],
      midlines: [
        {
          id: 'hat-crown',
          start: { x: xCenter - crownHalf, y: yTip - dir * (t * 0.5) },
          end: { x: xCenter + crownHalf, y: yTip - dir * (t * 0.5) },
          thicknessM: t,
          lengthM: crownHalf * 2,
        },
      ],
    };
  }

  // Default: z-section (top/bottom flanges extending opposite directions + central web)
  const attachFlange = makeRectPolygon(
    xCenter - t / 2,
    xCenter + flangeW,
    y0(yBase, yBase + dir * t),
    y1(yBase, yBase + dir * t)
  );
  const web = makeRectPolygon(
    xCenter - t / 2,
    xCenter + t / 2,
    y0(yBase + dir * t, yTip - dir * t),
    y1(yBase + dir * t, yTip - dir * t)
  );
  const freeFlange = makeRectPolygon(
    xCenter - flangeW,
    xCenter + t / 2,
    y0(yTip - dir * t, yTip),
    y1(yTip - dir * t, yTip)
  );

  return {
    polygons: [{ outer: attachFlange }, { outer: web }, { outer: freeFlange }],
    midlines: [
      {
        id: 'z-web',
        start: { x: xCenter, y: yBase + dir * (t * 0.5) },
        end: { x: xCenter, y: yTip - dir * (t * 0.5) },
        thicknessM: t,
        lengthM: Math.max(1e-5, h - t),
      },
    ],
  };
}

/**
 * Extracts actual non-overlapping 2D cross-section geometry directly from Phase 1 wing geometry
 * at arbitrary spanwise location eta in [0, 1].
 */
export function extractWingCrossSection(
  eta: number,
  geometry: WingGeometryParams,
  spar: SparDesignParams,
  rib: RibDesignParams,
  skinStringer: SkinStringerParams,
  ribs: RibStationDescriptor[],
  componentsMeta: Record<string, StructuralComponentMetadata>,
  options: ExtractSectionOptions = {}
): ExtractedSectionModel {
  const safeEta = Math.max(0, Math.min(1, eta));
  const semiSpanM = Math.max(0.5, geometry.wingspanM / 2);
  const yM = safeEta * semiSpanM;
  const frame = getWingStationFrame(yM, semiSpanM, geometry);

  const planeMode: SectionPlaneMode = options.planeMode ?? 'streamwise';
  const sweepRad = (geometry.sweepDeg * Math.PI) / 180;
  const cosSweepFactor = planeMode === 'normal-to-sweep' ? Math.max(0.35, Math.cos(sweepRad)) : 1.0;
  const effectivePlaneChordM = frame.chordM * cosSweepFactor;

  const includeAero = options.includeAerodynamicSkins ?? true;
  const customColors = options.customColors ?? {};

  const xcFront = Math.min(spar.frontSparChordFrac, spar.rearSparChordFrac);
  const xcRear = Math.max(spar.frontSparChordFrac, spar.rearSparChordFrac);

  const isCompVisible = (id: string): boolean => {
    let cur: string | null = id;
    while (cur) {
      const m: StructuralComponentMetadata | undefined = componentsMeta[cur];
      if (m && !m.visible) return false;
      cur = m?.parentId ?? null;
    }
    return true;
  };

  const getCompColor = (id: string, fallback: string): string =>
    customColors[id] ?? componentsMeta[id]?.colorHex ?? fallback;

  // Nearest rib check (accounts for rib geometry & gusset intersections)
  let nearestRib: RibStationDescriptor | null = null;
  let minDistM = Infinity;
  for (const r of ribs) {
    const d = Math.abs(r.yM - yM);
    if (d < minDistM) {
      minDistM = d;
      nearestRib = r;
    }
  }
  const ribToleranceM = Math.max(0.08, ((nearestRib?.thicknessMm ?? 5) / 1000) * 10);
  const intersectsRib = minDistM <= ribToleranceM;

  // Sample closed airfoil OML contour for background reference
  const rawAfPts = sampleAirfoilSection(frame.thicknessToChord, frame.chordM, 44);
  const upperContour = rawAfPts.map((p) =>
    transformToSectionPoint(
      p.xc,
      p.yUpperM / Math.max(1e-6, frame.chordM),
      frame.chordM,
      frame.twistRad,
      cosSweepFactor
    )
  );
  const lowerContour = [...rawAfPts]
    .reverse()
    .map((p) =>
      transformToSectionPoint(
        p.xc,
        p.yLowerM / Math.max(1e-6, frame.chordM),
        frame.chordM,
        frame.twistRad,
        cosSweepFactor
      )
    );
  const airfoilContour = [...upperContour, ...lowerContour];

  const components: ExtractedSectionComponent[] = [];

  const tUpSkin = skinStringer.upperSkinThicknessMm / 1000;
  const tLoSkin = skinStringer.lowerSkinThicknessMm / 1000;
  const tLeSkin = skinStringer.leadingEdgeSkinThicknessMm / 1000;
  const tTeSkin = skinStringer.trailingEdgeSkinThicknessMm / 1000;

  // 1. Wing Box Upper Skin & Lower Skin (trimmed cleanly to [xcFront, xcRear])
  const upperSkinGeom = buildCurvedSkinPolygon(
    xcFront,
    xcRear,
    true,
    tUpSkin,
    frame.thicknessToChord,
    frame.chordM,
    frame.twistRad,
    cosSweepFactor,
    24
  );
  const upperSkinVisible = isCompVisible('upper-skin');
  components.push({
    id: 'upper-skin',
    parentId: 'wing-box',
    name: componentsMeta['upper-skin']?.name ?? 'Upper Skin',
    componentType: 'upper-skin',
    materialRef:
      componentsMeta['upper-skin']?.materialRef ?? skinStringer.upperSkinMaterialId,
    colorHex: getCompColor(
      'upper-skin',
      MATERIALS_DATABASE[skinStringer.upperSkinMaterialId].colorHex
    ),
    visible: upperSkinVisible,
    polygons: [upperSkinGeom.polygon],
    midlines: upperSkinGeom.midline,
    wallThicknessM: tUpSkin,
    bounds: computeBoundsForPolygons([upperSkinGeom.polygon]),
  });

  const lowerSkinGeom = buildCurvedSkinPolygon(
    xcFront,
    xcRear,
    false,
    tLoSkin,
    frame.thicknessToChord,
    frame.chordM,
    frame.twistRad,
    cosSweepFactor,
    24
  );
  const lowerSkinVisible = isCompVisible('lower-skin');
  components.push({
    id: 'lower-skin',
    parentId: 'wing-box',
    name: componentsMeta['lower-skin']?.name ?? 'Lower Skin',
    componentType: 'lower-skin',
    materialRef:
      componentsMeta['lower-skin']?.materialRef ?? skinStringer.lowerSkinMaterialId,
    colorHex: getCompColor(
      'lower-skin',
      MATERIALS_DATABASE[skinStringer.lowerSkinMaterialId].colorHex
    ),
    visible: lowerSkinVisible,
    polygons: [lowerSkinGeom.polygon],
    midlines: lowerSkinGeom.midline,
    wallThicknessM: tLoSkin,
    bounds: computeBoundsForPolygons([lowerSkinGeom.polygon]),
  });

  // 2. Leading Edge & Trailing Edge Skins (non-overlapping outside [xcFront, xcRear])
  const leGap = 0.002;
  const teGap = 0.002;
  const leGeom = buildLeadingEdgePolygon(
    Math.max(0.015, xcFront - leGap),
    tLeSkin,
    frame.thicknessToChord,
    frame.chordM,
    frame.twistRad,
    cosSweepFactor,
    16
  );
  const leVisible = includeAero && isCompVisible('leading-edge');
  components.push({
    id: 'leading-edge',
    parentId: 'aircraft-wing',
    name: componentsMeta['leading-edge']?.name ?? 'Leading Edge Skin',
    componentType: 'leading-edge-skin',
    materialRef:
      componentsMeta['leading-edge']?.materialRef ?? skinStringer.upperSkinMaterialId,
    colorHex: getCompColor('leading-edge', '#cbd5e1'),
    visible: leVisible,
    polygons: [leGeom.polygon],
    midlines: leGeom.midline,
    wallThicknessM: tLeSkin,
    bounds: computeBoundsForPolygons([leGeom.polygon]),
  });

  const teStart = Math.min(0.94, xcRear + teGap);
  const teUpperGeom = buildCurvedSkinPolygon(
    teStart,
    0.975,
    true,
    tTeSkin,
    frame.thicknessToChord,
    frame.chordM,
    frame.twistRad,
    cosSweepFactor,
    12
  );
  const teLowerGeom = buildCurvedSkinPolygon(
    teStart,
    0.975,
    false,
    tTeSkin,
    frame.thicknessToChord,
    frame.chordM,
    frame.twistRad,
    cosSweepFactor,
    12
  );
  const teVisible = includeAero && isCompVisible('trailing-edge');
  components.push({
    id: 'trailing-edge',
    parentId: 'aircraft-wing',
    name: componentsMeta['trailing-edge']?.name ?? 'Trailing Edge Skin',
    componentType: 'trailing-edge-skin',
    materialRef:
      componentsMeta['trailing-edge']?.materialRef ?? skinStringer.lowerSkinMaterialId,
    colorHex: getCompColor('trailing-edge', '#94a3b8'),
    visible: teVisible,
    polygons: [teUpperGeom.polygon, teLowerGeom.polygon],
    midlines: [...teUpperGeom.midline, ...teLowerGeom.midline],
    wallThicknessM: tTeSkin,
    bounds: computeBoundsForPolygons([teUpperGeom.polygon, teLowerGeom.polygon]),
  });

  // 3. Spars, Upper/Lower Spar Caps & Structural Reinforcements (strictly inside IML)
  const capTaper = 1 - (1 - spar.capSpanwiseTaperRatio) * safeEta;
  const tWeb = spar.webThicknessMm / 1000;
  const wCapUp = (spar.upperCapWidthMm / 1000) * capTaper * cosSweepFactor;
  const tCapUp = (spar.upperCapThicknessMm / 1000) * capTaper;
  const wCapLo = (spar.lowerCapWidthMm / 1000) * capTaper * cosSweepFactor;
  const tCapLo = (spar.lowerCapThicknessMm / 1000) * capTaper;

  // Keep track of cap x-intervals so stringers never overlap spar caps
  const blockedCapIntervals: Array<{ minX: number; maxX: number }> = [];

  const extractSpar = (sparId: 'front-spar' | 'rear-spar' | 'mid-spar', xc: number) => {
    const af = evaluateSupercriticalAirfoil(xc, frame.thicknessToChord);
    const pUpOml = transformToSectionPoint(xc, af.yUpper, frame.chordM, frame.twistRad, cosSweepFactor);
    const pLoOml = transformToSectionPoint(xc, af.yLower, frame.chordM, frame.twistRad, cosSweepFactor);

    // Evaluate skin IML across the full cap width so neither cap corner pierces a sloping skin
    const halfCapXcUp = Math.min(0.06, (wCapUp * 0.52) / Math.max(0.1, effectivePlaneChordM));
    const halfCapXcLo = Math.min(0.06, (wCapLo * 0.52) / Math.max(0.1, effectivePlaneChordM));
    const sampleCapUpIml = (sampleXc: number) => {
      const sAf = evaluateSupercriticalAirfoil(Math.max(0.01, Math.min(0.99, sampleXc)), frame.thicknessToChord);
      const sPt = transformToSectionPoint(sampleXc, sAf.yUpper, frame.chordM, frame.twistRad, cosSweepFactor);
      return sPt.y - tUpSkin * 1.15 - 0.0015;
    };
    const sampleCapLoIml = (sampleXc: number) => {
      const sAf = evaluateSupercriticalAirfoil(Math.max(0.01, Math.min(0.99, sampleXc)), frame.thicknessToChord);
      const sPt = transformToSectionPoint(sampleXc, sAf.yLower, frame.chordM, frame.twistRad, cosSweepFactor);
      return sPt.y + tLoSkin * 1.15 + 0.0015;
    };

    const yImlUp = Math.min(
      sampleCapUpIml(xc - halfCapXcUp),
      sampleCapUpIml(xc),
      sampleCapUpIml(xc + halfCapXcUp)
    );
    const yImlLo = Math.max(
      sampleCapLoIml(xc - halfCapXcLo),
      sampleCapLoIml(xc),
      sampleCapLoIml(xc + halfCapXcLo)
    );

    // Account for spar webHeightScale cleanly inside IML
    const availDepth = Math.max(0.01, yImlUp - yImlLo);
    const targetSpanH = availDepth * Math.min(1.0, Math.max(0.5, spar.webHeightScale));
    const yMid = 0.5 * (yImlUp + yImlLo);
    const yCapUpTop = Math.min(yImlUp, yMid + targetSpanH * 0.5);
    const yCapLoBot = Math.max(yImlLo, yMid - targetSpanH * 0.5);

    const yCapUpBot = yCapUpTop - tCapUp;
    const yCapLoTop = yCapLoBot + tCapLo;

    // Ensure spar cap widths fit cleanly inside the box boundaries at edge spars
    const xCenter = pUpOml.x;
    const capMinXUp = xCenter - wCapUp * 0.5;
    const capMaxXUp = xCenter + wCapUp * 0.5;
    const capMinXLo = xCenter - wCapLo * 0.5;
    const capMaxXLo = xCenter + wCapLo * 0.5;

    blockedCapIntervals.push(
      { minX: Math.min(capMinXUp, capMinXLo) - 0.006, maxX: Math.max(capMaxXUp, capMaxXLo) + 0.006 }
    );

    const upCapId = `${sparId}-upper-cap`;
    const upCapPoly: PolygonRegion = {
      outer: makeRectPolygon(capMinXUp, capMaxXUp, yCapUpBot, yCapUpTop),
    };
    components.push({
      id: upCapId,
      parentId: sparId,
      name: componentsMeta[upCapId]?.name ?? `${sparId.replace('-', ' ')} Upper Cap`,
      componentType: 'spar-cap',
      materialRef: componentsMeta[upCapId]?.materialRef ?? spar.upperCapMaterialId,
      colorHex: getCompColor(upCapId, MATERIALS_DATABASE[spar.upperCapMaterialId].colorHex),
      visible: isCompVisible(upCapId),
      polygons: [upCapPoly],
      midlines: [
        {
          id: `${upCapId}-mid`,
          start: { x: capMinXUp, y: 0.5 * (yCapUpBot + yCapUpTop) },
          end: { x: capMaxXUp, y: 0.5 * (yCapUpBot + yCapUpTop) },
          thicknessM: tCapUp,
          lengthM: wCapUp,
        },
      ],
      wallThicknessM: tCapUp,
      bounds: computeBoundsForPolygons([upCapPoly]),
    });

    const loCapId = `${sparId}-lower-cap`;
    const loCapPoly: PolygonRegion = {
      outer: makeRectPolygon(capMinXLo, capMaxXLo, yCapLoBot, yCapLoTop),
    };
    components.push({
      id: loCapId,
      parentId: sparId,
      name: componentsMeta[loCapId]?.name ?? `${sparId.replace('-', ' ')} Lower Cap`,
      componentType: 'spar-cap',
      materialRef: componentsMeta[loCapId]?.materialRef ?? spar.lowerCapMaterialId,
      colorHex: getCompColor(loCapId, MATERIALS_DATABASE[spar.lowerCapMaterialId].colorHex),
      visible: isCompVisible(loCapId),
      polygons: [loCapPoly],
      midlines: [
        {
          id: `${loCapId}-mid`,
          start: { x: capMinXLo, y: 0.5 * (yCapLoBot + yCapLoTop) },
          end: { x: capMaxXLo, y: 0.5 * (yCapLoBot + yCapLoTop) },
          thicknessM: tCapLo,
          lengthM: wCapLo,
        },
      ],
      wallThicknessM: tCapLo,
      bounds: computeBoundsForPolygons([loCapPoly]),
    });

    // Spar Web(s) fit strictly between yCapLoTop and yCapUpBot (no double-counting with caps!)
    const webId = `${sparId}-web`;
    const webPolygons: PolygonRegion[] = [];
    const webMidlines: ThinWalledSegment[] = [];
    const webH = yCapUpBot - yCapLoTop;

    if (webH > 0.001) {
      const halfEffW = Math.max(tWeb, Math.min(wCapUp, wCapLo) * 0.42);
      if (spar.profile === 'box-beam' || spar.profile === 'built-up') {
        const w1 = makeRectPolygon(
          xCenter - halfEffW,
          xCenter - halfEffW + tWeb,
          yCapLoTop,
          yCapUpBot
        );
        const w2 = makeRectPolygon(
          xCenter + halfEffW - tWeb,
          xCenter + halfEffW,
          yCapLoTop,
          yCapUpBot
        );
        webPolygons.push({ outer: w1 }, { outer: w2 });
        webMidlines.push(
          {
            id: `${webId}-1`,
            start: { x: xCenter - halfEffW + tWeb * 0.5, y: yCapLoTop },
            end: { x: xCenter - halfEffW + tWeb * 0.5, y: yCapUpBot },
            thicknessM: tWeb,
            lengthM: webH,
          },
          {
            id: `${webId}-2`,
            start: { x: xCenter + halfEffW - tWeb * 0.5, y: yCapLoTop },
            end: { x: xCenter + halfEffW - tWeb * 0.5, y: yCapUpBot },
            thicknessM: tWeb,
            lengthM: webH,
          }
        );
      } else if (spar.profile === 'c-channel') {
        const xOff = xCenter - halfEffW + tWeb * 0.5;
        webPolygons.push({
          outer: makeRectPolygon(xOff - tWeb * 0.5, xOff + tWeb * 0.5, yCapLoTop, yCapUpBot),
        });
        webMidlines.push({
          id: `${webId}-c`,
          start: { x: xOff, y: yCapLoTop },
          end: { x: xOff, y: yCapUpBot },
          thicknessM: tWeb,
          lengthM: webH,
        });
      } else if (spar.profile === 'hat-section') {
        const slant = Math.min(0.018, halfEffW * 0.4);
        const wLeft: Point2D[] = [
          { x: xCenter - halfEffW, y: yCapLoTop },
          { x: xCenter - halfEffW + tWeb, y: yCapLoTop },
          { x: xCenter - halfEffW + slant + tWeb, y: yCapUpBot },
          { x: xCenter - halfEffW + slant, y: yCapUpBot },
        ];
        const wRight: Point2D[] = [
          { x: xCenter + halfEffW - tWeb, y: yCapLoTop },
          { x: xCenter + halfEffW, y: yCapLoTop },
          { x: xCenter + halfEffW - slant, y: yCapUpBot },
          { x: xCenter + halfEffW - slant - tWeb, y: yCapUpBot },
        ];
        webPolygons.push({ outer: wLeft }, { outer: wRight });
        webMidlines.push(
          {
            id: `${webId}-hl`,
            start: { x: xCenter - halfEffW + tWeb * 0.5, y: yCapLoTop },
            end: { x: xCenter - halfEffW + slant + tWeb * 0.5, y: yCapUpBot },
            thicknessM: tWeb,
            lengthM: Math.hypot(slant, webH),
          },
          {
            id: `${webId}-hr`,
            start: { x: xCenter + halfEffW - tWeb * 0.5, y: yCapLoTop },
            end: { x: xCenter + halfEffW - slant - tWeb * 0.5, y: yCapUpBot },
            thicknessM: tWeb,
            lengthM: Math.hypot(slant, webH),
          }
        );
      } else {
        // i-beam central web
        webPolygons.push({
          outer: makeRectPolygon(xCenter - tWeb * 0.5, xCenter + tWeb * 0.5, yCapLoTop, yCapUpBot),
        });
        webMidlines.push({
          id: `${webId}-mid`,
          start: { x: xCenter, y: yCapLoTop },
          end: { x: xCenter, y: yCapUpBot },
          thicknessM: tWeb,
          lengthM: webH,
        });
      }
    }

    components.push({
      id: webId,
      parentId: sparId,
      name: componentsMeta[webId]?.name ?? `${sparId.replace('-', ' ')} Web`,
      componentType: 'spar-web',
      materialRef: componentsMeta[webId]?.materialRef ?? spar.materialId,
      colorHex: getCompColor(webId, MATERIALS_DATABASE[spar.materialId].colorHex),
      visible: isCompVisible(webId),
      polygons: webPolygons,
      midlines: webMidlines,
      wallThicknessM: tWeb,
      bounds: computeBoundsForPolygons(webPolygons),
    });

    // Optional Structural Corner Reinforcements / Stiffener Doublers when gussets enabled
    if (spar.includeReinforcementGussets && webH > 0.04) {
      const gusW = Math.min(0.018, wCapUp * 0.16);
      const gusH = Math.min(0.032, webH * 0.18);
      const gSide = sparId === 'rear-spar' ? -1 : 1;
      const gX0 = gSide > 0 ? xCenter + tWeb * 0.5 + 0.001 : xCenter - tWeb * 0.5 - gusW - 0.001;
      const gX1 = gX0 + gusW;
      const topGus = makeRectPolygon(gX0, gX1, yCapUpBot - gusH, yCapUpBot - 0.0005);
      const botGus = makeRectPolygon(gX0, gX1, yCapLoTop + 0.0005, yCapLoTop + gusH);
      const rId = `${sparId}-reinforcement`;
      const rVisible = isCompVisible(webId);
      components.push({
        id: rId,
        parentId: sparId,
        name: `${sparId === 'front-spar' ? 'Front' : sparId === 'rear-spar' ? 'Rear' : 'Mid'} Spar Reinforcement`,
        componentType: 'reinforcement',
        materialRef: spar.materialId,
        colorHex: getCompColor(rId, '#fbbf24'),
        visible: rVisible,
        polygons: [{ outer: topGus }, { outer: botGus }],
        midlines: [],
        wallThicknessM: gusW,
        bounds: computeBoundsForPolygons([{ outer: topGus }, { outer: botGus }]),
      });
    }

    return {
      topCenter: { x: xCenter, y: yCapUpTop + tUpSkin * 0.5 },
      botCenter: { x: xCenter, y: yCapLoBot - tLoSkin * 0.5 },
      heightM: (af.yUpper - af.yLower) * frame.chordM * spar.webHeightScale,
    };
  };

  const frontSparInfo = extractSpar('front-spar', xcFront);
  const rearSparInfo = extractSpar('rear-spar', xcRear);
  const hasMidSpar = spar.sparCount === 3 && safeEta <= spar.intermediateSparSpanEndEta;
  const midSparInfo = hasMidSpar
    ? extractSpar('mid-spar', spar.intermediateSparChordFrac)
    : null;

  // 4. Longitudinal Stringers along Upper & Lower Wing-Box Skins
  const nPerSurface = Math.max(1, Math.floor(skinStringer.stringerCount / 2));
  const strXcs = computeStringerChordPositions(
    xcFront,
    xcRear,
    nPerSurface,
    skinStringer.stringerSpacingFrac
  );
  const stringerActive =
    safeEta >= skinStringer.stringerStartEta && safeEta <= skinStringer.stringerEndEta;
  const strH = skinStringer.stringerHeightMm / 1000;
  const strT = skinStringer.stringerThicknessMm / 1000;

  if (stringerActive) {
    for (const surface of ['upper', 'lower'] as const) {
      strXcs.forEach((xc, idx) => {
        const sId = `${surface}-stringer-${String(idx + 1).padStart(2, '0')}`;
        const af = evaluateSupercriticalAirfoil(xc, frame.thicknessToChord);
        const ySurfFrac = surface === 'upper' ? af.yUpper : af.yLower;
        const pOml = transformToSectionPoint(
          xc,
          ySurfFrac,
          frame.chordM,
          frame.twistRad,
          cosSweepFactor
        );

        const maxSafeH = Math.max(
          0.006,
          Math.min(strH, (af.yUpper - af.yLower) * frame.chordM * 0.34)
        );
        const effT = Math.min(strT, maxSafeH * 0.35);
        const effH = Math.max(effT * 2.2, maxSafeH);
        const effFlangeW = Math.max(effT * 2.5, effH * 0.55);
        const strHalfExtentX =
          skinStringer.stringerProfile === 'blade'
            ? effT * 0.5
            : skinStringer.stringerProfile === 'hat-section'
              ? effFlangeW * 0.72
              : effFlangeW;

        // Skip if stringer flange footprint touches a spar cap footprint to prevent physical overlap
        const strMinX = pOml.x - strHalfExtentX - 0.002;
        const strMaxX = pOml.x + strHalfExtentX + 0.002;
        const insideCap = blockedCapIntervals.some(
          (iv) => strMaxX >= iv.minX && strMinX <= iv.maxX
        );
        if (insideCap) return;

        // Check skin IML across full stringer flange footprint so sloped skins never overlap stringer flanges
        const halfFootXc = Math.min(0.03, strHalfExtentX / Math.max(0.1, effectivePlaneChordM));
        const sampleStrIml = (sampleXc: number) => {
          const sAf = evaluateSupercriticalAirfoil(
            Math.max(xcFront, Math.min(xcRear, sampleXc)),
            frame.thicknessToChord
          );
          const sPt = transformToSectionPoint(
            sampleXc,
            surface === 'upper' ? sAf.yUpper : sAf.yLower,
            frame.chordM,
            frame.twistRad,
            cosSweepFactor
          );
          return surface === 'upper'
            ? sPt.y - tUpSkin * 1.15 - 0.002
            : sPt.y + tLoSkin * 1.15 + 0.002;
        };
        const yIml =
          surface === 'upper'
            ? Math.min(sampleStrIml(xc - halfFootXc), sampleStrIml(xc), sampleStrIml(xc + halfFootXc))
            : Math.max(sampleStrIml(xc - halfFootXc), sampleStrIml(xc), sampleStrIml(xc + halfFootXc));

        const { polygons, midlines } = buildStringerPolygon(
          pOml.x,
          yIml,
          surface === 'upper',
          skinStringer.stringerProfile,
          maxSafeH,
          strT
        );

        components.push({
          id: sId,
          parentId: 'stringers',
          name:
            componentsMeta[sId]?.name ??
            `${surface === 'upper' ? 'Upper' : 'Lower'} Stringer ${String(idx + 1).padStart(2, '0')}`,
          componentType: 'stringer',
          materialRef:
            componentsMeta[sId]?.materialRef ?? skinStringer.stringerMaterialId,
          colorHex: getCompColor(
            sId,
            componentsMeta[sId]?.colorHex ?? skinStringer.stringerColorHex
          ),
          visible: isCompVisible(sId),
          polygons,
          midlines,
          wallThicknessM: strT,
          bounds: computeBoundsForPolygons(polygons),
        });
      });
    }
  }

  // 5. Build Geometric Topology Framework for Phase 3 Shear-Center readiness
  const topology = buildShearCenterTopologyFramework({
    hasLeadingEdgeSkin: leVisible,
    hasTrailingEdgeSkin: teVisible,
    hasUpperBoxSkin: upperSkinVisible,
    hasLowerBoxSkin: lowerSkinVisible,
    hasMidSpar: hasMidSpar && isCompVisible('mid-spar-web'),
    leadingEdgeWallPts: leGeom.midlinePts,
    upperBoxWallPts: upperSkinGeom.midlinePts,
    lowerBoxWallPts: lowerSkinGeom.midlinePts,
    upperTeWallPts: teUpperGeom.midlinePts,
    lowerTeWallPts: teLowerGeom.midlinePts,
    frontSparTop: frontSparInfo.topCenter,
    frontSparBot: frontSparInfo.botCenter,
    midSparTop: midSparInfo?.topCenter,
    midSparBot: midSparInfo?.botCenter,
    rearSparTop: rearSparInfo.topCenter,
    rearSparBot: rearSparInfo.botCenter,
    upperSkinThicknessM: tUpSkin,
    lowerSkinThicknessM: tLoSkin,
    leSkinThicknessM: tLeSkin,
    teSkinThicknessM: tTeSkin,
    sparWebThicknessM: tWeb,
  });

  // 6. Validate Extracted Section
  const validationIssues = validateExtractedSection(components, {
    geometry,
    spar,
    rib,
    skinStringer,
  });

  const coordinateSystem: CoordinateSystemSpec = {
    originDescription:
      'Local Leading-Edge Chord Datum (x = 0 at LE, y = 0 on un-twisted chord line)',
    xAxisDescription: '+X aft toward Trailing Edge (chordwise, m)',
    yAxisDescription: '+Y vertically upward perpendicular to chord datum (m)',
    planeOrientation: planeMode,
    sweepAngleDeg: geometry.sweepDeg,
    dihedralAngleDeg: geometry.dihedralDeg,
    twistDeg: frame.twistDeg,
    cosSweepFactor,
    stationGlobalPosM: {
      x: frame.xSpan,
      y: frame.yVertical,
      z: frame.zLeadingEdge,
    },
  };

  return {
    eta: safeEta,
    yM,
    localChordM: frame.chordM,
    effectivePlaneChordM,
    localThicknessM: frame.thicknessM,
    wingBoxWidthM: Math.max(0.01, (xcRear - xcFront) * effectivePlaneChordM),
    frontSparHeightM: frontSparInfo.heightM,
    rearSparHeightM: rearSparInfo.heightM,
    intersectsRib,
    nearestRibId: nearestRib?.id ?? null,
    coordinateSystem,
    airfoilContour,
    components,
    topology,
    validationIssues,
  };
}
