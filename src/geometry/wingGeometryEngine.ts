import { MATERIALS_DATABASE } from '../data/materialsDatabase';
import {
  AircraftWingSpec,
  ComponentOverride,
  DirtyGroupKey,
  RibDesignParams,
  RibStationDescriptor,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryModel,
  WingGeometryParams,
} from '../types/engineering';
import {
  computeMeanAerodynamicChord,
  evaluateSupercriticalAirfoil,
  getWingStationFrame,
} from './airfoilGenerator';

/**
 * Computes spanwise normalized stations eta in [0, 1] for wing ribs from
 * count, spacing, or user-defined station locations.
 */
export function computeRibSpanEtas(
  semiSpanM: number,
  fuselageHalfWidthM: number,
  rib: RibDesignParams
): number[] {
  const safeSemi = Math.max(1.0, semiSpanM);
  const startEta = Math.min(0.18, (fuselageHalfWidthM * 0.65) / safeSemi);
  const endEta = 0.985;

  if (rib.generationMode === 'user-defined' && rib.userDefinedEtas.length > 0) {
    const cleaned = Array.from(
      new Set(
        rib.userDefinedEtas
          .filter((e) => Number.isFinite(e))
          .map((e) => Math.max(0.0, Math.min(1.0, Number(e.toFixed(4)))))
      )
    ).sort((a, b) => a - b);
    if (cleaned.length > 0) return cleaned;
  }

  if (rib.generationMode === 'spacing') {
    const stepM = Math.max(0.15, rib.ribSpacingM);
    const etas: number[] = [];
    let y = startEta * safeSemi;
    const maxY = endEta * safeSemi;
    let guard = 0;
    while (y <= maxY + 1e-4 && guard < 120) {
      etas.push(Math.min(1, y / safeSemi));
      y += stepM;
      guard++;
    }
    if (etas.length === 0) etas.push(startEta, endEta);
    return etas;
  }

  const count = Math.max(2, Math.min(80, Math.round(rib.ribCount)));
  const etas: number[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    etas.push(startEta + (endEta - startEta) * frac);
  }
  return etas;
}

/**
 * Computes individual stringer normalized chord positions across the wing box [xcFront, xcRear].
 */
export function computeStringerChordPositions(
  xcFront: number,
  xcRear: number,
  countPerSurface: number,
  spacingFactor: number
): number[] {
  const n = Math.max(1, countPerSurface);
  const margin = Math.max(0.02, (xcRear - xcFront) * 0.06);
  const lo = xcFront + margin;
  const hi = xcRear - margin;
  if (hi <= lo) return [(xcFront + xcRear) / 2];

  const span = hi - lo;
  // spacingFactor in [0.5, 1.5] compresses toward center (1.0 = uniform)
  const effectiveSpan = span * Math.max(0.45, Math.min(1.0, spacingFactor));
  const center = (lo + hi) / 2;
  const start = center - effectiveSpan / 2;

  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    out.push(start + effectiveSpan * t);
  }
  return out;
}

/**
 * Dependency-aware change detector: returns only the 3D scene groups that need rebuilding
 * when parametric configuration fields change.
 */
export function computeDirtyGeometryGroups(
  prev: {
    aircraftId: string;
    geometry: WingGeometryParams;
    spar: SparDesignParams;
    rib: RibDesignParams;
    skinStringer: SkinStringerParams;
  } | null,
  next: {
    aircraftId: string;
    geometry: WingGeometryParams;
    spar: SparDesignParams;
    rib: RibDesignParams;
    skinStringer: SkinStringerParams;
  }
): Set<DirtyGroupKey> {
  const all = new Set<DirtyGroupKey>([
    'skins',
    'spars',
    'ribs',
    'stringers',
    'winglet',
    'fuselage',
  ]);
  if (!prev || prev.aircraftId !== next.aircraftId) return all;

  // Global planform changes affect all structural assemblies
  if (JSON.stringify(prev.geometry) !== JSON.stringify(next.geometry)) {
    return all;
  }

  const dirty = new Set<DirtyGroupKey>();

  // Spar position changes affect wing box skins, spars, ribs, and stringer bounds
  if (
    prev.spar.frontSparChordFrac !== next.spar.frontSparChordFrac ||
    prev.spar.rearSparChordFrac !== next.spar.rearSparChordFrac
  ) {
    dirty.add('spars');
    dirty.add('ribs');
    dirty.add('skins');
    dirty.add('stringers');
  } else if (JSON.stringify(prev.spar) !== JSON.stringify(next.spar)) {
    dirty.add('spars');
  }

  if (JSON.stringify(prev.rib) !== JSON.stringify(next.rib)) {
    dirty.add('ribs');
    if (next.spar.includeReinforcementGussets) {
      dirty.add('spars');
    }
  }

  if (
    prev.skinStringer.upperSkinThicknessMm !== next.skinStringer.upperSkinThicknessMm ||
    prev.skinStringer.lowerSkinThicknessMm !== next.skinStringer.lowerSkinThicknessMm ||
    prev.skinStringer.leadingEdgeSkinThicknessMm !==
      next.skinStringer.leadingEdgeSkinThicknessMm ||
    prev.skinStringer.trailingEdgeSkinThicknessMm !==
      next.skinStringer.trailingEdgeSkinThicknessMm ||
    prev.skinStringer.upperSkinMaterialId !== next.skinStringer.upperSkinMaterialId ||
    prev.skinStringer.lowerSkinMaterialId !== next.skinStringer.lowerSkinMaterialId
  ) {
    dirty.add('skins');
  }

  if (
    prev.skinStringer.stringerCount !== next.skinStringer.stringerCount ||
    prev.skinStringer.stringerSpacingFrac !== next.skinStringer.stringerSpacingFrac ||
    prev.skinStringer.stringerHeightMm !== next.skinStringer.stringerHeightMm ||
    prev.skinStringer.stringerThicknessMm !== next.skinStringer.stringerThicknessMm ||
    prev.skinStringer.stringerStartEta !== next.skinStringer.stringerStartEta ||
    prev.skinStringer.stringerEndEta !== next.skinStringer.stringerEndEta ||
    prev.skinStringer.stringerProfile !== next.skinStringer.stringerProfile ||
    prev.skinStringer.stringerMaterialId !== next.skinStringer.stringerMaterialId ||
    prev.skinStringer.stringerColorHex !== next.skinStringer.stringerColorHex
  ) {
    dirty.add('stringers');
  }

  return dirty;
}

/**
 * Generates the complete Phase 1 Parametric Wing Geometry Model, hierarchical CAD component tree,
 * rib station descriptors, and Phase-2-ready structural metadata.
 */
export function buildWingGeometryModel(
  aircraft: AircraftWingSpec,
  geometry: WingGeometryParams,
  spar: SparDesignParams,
  rib: RibDesignParams,
  skinStringer: SkinStringerParams,
  overrides: Record<string, ComponentOverride> = {}
): WingGeometryModel {
  const semiSpanM = Math.max(1, geometry.wingspanM / 2);
  const exposedSemiSpanM = Math.max(0.5, semiSpanM - geometry.fuselageHalfWidthM);
  const taperRatio = geometry.tipChordM / Math.max(0.1, geometry.rootChordM);
  const aspectRatio =
    (geometry.wingspanM * geometry.wingspanM) / Math.max(1, geometry.wingAreaM2);
  const meanAerodynamicChordM = computeMeanAerodynamicChord(
    geometry.rootChordM,
    geometry.tipChordM
  );

  const rootFrame = getWingStationFrame(0, semiSpanM, geometry);
  const tipFrame = getWingStationFrame(semiSpanM, semiSpanM, geometry);

  const xcFront = Math.min(spar.frontSparChordFrac, spar.rearSparChordFrac);
  const xcRear = Math.max(spar.frontSparChordFrac, spar.rearSparChordFrac);

  const ribEtas = computeRibSpanEtas(semiSpanM, geometry.fuselageHalfWidthM, rib);
  const ribs: RibStationDescriptor[] = ribEtas.map((eta, idx) => {
    const yM = eta * semiSpanM;
    const frame = getWingStationFrame(yM, semiSpanM, geometry);
    const afFront = evaluateSupercriticalAirfoil(xcFront, frame.thicknessToChord);
    const afRear = evaluateSupercriticalAirfoil(xcRear, frame.thicknessToChord);
    const boxWidth = Math.max(0.05, (xcRear - xcFront) * frame.chordM);
    const hFront = (afFront.yUpper - afFront.yLower) * frame.chordM * spar.webHeightScale;
    const hRear = (afRear.yUpper - afRear.yLower) * frame.chordM * spar.webHeightScale;
    const holeDia =
      rib.ribProfile === 'lightened-truss'
        ? 2 * Math.min(frame.thicknessM * 0.24 * rib.cutoutDiameterScale, boxWidth * 0.085)
        : 0;

    return {
      ribIndex: idx + 1,
      id: `rib-${String(idx + 1).padStart(3, '0')}`,
      eta,
      yM,
      xSpanM: frame.xSpan,
      yVerticalM: frame.yVertical,
      zLeadingEdgeM: frame.zLeadingEdge,
      chordM: frame.chordM,
      airfoilDepthM: frame.thicknessM,
      wingBoxWidthM: boxWidth,
      frontSparHeightM: hFront,
      rearSparHeightM: hRear,
      thicknessMm: rib.ribThicknessMm,
      cutoutCount: rib.ribProfile === 'lightened-truss' ? rib.cutoutHoleCount : 0,
      cutoutDiameterM: Math.max(0, holeDia),
    };
  });

  // Build hierarchical CAD components dictionary
  const components: Record<string, StructuralComponentMetadata> = {};
  const childrenMap: Record<string, string[]> = {};
  const orderedComponentIds: string[] = [];

  const register = (meta: StructuralComponentMetadata) => {
    const ov = overrides[meta.id];
    const resolved: StructuralComponentMetadata = {
      ...meta,
      name: ov?.customName?.trim() ? ov.customName : meta.name,
      visible: ov?.visible !== undefined ? ov.visible : meta.visible,
      opacity: ov?.opacity !== undefined ? ov.opacity : meta.opacity,
      colorHex: ov?.customColorHex ?? meta.colorHex,
      materialRef: ov?.materialRef ?? meta.materialRef,
    };
    components[resolved.id] = resolved;
    orderedComponentIds.push(resolved.id);
    if (!childrenMap[resolved.id]) childrenMap[resolved.id] = [];
    if (resolved.parentId) {
      if (!childrenMap[resolved.parentId]) childrenMap[resolved.parentId] = [];
      childrenMap[resolved.parentId].push(resolved.id);
    }
  };

  const orientBase = {
    sweepDeg: geometry.sweepDeg,
    dihedralDeg: geometry.dihedralDeg,
    twistDeg: geometry.twistTipDeg,
  };

  // Top-level assembly
  register({
    id: 'aircraft-wing',
    parentId: null,
    name: `${aircraft.designation} Wing Assembly`,
    componentType: 'assembly',
    category: 'primary-structure',
    geometricDefinition: { profile: 'supercritical-swept-wing' },
    position: { xM: 0, yM: 0, zM: 0 },
    orientationDeg: orientBase,
    dimensions: { lengthM: semiSpanM, chordM: geometry.rootChordM },
    materialRef: spar.materialId,
    colorHex: '#94a3b8',
    thicknessMm: null,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: null,
    futurePhase2Ready: { meshRegionTag: 'WING_ROOT_ASSEMBLY', boundaryConditionTag: 'CANTILEVER_ROOT' },
  });

  // Wing Box sub-assembly
  register({
    id: 'wing-box',
    parentId: 'aircraft-wing',
    name: 'Wing Box',
    componentType: 'sub-assembly',
    category: 'primary-structure',
    geometricDefinition: {
      profile: 'two-spar-torsion-box',
      chordFracStart: xcFront,
      chordFracEnd: xcRear,
    },
    position: { xM: 0, yM: 0, zM: xcFront * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM,
      boxWidthM: (xcRear - xcFront) * geometry.rootChordM,
    },
    materialRef: spar.materialId,
    colorHex: '#cbd5e1',
    thicknessMm: null,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: null,
    futurePhase2Ready: { meshRegionTag: 'PRIMARY_WING_BOX', loadApplicationRegionTag: 'PRESSURE_BOX' },
  });

  const sparMatColor = MATERIALS_DATABASE[spar.materialId].colorHex;
  const upperCapMatColor = MATERIALS_DATABASE[spar.upperCapMaterialId].colorHex;
  const lowerCapMatColor = MATERIALS_DATABASE[spar.lowerCapMaterialId].colorHex;

  const registerSparTree = (
    sparId: string,
    label: string,
    chordFrac: number,
    endEta: number,
    explodeGroup: 'front-spar' | 'rear-spar' | 'mid-spar'
  ) => {
    const afRoot = evaluateSupercriticalAirfoil(chordFrac, geometry.thicknessToChordRoot);
    const rootDepthM = (afRoot.yUpper - afRoot.yLower) * geometry.rootChordM * spar.webHeightScale;

    register({
      id: sparId,
      parentId: 'wing-box',
      name: label,
      componentType: 'sub-assembly',
      category: 'primary-structure',
      geometricDefinition: { profile: spar.profile, chordFrac },
      position: { xM: 0, yM: 0, zM: chordFrac * geometry.rootChordM },
      orientationDeg: orientBase,
      dimensions: {
        lengthM: semiSpanM * endEta,
        heightM: rootDepthM,
        thicknessMm: spar.webThicknessMm,
      },
      materialRef: spar.materialId,
      colorHex: sparMatColor,
      thicknessMm: spar.webThicknessMm,
      spanwiseLocation: { startEta: 0, endEta, yStartM: 0, yEndM: semiSpanM * endEta },
      visible: true,
      opacity: 1,
      explodeGroup,
      futurePhase2Ready: {
        beamSectionType: spar.profile,
        meshRegionTag: `${sparId.toUpperCase()}_BEAM`,
      },
    });

    register({
      id: `${sparId}-web`,
      parentId: sparId,
      name: 'Spar Web',
      componentType: 'spar-web',
      category: 'primary-structure',
      geometricDefinition: { profile: spar.profile, chordFrac },
      position: { xM: 0, yM: 0, zM: chordFrac * geometry.rootChordM },
      orientationDeg: orientBase,
      dimensions: {
        lengthM: semiSpanM * endEta,
        heightM: rootDepthM,
        thicknessMm: spar.webThicknessMm,
      },
      materialRef: spar.materialId,
      colorHex: sparMatColor,
      thicknessMm: spar.webThicknessMm,
      spanwiseLocation: { startEta: 0, endEta, yStartM: 0, yEndM: semiSpanM * endEta },
      visible: true,
      opacity: 1,
      explodeGroup,
      futurePhase2Ready: {
        shellThicknessMm: spar.webThicknessMm,
        meshRegionTag: `${sparId.toUpperCase()}_WEB_SHELL`,
      },
    });

    register({
      id: `${sparId}-upper-cap`,
      parentId: sparId,
      name: 'Upper Cap',
      componentType: 'spar-cap',
      category: 'primary-structure',
      geometricDefinition: { profile: 'flange-cap', chordFrac, surface: 'upper' },
      position: { xM: 0, yM: rootDepthM / 2, zM: chordFrac * geometry.rootChordM },
      orientationDeg: orientBase,
      dimensions: {
        lengthM: semiSpanM * endEta,
        widthM: spar.upperCapWidthMm / 1000,
        thicknessMm: spar.upperCapThicknessMm,
      },
      materialRef: spar.upperCapMaterialId,
      colorHex: upperCapMatColor,
      thicknessMm: spar.upperCapThicknessMm,
      spanwiseLocation: { startEta: 0, endEta, yStartM: 0, yEndM: semiSpanM * endEta },
      visible: true,
      opacity: 1,
      explodeGroup: 'spar-caps',
      futurePhase2Ready: {
        beamSectionType: 'RECTANGULAR_CAP',
        meshRegionTag: `${sparId.toUpperCase()}_UPPER_CAP`,
      },
    });

    register({
      id: `${sparId}-lower-cap`,
      parentId: sparId,
      name: 'Lower Cap',
      componentType: 'spar-cap',
      category: 'primary-structure',
      geometricDefinition: { profile: 'flange-cap', chordFrac, surface: 'lower' },
      position: { xM: 0, yM: -rootDepthM / 2, zM: chordFrac * geometry.rootChordM },
      orientationDeg: orientBase,
      dimensions: {
        lengthM: semiSpanM * endEta,
        widthM: spar.lowerCapWidthMm / 1000,
        thicknessMm: spar.lowerCapThicknessMm,
      },
      materialRef: spar.lowerCapMaterialId,
      colorHex: lowerCapMatColor,
      thicknessMm: spar.lowerCapThicknessMm,
      spanwiseLocation: { startEta: 0, endEta, yStartM: 0, yEndM: semiSpanM * endEta },
      visible: true,
      opacity: 1,
      explodeGroup: 'spar-caps',
      futurePhase2Ready: {
        beamSectionType: 'RECTANGULAR_CAP',
        meshRegionTag: `${sparId.toUpperCase()}_LOWER_CAP`,
      },
    });
  };

  registerSparTree('front-spar', 'Front Spar', xcFront, 0.99, 'front-spar');
  registerSparTree('rear-spar', 'Rear Spar', xcRear, 0.99, 'rear-spar');
  if (spar.sparCount === 3) {
    registerSparTree(
      'mid-spar',
      'Intermediate Spar',
      spar.intermediateSparChordFrac,
      spar.intermediateSparSpanEndEta,
      'mid-spar'
    );
  }

  // Wing Ribs sub-assembly + individual Rib 001..N nodes
  const ribMatColor = MATERIALS_DATABASE[rib.materialId].colorHex;
  register({
    id: 'ribs',
    parentId: 'wing-box',
    name: `Wing Ribs (${ribs.length})`,
    componentType: 'sub-assembly',
    category: 'primary-structure',
    geometricDefinition: {
      profile: rib.ribProfile,
      chordFracStart: xcFront,
      chordFracEnd: xcRear,
      cutoutCount: rib.cutoutHoleCount,
    },
    position: { xM: 0, yM: 0, zM: xcFront * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: { thicknessMm: rib.ribThicknessMm },
    materialRef: rib.materialId,
    colorHex: ribMatColor,
    thicknessMm: rib.ribThicknessMm,
    spanwiseLocation: {
      startEta: ribs[0]?.eta ?? 0,
      endEta: ribs[ribs.length - 1]?.eta ?? 1,
      yStartM: ribs[0]?.yM ?? 0,
      yEndM: ribs[ribs.length - 1]?.yM ?? semiSpanM,
    },
    visible: true,
    opacity: 1,
    explodeGroup: 'ribs',
    futurePhase2Ready: {
      shellThicknessMm: rib.ribThicknessMm,
      meshRegionTag: 'WING_RIBS_GROUP',
    },
  });

  for (const r of ribs) {
    register({
      id: r.id,
      parentId: 'ribs',
      name: `Rib ${String(r.ribIndex).padStart(3, '0')}`,
      componentType: 'rib',
      category: 'primary-structure',
      geometricDefinition: {
        profile: rib.ribProfile,
        chordFracStart: xcFront,
        chordFracEnd: xcRear,
        cutoutCount: r.cutoutCount,
      },
      position: { xM: r.xSpanM, yM: r.yVerticalM, zM: r.zLeadingEdgeM + xcFront * r.chordM },
      orientationDeg: orientBase,
      dimensions: {
        chordM: r.chordM,
        boxWidthM: r.wingBoxWidthM,
        heightM: (r.frontSparHeightM + r.rearSparHeightM) / 2,
        thicknessMm: r.thicknessMm,
        holeDiameterM: r.cutoutDiameterM,
      },
      materialRef: rib.materialId,
      colorHex: '#38bdf8',
      thicknessMm: r.thicknessMm,
      spanwiseLocation: { startEta: r.eta, endEta: r.eta, yStartM: r.yM, yEndM: r.yM },
      visible: true,
      opacity: 1,
      explodeGroup: 'ribs',
      futurePhase2Ready: {
        shellThicknessMm: r.thicknessMm,
        meshRegionTag: `RIB_${String(r.ribIndex).padStart(3, '0')}`,
      },
    });
  }

  // Upper & Lower Skins (separate structural components inside Wing Box)
  register({
    id: 'upper-skin',
    parentId: 'wing-box',
    name: 'Upper Skin',
    componentType: 'skin',
    category: 'aerodynamic',
    geometricDefinition: {
      profile: 'supercritical-panel',
      chordFracStart: xcFront,
      chordFracEnd: xcRear,
      surface: 'upper',
    },
    position: { xM: 0, yM: (geometry.rootChordM * geometry.thicknessToChordRoot) / 2, zM: xcFront * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM,
      boxWidthM: (xcRear - xcFront) * geometry.rootChordM,
      thicknessMm: skinStringer.upperSkinThicknessMm,
    },
    materialRef: skinStringer.upperSkinMaterialId,
    colorHex: MATERIALS_DATABASE[skinStringer.upperSkinMaterialId].colorHex,
    thicknessMm: skinStringer.upperSkinThicknessMm,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: 'upper-skin',
    futurePhase2Ready: {
      shellThicknessMm: skinStringer.upperSkinThicknessMm,
      meshRegionTag: 'UPPER_WING_SKIN',
      loadApplicationRegionTag: 'UPPER_AERO_PRESSURE',
    },
  });

  register({
    id: 'lower-skin',
    parentId: 'wing-box',
    name: 'Lower Skin',
    componentType: 'skin',
    category: 'aerodynamic',
    geometricDefinition: {
      profile: 'supercritical-panel',
      chordFracStart: xcFront,
      chordFracEnd: xcRear,
      surface: 'lower',
    },
    position: { xM: 0, yM: -(geometry.rootChordM * geometry.thicknessToChordRoot) / 2, zM: xcFront * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM,
      boxWidthM: (xcRear - xcFront) * geometry.rootChordM,
      thicknessMm: skinStringer.lowerSkinThicknessMm,
    },
    materialRef: skinStringer.lowerSkinMaterialId,
    colorHex: MATERIALS_DATABASE[skinStringer.lowerSkinMaterialId].colorHex,
    thicknessMm: skinStringer.lowerSkinThicknessMm,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: 'lower-skin',
    futurePhase2Ready: {
      shellThicknessMm: skinStringer.lowerSkinThicknessMm,
      meshRegionTag: 'LOWER_WING_SKIN',
      loadApplicationRegionTag: 'LOWER_AERO_PRESSURE',
    },
  });

  // Stringers sub-assembly + individual Upper & Lower Stringers
  const nPerSurface = Math.max(1, Math.floor(skinStringer.stringerCount / 2));
  const stringerXcs = computeStringerChordPositions(
    xcFront,
    xcRear,
    nPerSurface,
    skinStringer.stringerSpacingFrac
  );

  register({
    id: 'stringers',
    parentId: 'wing-box',
    name: `Stringers (${stringerXcs.length * 2})`,
    componentType: 'sub-assembly',
    category: 'secondary-structure',
    geometricDefinition: { profile: skinStringer.stringerProfile },
    position: { xM: 0, yM: 0, zM: xcFront * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM * (skinStringer.stringerEndEta - skinStringer.stringerStartEta),
      heightM: skinStringer.stringerHeightMm / 1000,
      thicknessMm: skinStringer.stringerThicknessMm,
    },
    materialRef: skinStringer.stringerMaterialId,
    colorHex: skinStringer.stringerColorHex,
    thicknessMm: skinStringer.stringerThicknessMm,
    spanwiseLocation: {
      startEta: skinStringer.stringerStartEta,
      endEta: skinStringer.stringerEndEta,
      yStartM: semiSpanM * skinStringer.stringerStartEta,
      yEndM: semiSpanM * skinStringer.stringerEndEta,
    },
    visible: true,
    opacity: 1,
    explodeGroup: 'stringers',
    futurePhase2Ready: {
      beamSectionType: skinStringer.stringerProfile,
      meshRegionTag: 'STRINGERS_GROUP',
    },
  });

  for (const surface of ['upper', 'lower'] as const) {
    stringerXcs.forEach((xc, idx) => {
      const sId = `${surface}-stringer-${String(idx + 1).padStart(2, '0')}`;
      const afRoot = evaluateSupercriticalAirfoil(xc, geometry.thicknessToChordRoot);
      const ySurf = (surface === 'upper' ? afRoot.yUpper : afRoot.yLower) * geometry.rootChordM;
      register({
        id: sId,
        parentId: 'stringers',
        name: `${surface === 'upper' ? 'Upper' : 'Lower'} Stringer ${String(idx + 1).padStart(2, '0')}`,
        componentType: 'stringer',
        category: 'secondary-structure',
        geometricDefinition: {
          profile: skinStringer.stringerProfile,
          chordFrac: xc,
          surface,
        },
        position: {
          xM: semiSpanM * skinStringer.stringerStartEta,
          yM: ySurf,
          zM: xc * geometry.rootChordM,
        },
        orientationDeg: orientBase,
        dimensions: {
          lengthM: semiSpanM * (skinStringer.stringerEndEta - skinStringer.stringerStartEta),
          heightM: skinStringer.stringerHeightMm / 1000,
          thicknessMm: skinStringer.stringerThicknessMm,
        },
        materialRef: skinStringer.stringerMaterialId,
        colorHex: skinStringer.stringerColorHex,
        thicknessMm: skinStringer.stringerThicknessMm,
        spanwiseLocation: {
          startEta: skinStringer.stringerStartEta,
          endEta: skinStringer.stringerEndEta,
          yStartM: semiSpanM * skinStringer.stringerStartEta,
          yEndM: semiSpanM * skinStringer.stringerEndEta,
        },
        visible: true,
        opacity: 1,
        explodeGroup: 'stringers',
        futurePhase2Ready: {
          beamSectionType: skinStringer.stringerProfile,
          meshRegionTag: sId.toUpperCase(),
        },
      });
    });
  }

  // Leading Edge, Trailing Edge, Winglet, Fuselage Carry-Through
  register({
    id: 'leading-edge',
    parentId: 'aircraft-wing',
    name: 'Leading Edge',
    componentType: 'skin',
    category: 'aerodynamic',
    geometricDefinition: { profile: 'd-nose-slats', chordFracStart: 0, chordFracEnd: xcFront },
    position: { xM: 0, yM: 0, zM: 0 },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM,
      chordM: xcFront * geometry.rootChordM,
      thicknessMm: skinStringer.leadingEdgeSkinThicknessMm,
    },
    materialRef: skinStringer.upperSkinMaterialId,
    colorHex: '#cbd5e1',
    thicknessMm: skinStringer.leadingEdgeSkinThicknessMm,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: 'leading-edge',
    futurePhase2Ready: {
      shellThicknessMm: skinStringer.leadingEdgeSkinThicknessMm,
      meshRegionTag: 'LEADING_EDGE_SKIN',
    },
  });

  register({
    id: 'trailing-edge',
    parentId: 'aircraft-wing',
    name: 'Trailing Edge',
    componentType: 'skin',
    category: 'aerodynamic',
    geometricDefinition: { profile: 'flaps-aileron-panels', chordFracStart: xcRear, chordFracEnd: 1.0 },
    position: { xM: 0, yM: 0, zM: xcRear * geometry.rootChordM },
    orientationDeg: orientBase,
    dimensions: {
      lengthM: semiSpanM,
      chordM: (1 - xcRear) * geometry.rootChordM,
      thicknessMm: skinStringer.trailingEdgeSkinThicknessMm,
    },
    materialRef: skinStringer.lowerSkinMaterialId,
    colorHex: '#94a3b8',
    thicknessMm: skinStringer.trailingEdgeSkinThicknessMm,
    spanwiseLocation: { startEta: 0, endEta: 1, yStartM: 0, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: 'trailing-edge',
    futurePhase2Ready: {
      shellThicknessMm: skinStringer.trailingEdgeSkinThicknessMm,
      meshRegionTag: 'TRAILING_EDGE_STRUCT',
    },
  });

  register({
    id: 'winglet',
    parentId: 'aircraft-wing',
    name: 'Winglet',
    componentType: 'winglet',
    category: 'aerodynamic',
    geometricDefinition: { profile: aircraft.wingtipType },
    position: { xM: tipFrame.xSpan, yM: tipFrame.yVertical, zM: tipFrame.zLeadingEdge },
    orientationDeg: orientBase,
    dimensions: {
      heightM: geometry.wingletHeightM,
      chordM: geometry.tipChordM,
      thicknessMm: skinStringer.upperSkinThicknessMm,
    },
    materialRef: 'cfrp-ud',
    colorHex: '#0ea5e9',
    thicknessMm: skinStringer.upperSkinThicknessMm,
    spanwiseLocation: { startEta: 1, endEta: 1, yStartM: semiSpanM, yEndM: semiSpanM },
    visible: true,
    opacity: 1,
    explodeGroup: 'winglet',
    futurePhase2Ready: {
      shellThicknessMm: skinStringer.upperSkinThicknessMm,
      meshRegionTag: 'WINGLET_TIP_DEVICE',
    },
  });

  register({
    id: 'fuselage-root',
    parentId: 'aircraft-wing',
    name: 'Fuselage Root Junction',
    componentType: 'carry-through',
    category: 'secondary-structure',
    geometricDefinition: { profile: 'cylindrical-carry-through' },
    position: { xM: 0, yM: 0, zM: geometry.rootChordM * 0.45 },
    orientationDeg: orientBase,
    dimensions: {
      widthM: geometry.fuselageHalfWidthM,
      chordM: geometry.rootChordM,
    },
    materialRef: 'ti-6al-4v',
    colorHex: '#64748b',
    thicknessMm: null,
    spanwiseLocation: { startEta: 0, endEta: geometry.fuselageHalfWidthM / semiSpanM, yStartM: 0, yEndM: geometry.fuselageHalfWidthM },
    visible: true,
    opacity: 0.35,
    explodeGroup: null,
    futurePhase2Ready: {
      meshRegionTag: 'FUSELAGE_ROOT_BOUNDARY',
      boundaryConditionTag: 'FIXED_ROOT_CARRYTHROUGH',
    },
  });

  return {
    semiSpanM,
    exposedSemiSpanM,
    taperRatio,
    aspectRatio,
    meanAerodynamicChordM,
    rootPositionM: {
      x: rootFrame.xSpan,
      y: rootFrame.yVertical,
      z: rootFrame.zLeadingEdge,
    },
    tipPositionM: {
      x: tipFrame.xSpan,
      y: tipFrame.yVertical,
      z: tipFrame.zLeadingEdge,
    },
    ribs,
    components,
    rootIds: ['aircraft-wing'],
    childrenMap,
    orderedComponentIds,
  };
}
