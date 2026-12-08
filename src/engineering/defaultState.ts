import { getAircraftById } from '../data/aircraftDatabase';
import {
  AircraftWingSpec,
  IndividualExplodeOffsets,
  RibDesignParams,
  SkinStringerParams,
  SparDesignParams,
  WingGeometryParams,
} from '../types/engineering';

export function buildDefaultGeometry(ac: AircraftWingSpec): WingGeometryParams {
  return {
    wingspanM: ac.wingspanM.value,
    fuselageHalfWidthM: ac.fuselageHalfWidthM.value,
    wingAreaM2: ac.wingAreaM2.value,
    rootChordM: ac.rootChordM.value,
    tipChordM: ac.tipChordM.value,
    sweepDeg: ac.quarterChordSweepDeg.value,
    dihedralDeg: ac.dihedralDeg.value,
    thicknessToChordRoot: ac.thicknessToChordRoot.value,
    thicknessToChordTip: ac.thicknessToChordTip.value,
    twistTipDeg: ac.twistTipDeg.value,
    wingletHeightM: Number(Math.max(1.1, ac.tipChordM.value * 1.48).toFixed(2)),
    wingletCantDeg: ac.wingtipType === 'raked-wingtip' ? 68 : 14,
    wingletSweepDeg: 32,
  };
}

export function buildDefaultSparParams(ac: AircraftWingSpec): SparDesignParams {
  return {
    sparCount: ac.defaultStructure.intermediateSparEnabled ? 3 : 2,
    frontSparChordFrac: ac.defaultStructure.frontSparChordFrac,
    rearSparChordFrac: ac.defaultStructure.rearSparChordFrac,
    intermediateSparChordFrac: ac.defaultStructure.intermediateSparChordFrac,
    intermediateSparSpanEndEta: 0.65,
    profile: ac.defaultStructure.sparProfile,
    webHeightScale: ac.defaultStructure.sparWebHeightScale,
    webThicknessMm: ac.defaultStructure.sparWebThicknessMm,
    upperCapWidthMm: ac.defaultStructure.upperCapWidthMm,
    upperCapThicknessMm: ac.defaultStructure.upperCapThicknessMm,
    lowerCapWidthMm: ac.defaultStructure.lowerCapWidthMm,
    lowerCapThicknessMm: ac.defaultStructure.lowerCapThicknessMm,
    capSpanwiseTaperRatio: 0.55,
    includeReinforcementGussets: true,
    materialId: ac.defaultMaterials.spars,
    upperCapMaterialId: ac.defaultMaterials.upperSkin,
    lowerCapMaterialId: ac.defaultMaterials.lowerSkin,
  };
}

export function buildDefaultRibParams(ac: AircraftWingSpec): RibDesignParams {
  const semiSpan = ac.wingspanM.value / 2;
  const startEta = Math.min(0.18, (ac.fuselageHalfWidthM.value * 0.65) / semiSpan);
  const count = ac.defaultStructure.ribCount;
  const etas = Array.from({ length: count }, (_, i) =>
    Number((startEta + (0.985 - startEta) * (i / Math.max(1, count - 1))).toFixed(3))
  );

  return {
    generationMode: 'count',
    ribCount: count,
    ribSpacingM: Number(((semiSpan * (0.985 - startEta)) / Math.max(1, count - 1)).toFixed(2)),
    userDefinedEtas: etas,
    ribThicknessMm: ac.defaultStructure.ribThicknessMm,
    ribHeightScale: 0.9,
    ribProfile: 'lightened-truss',
    cutoutHoleCount: 3,
    cutoutDiameterScale: 0.9,
    materialId: ac.defaultMaterials.ribs,
  };
}

export function buildDefaultSkinStringerParams(ac: AircraftWingSpec): SkinStringerParams {
  return {
    upperSkinThicknessMm: ac.defaultStructure.upperSkinThicknessMm,
    lowerSkinThicknessMm: ac.defaultStructure.lowerSkinThicknessMm,
    leadingEdgeSkinThicknessMm: Number((ac.defaultStructure.upperSkinThicknessMm * 0.65).toFixed(1)),
    trailingEdgeSkinThicknessMm: Number((ac.defaultStructure.lowerSkinThicknessMm * 0.55).toFixed(1)),
    stringerCount: ac.defaultStructure.stringerCount,
    stringerSpacingFrac: 0.96,
    stringerHeightMm: 45,
    stringerThicknessMm: 3.2,
    stringerStartEta: 0.04,
    stringerEndEta: 0.96,
    stringerProfile: 'z-section',
    upperSkinMaterialId: ac.defaultMaterials.upperSkin,
    lowerSkinMaterialId: ac.defaultMaterials.lowerSkin,
    stringerMaterialId: ac.defaultMaterials.stringers,
    stringerColorHex: '#94a3b8',
  };
}

export function buildDefaultExplodeOffsets(): IndividualExplodeOffsets {
  return {
    'upper-skin': 1.0,
    'lower-skin': 1.0,
    'leading-edge': 1.0,
    'trailing-edge': 1.0,
    'front-spar': 1.0,
    'rear-spar': 1.0,
    'mid-spar': 1.0,
    'spar-caps': 1.0,
    ribs: 0.0,
    stringers: 1.0,
    winglet: 1.0,
  };
}

export function getInitialBoeing737Phase1State() {
  const ac = getAircraftById('b737-800');
  return {
    aircraft: ac,
    geometry: buildDefaultGeometry(ac),
    spar: buildDefaultSparParams(ac),
    rib: buildDefaultRibParams(ac),
    skinStringer: buildDefaultSkinStringerParams(ac),
    explodeOffsets: buildDefaultExplodeOffsets(),
  };
}
