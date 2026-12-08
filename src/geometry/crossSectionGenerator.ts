import {
  CrossSectionGeometryData,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  WingGeometryParams,
} from '../types/engineering';
import {
  evaluateSupercriticalAirfoil,
  getWingStationFrame,
  sampleAirfoilSection,
} from './airfoilGenerator';
import { computeStringerChordPositions } from './wingGeometryEngine';

/**
 * Generates purely geometric cross-section measurements and CAD profile contours
 * at normalized spanwise location eta in [0, 1]. Zero stress or stiffness calculations.
 */
export function generateCrossSectionGeometry(
  eta: number,
  geometry: WingGeometryParams,
  spar: SparDesignParams,
  skinStringer: SkinStringerParams,
  ribs: RibStationDescriptor[]
): CrossSectionGeometryData {
  const safeEta = Math.max(0, Math.min(1, eta));
  const semiSpanM = Math.max(1, geometry.wingspanM / 2);
  const yM = safeEta * semiSpanM;
  const frame = getWingStationFrame(yM, semiSpanM, geometry);

  const xcFront = Math.min(spar.frontSparChordFrac, spar.rearSparChordFrac);
  const xcRear = Math.max(spar.frontSparChordFrac, spar.rearSparChordFrac);

  const afFront = evaluateSupercriticalAirfoil(xcFront, frame.thicknessToChord);
  const afRear = evaluateSupercriticalAirfoil(xcRear, frame.thicknessToChord);
  const afMid = evaluateSupercriticalAirfoil((xcFront + xcRear) / 2, frame.thicknessToChord);

  const frontSparHeightM =
    (afFront.yUpper - afFront.yLower) * frame.chordM * spar.webHeightScale;
  const rearSparHeightM =
    (afRear.yUpper - afRear.yLower) * frame.chordM * spar.webHeightScale;
  const wingBoxHeightCenterM =
    (afMid.yUpper - afMid.yLower) * frame.chordM * spar.webHeightScale;

  const frontSparPosM = xcFront * frame.chordM;
  const rearSparPosM = xcRear * frame.chordM;
  const wingBoxWidthM = Math.max(0.01, rearSparPosM - frontSparPosM);

  // Spanwise cap taper scale from root to tip
  const capTaper = 1 - (1 - spar.capSpanwiseTaperRatio) * safeEta;

  const nPerSurface = Math.max(1, Math.floor(skinStringer.stringerCount / 2));
  const strPositions = computeStringerChordPositions(
    xcFront,
    xcRear,
    nPerSurface,
    skinStringer.stringerSpacingFrac
  );
  const stringerActiveSpan =
    safeEta >= skinStringer.stringerStartEta && safeEta <= skinStringer.stringerEndEta;

  // Find nearest rib to this cross-section plane
  let nearestRib: RibStationDescriptor | null = null;
  let minDistM = Infinity;
  for (const r of ribs) {
    const d = Math.abs(r.yM - yM);
    if (d < minDistM) {
      minDistM = d;
      nearestRib = r;
    }
  }
  const ribToleranceM = Math.max(0.08, (nearestRib?.thicknessMm ?? 5) / 1000 * 10);
  const intersectsRib = minDistM <= ribToleranceM;

  const intermediateSparChordFrac =
    spar.sparCount === 3 && safeEta <= spar.intermediateSparSpanEndEta
      ? spar.intermediateSparChordFrac
      : null;

  return {
    eta: safeEta,
    yM,
    localChordM: frame.chordM,
    localThicknessM: frame.thicknessM,
    thicknessToChordPct: frame.thicknessToChord * 100,
    twistDeg: frame.twistDeg,
    wingBoxWidthM,
    frontSparPosM,
    rearSparPosM,
    frontSparChordFrac: xcFront,
    rearSparChordFrac: xcRear,
    intermediateSparChordFrac,
    frontSparHeightM,
    rearSparHeightM,
    wingBoxHeightCenterM,
    upperSkinThicknessMm: skinStringer.upperSkinThicknessMm,
    lowerSkinThicknessMm: skinStringer.lowerSkinThicknessMm,
    sparWebThicknessMm: spar.webThicknessMm,
    upperCapWidthMm: spar.upperCapWidthMm * capTaper,
    upperCapThicknessMm: spar.upperCapThicknessMm * capTaper,
    lowerCapWidthMm: spar.lowerCapWidthMm * capTaper,
    lowerCapThicknessMm: spar.lowerCapThicknessMm * capTaper,
    stringerHeightMm: skinStringer.stringerHeightMm,
    stringerThicknessMm: skinStringer.stringerThicknessMm,
    stringerProfile: skinStringer.stringerProfile,
    upperStringerPositionsXc: stringerActiveSpan ? strPositions : [],
    lowerStringerPositionsXc: stringerActiveSpan ? strPositions : [],
    nearestRib,
    intersectsRib,
    airfoilProfile: sampleAirfoilSection(frame.thicknessToChord, frame.chordM, 40),
  };
}
