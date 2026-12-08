import {
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  ValidationIssue,
  WingGeometryParams,
} from '../types/engineering';
import { evaluateSupercriticalAirfoil, getWingStationFrame } from './airfoilGenerator';
import { computeStringerChordPositions } from './wingGeometryEngine';

/**
 * Runs Phase 1 geometric consistency and CAD structural validation checks.
 * Flags out-of-bounds spars, disconnected/outside ribs, out-of-box stringers,
 * invalid thicknesses, component collisions/overlaps, and airfoil continuity issues.
 */
export function validateWingGeometry(
  geometry: WingGeometryParams,
  spar: SparDesignParams,
  rib: RibDesignParams,
  skinStringer: SkinStringerParams,
  ribs: RibStationDescriptor[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const semiSpanM = geometry.wingspanM / 2;

  // 1. Airfoil & Planform Manifold / Thickness Continuity Check
  if (
    geometry.wingspanM <= 2 ||
    geometry.rootChordM <= 0.2 ||
    geometry.tipChordM <= 0.1 ||
    geometry.thicknessToChordRoot <= 0.02 ||
    geometry.thicknessToChordTip <= 0.02
  ) {
    issues.push({
      id: 'val-invalid-planform',
      severity: 'error',
      category: 'Manifold & Continuity',
      title: 'Invalid Airfoil / Planform Bounds',
      message:
        'Wingspan, chords, or thickness-to-chord ratios produce degenerate or non-manifold airfoil sections.',
      affectedComponentIds: ['aircraft-wing', 'upper-skin', 'lower-skin'],
    });
  } else if (geometry.tipChordM >= geometry.rootChordM) {
    issues.push({
      id: 'val-inverse-taper',
      severity: 'warning',
      category: 'Manifold & Continuity',
      title: 'Inverse Wing Taper (λ ≥ 1.0)',
      message: `Tip chord (${geometry.tipChordM.toFixed(2)} m) is greater than or equal to root chord (${geometry.rootChordM.toFixed(2)} m). Typical transport wings taper outward.`,
      affectedComponentIds: ['aircraft-wing'],
    });
  } else {
    issues.push({
      id: 'val-manifold-ok',
      severity: 'pass',
      category: 'Manifold & Continuity',
      title: 'Planform & Airfoil Surface Continuity Verified',
      message: `Positive airfoil depth from root (${(geometry.thicknessToChordRoot * 100).toFixed(1)}% t/c) to tip (${(geometry.thicknessToChordTip * 100).toFixed(1)}% t/c); taper ratio λ = ${(geometry.tipChordM / geometry.rootChordM).toFixed(2)}.`,
      affectedComponentIds: ['upper-skin', 'lower-skin', 'leading-edge', 'trailing-edge'],
    });
  }

  // 2. Spars Inside Wing Airfoil & Chord Separation Check
  const sparSeparation = spar.rearSparChordFrac - spar.frontSparChordFrac;
  if (
    spar.frontSparChordFrac < 0.05 ||
    spar.rearSparChordFrac > 0.92 ||
    spar.frontSparChordFrac >= spar.rearSparChordFrac
  ) {
    issues.push({
      id: 'val-spar-bounds',
      severity: 'error',
      category: 'Spars',
      title: 'Spars Outside Valid Wing Box Bounds',
      message: `Front spar (${(spar.frontSparChordFrac * 100).toFixed(0)}% c) and Rear spar (${(spar.rearSparChordFrac * 100).toFixed(0)}% c) must stay within 5%–92% chord with Front < Rear.`,
      affectedComponentIds: ['front-spar', 'rear-spar', 'wing-box'],
    });
  } else if (sparSeparation < 0.18) {
    issues.push({
      id: 'val-spar-narrow',
      severity: 'warning',
      category: 'Spars',
      title: 'Narrow Torsion Wing Box',
      message: `Front-to-rear spar spacing is only ${(sparSeparation * 100).toFixed(0)}% chord; spar caps or stringers may have tight clearance near wingtip.`,
      affectedComponentIds: ['front-spar', 'rear-spar'],
    });
  } else if (
    spar.sparCount === 3 &&
    (spar.intermediateSparChordFrac <= spar.frontSparChordFrac + 0.04 ||
      spar.intermediateSparChordFrac >= spar.rearSparChordFrac - 0.04)
  ) {
    issues.push({
      id: 'val-midspar-overlap',
      severity: 'error',
      category: 'Overlaps',
      title: 'Intermediate Spar Interferes with Primary Spar',
      message: `Intermediate spar at ${(spar.intermediateSparChordFrac * 100).toFixed(0)}% chord must remain at least 4% chord clear of Front and Rear spars.`,
      affectedComponentIds: ['mid-spar', 'front-spar', 'rear-spar'],
    });
  } else {
    issues.push({
      id: 'val-spars-ok',
      severity: 'pass',
      category: 'Spars',
      title: 'Spars & Wing Box Boundaries Valid',
      message: `Wing box spans ${(spar.frontSparChordFrac * 100).toFixed(0)}% to ${(spar.rearSparChordFrac * 100).toFixed(0)}% local chord across all spanwise stations.`,
      affectedComponentIds: ['front-spar', 'rear-spar'],
    });
  }

  // 3. Spar Cap Overlap & Airfoil Skin Clearance Check at Tip
  const tipFrame = getWingStationFrame(semiSpanM, semiSpanM, geometry);
  const tipFrontAf = evaluateSupercriticalAirfoil(spar.frontSparChordFrac, tipFrame.thicknessToChord);
  const tipFrontDepthMm = (tipFrontAf.yUpper - tipFrontAf.yLower) * tipFrame.chordM * 1000;
  const tipUpperCapT = spar.upperCapThicknessMm * spar.capSpanwiseTaperRatio;
  const tipLowerCapT = spar.lowerCapThicknessMm * spar.capSpanwiseTaperRatio;
  const tipSkinSumMm = skinStringer.upperSkinThicknessMm + skinStringer.lowerSkinThicknessMm;

  if (spar.webHeightScale > 0.96 || tipUpperCapT + tipLowerCapT + tipSkinSumMm > tipFrontDepthMm) {
    issues.push({
      id: 'val-cap-overlap',
      severity: 'warning',
      category: 'Overlaps',
      title: 'Tip Spar Cap / Skin Thickness Clearance Tight',
      message: `At wingtip (${tipFrontDepthMm.toFixed(0)} mm depth), combined spar caps (${(tipUpperCapT + tipLowerCapT).toFixed(1)} mm) and skins (${tipSkinSumMm.toFixed(1)} mm) approach or exceed local airfoil height.`,
      affectedComponentIds: ['front-spar-upper-cap', 'front-spar-lower-cap', 'upper-skin', 'lower-skin'],
    });
  } else {
    issues.push({
      id: 'val-cap-ok',
      severity: 'pass',
      category: 'Overlaps',
      title: 'Spar Caps Clear Within Airfoil Envelope',
      message: `Tip airfoil depth (${tipFrontDepthMm.toFixed(0)} mm) cleanly accommodates spar web, caps, and skin thickness.`,
      affectedComponentIds: ['front-spar-upper-cap', 'front-spar-lower-cap'],
    });
  }

  // 4. Invalid Component Thicknesses Check
  const invalidThicknesses: string[] = [];
  if (spar.webThicknessMm <= 0.5) invalidThicknesses.push('Spar Web');
  if (spar.upperCapThicknessMm <= 0.5 || spar.lowerCapThicknessMm <= 0.5) invalidThicknesses.push('Spar Caps');
  if (rib.ribThicknessMm <= 0.5) invalidThicknesses.push('Ribs');
  if (
    skinStringer.upperSkinThicknessMm <= 0.5 ||
    skinStringer.lowerSkinThicknessMm <= 0.5 ||
    skinStringer.leadingEdgeSkinThicknessMm <= 0.5 ||
    skinStringer.trailingEdgeSkinThicknessMm <= 0.5
  ) {
    invalidThicknesses.push('Skins');
  }
  if (skinStringer.stringerThicknessMm <= 0.3 || skinStringer.stringerHeightMm <= 3) {
    invalidThicknesses.push('Stringers');
  }

  if (invalidThicknesses.length > 0) {
    issues.push({
      id: 'val-thickness-invalid',
      severity: 'error',
      category: 'Skins & Boundaries',
      title: 'Invalid Structural Wall Thickness',
      message: `Non-physical thickness detected on: ${invalidThicknesses.join(', ')}.`,
      affectedComponentIds: ['upper-skin', 'lower-skin', 'front-spar-web', 'ribs', 'stringers'],
    });
  } else {
    issues.push({
      id: 'val-thickness-ok',
      severity: 'pass',
      category: 'Skins & Boundaries',
      title: 'Skin, Web, Rib & Stringer Thicknesses Valid',
      message: `Skins (${skinStringer.upperSkinThicknessMm}/${skinStringer.lowerSkinThicknessMm} mm), spar web (${spar.webThicknessMm} mm), and ribs (${rib.ribThicknessMm} mm) are positive and consistent.`,
      affectedComponentIds: ['upper-skin', 'lower-skin'],
    });
  }

  // 5. Ribs Spanwise Bounds, Intersection & Cutout Check
  const outOfSpanRibs = ribs.filter((r) => r.eta < 0 || r.eta > 1 || r.wingBoxWidthM <= 0.05);
  const disconnectedRibs = ribs.filter((r) => r.frontSparHeightM <= 0.03 || r.rearSparHeightM <= 0.03);
  if (ribs.length < 2 || outOfSpanRibs.length > 0) {
    issues.push({
      id: 'val-ribs-oob',
      severity: 'error',
      category: 'Ribs',
      title: 'Rib Stations Out of Span or Disconnected',
      message: 'One or more wing ribs lie outside [0, semi-span] or have insufficient spar-to-spar chord width.',
      affectedComponentIds: outOfSpanRibs.map((r) => r.id),
    });
  } else if (disconnectedRibs.length > 0) {
    issues.push({
      id: 'val-ribs-thin',
      severity: 'warning',
      category: 'Ribs',
      title: 'Outboard Rib Height Near Minimum',
      message: `${disconnectedRibs.length} outboard rib(s) have spar height under 30 mm due to thin tip section.`,
      affectedComponentIds: disconnectedRibs.map((r) => r.id),
    });
  } else {
    issues.push({
      id: 'val-ribs-ok',
      severity: 'pass',
      category: 'Ribs',
      title: `All ${ribs.length} Wing Ribs Intersect Primary Spars`,
      message: `Ribs span cleanly from ${(ribs[0].eta * 100).toFixed(1)}% to ${(ribs[ribs.length - 1].eta * 100).toFixed(1)}% semi-span between Front and Rear spars.`,
      affectedComponentIds: ['ribs'],
    });
  }

  // 6. Stringers Inside Wing Box & Surface Fit Check
  const nPerSurf = Math.max(1, Math.floor(skinStringer.stringerCount / 2));
  const strXcs = computeStringerChordPositions(
    spar.frontSparChordFrac,
    spar.rearSparChordFrac,
    nPerSurf,
    skinStringer.stringerSpacingFrac
  );
  const boxWidthTipM = Math.max(0, (spar.rearSparChordFrac - spar.frontSparChordFrac) * geometry.tipChordM);
  const pitchAtTipMm = (boxWidthTipM * 1000) / Math.max(1, nPerSurf + 1);
  const outOfBoxStr = strXcs.some(
    (xc) => xc <= spar.frontSparChordFrac + 0.01 || xc >= spar.rearSparChordFrac - 0.01
  );

  if (outOfBoxStr || skinStringer.stringerEndEta <= skinStringer.stringerStartEta) {
    issues.push({
      id: 'val-stringers-oob',
      severity: 'error',
      category: 'Stringers',
      title: 'Stringers Outside Wing Box or Invalid Span Range',
      message:
        'Stringer chord positions or start/end span fractions extend outside the structural wing box.',
      affectedComponentIds: ['stringers'],
    });
  } else if (pitchAtTipMm < 35 || skinStringer.stringerHeightMm * 2.2 > tipFrontDepthMm) {
    issues.push({
      id: 'val-stringers-tight',
      severity: 'warning',
      category: 'Stringers',
      title: 'Tight Stringer Pitch / Height at Outboard Span',
      message: `Outboard stringer spacing at tip (~${pitchAtTipMm.toFixed(0)} mm) or stringer height (${skinStringer.stringerHeightMm} mm) is tight relative to local wing-box height (${tipFrontDepthMm.toFixed(0)} mm).`,
      affectedComponentIds: ['stringers'],
    });
  } else {
    issues.push({
      id: 'val-stringers-ok',
      severity: 'pass',
      category: 'Stringers',
      title: `${nPerSurf * 2} Longitudinal Stringers Fit Within Wing Box`,
      message: `Upper & lower ${skinStringer.stringerProfile} stringers track airfoil camber from η=${(skinStringer.stringerStartEta * 100).toFixed(0)}% to ${(skinStringer.stringerEndEta * 100).toFixed(0)}% (tip pitch ${pitchAtTipMm.toFixed(0)} mm).`,
      affectedComponentIds: ['stringers'],
    });
  }

  return issues;
}
