export type UnitSystem = 'SI' | 'IMPERIAL';

export type DataProvenance = 'published' | 'estimated' | 'assumed';

export type SparProfileType = 'i-beam' | 'c-channel' | 'hat-section' | 'box-beam' | 'built-up';

export type StringerProfileType = 'z-section' | 'hat-section' | 'blade' | 'l-section';

export type RibProfileType = 'solid-web' | 'lightened-truss' | 'c-flanged';

export type RibGenerationMode = 'count' | 'spacing' | 'user-defined';

export type WingtipType =
  | 'blended-winglet'
  | 'raked-wingtip'
  | 'sharklet'
  | 'wingtip-fence'
  | 'split-scimitar';

export type RenderingMode =
  | 'complete'
  | 'external'
  | 'internal'
  | 'transparent-external'
  | 'wireframe'
  | 'solid-shaded'
  | 'solid-edges'
  | 'exploded'
  | 'cross-section';

export type CameraPreset =
  | 'iso'
  | 'top'
  | 'bottom'
  | 'front'
  | 'rear'
  | 'side'
  | 'fit'
  | 'reset';

export type MaterialId =
  | 'al-2024-t3'
  | 'al-2024-t351'
  | 'al-7075-t6'
  | 'al-7050-t7451'
  | 'ti-6al-4v'
  | 'cfrp-ud'
  | 'gfrp-quasi';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  category: 'Aluminum Alloy' | 'Titanium Alloy' | 'Composite Laminate';
  densityKgM3: number;
  elasticModulusGPa: number;
  shearModulusGPa: number;
  modulusNote?: string;
  description: string;
  colorHex: string;
}

export interface ProvenancedValue<T> {
  value: T;
  provenance: DataProvenance;
  note?: string;
}

export interface EngineMountSpec {
  countPerWing: number;
  spanwiseFraction: number[];
  massPerEngineKg: number;
  provenance: DataProvenance;
}

export interface AircraftWingSpec {
  id: string;
  manufacturer: string;
  designation: string;
  family: string;
  entryIntoService: number;
  wingspanM: ProvenancedValue<number>;
  fuselageHalfWidthM: ProvenancedValue<number>;
  wingAreaM2: ProvenancedValue<number>;
  aspectRatio: ProvenancedValue<number>;
  meanAerodynamicChordM: ProvenancedValue<number>;
  rootChordM: ProvenancedValue<number>;
  tipChordM: ProvenancedValue<number>;
  quarterChordSweepDeg: ProvenancedValue<number>;
  dihedralDeg: ProvenancedValue<number>;
  taperRatio: ProvenancedValue<number>;
  thicknessToChordRoot: ProvenancedValue<number>;
  thicknessToChordTip: ProvenancedValue<number>;
  twistTipDeg: ProvenancedValue<number>;
  mainSparCount: ProvenancedValue<number>;
  wingtipType: WingtipType;
  structuralConfig: string;
  materialSummary: string;
  operatingEmptyWeightKg: ProvenancedValue<number>;
  maxTakeoffWeightKg: ProvenancedValue<number>;
  maxFuelCapacityKg: ProvenancedValue<number>;
  cruiseSpeedMs: ProvenancedValue<number>;
  engines: EngineMountSpec;
  defaultMaterials: {
    spars: MaterialId;
    ribs: MaterialId;
    upperSkin: MaterialId;
    lowerSkin: MaterialId;
    stringers: MaterialId;
  };
  defaultStructure: {
    frontSparChordFrac: number;
    rearSparChordFrac: number;
    intermediateSparEnabled: boolean;
    intermediateSparChordFrac: number;
    sparWebHeightScale: number;
    sparWebThicknessMm: number;
    upperCapWidthMm: number;
    upperCapThicknessMm: number;
    lowerCapWidthMm: number;
    lowerCapThicknessMm: number;
    sparProfile: SparProfileType;
    ribCount: number;
    ribThicknessMm: number;
    upperSkinThicknessMm: number;
    lowerSkinThicknessMm: number;
    stringerCount: number;
  };
}

export interface WingGeometryParams {
  wingspanM: number;
  fuselageHalfWidthM: number;
  wingAreaM2: number;
  rootChordM: number;
  tipChordM: number;
  sweepDeg: number;
  dihedralDeg: number;
  thicknessToChordRoot: number;
  thicknessToChordTip: number;
  twistTipDeg: number;
  wingletHeightM: number;
  wingletCantDeg: number;
  wingletSweepDeg: number;
}

export interface SparDesignParams {
  sparCount: 2 | 3;
  frontSparChordFrac: number;
  rearSparChordFrac: number;
  intermediateSparChordFrac: number;
  intermediateSparSpanEndEta: number;
  profile: SparProfileType;
  webHeightScale: number; // fraction of local airfoil depth inside wing box
  webThicknessMm: number;
  upperCapWidthMm: number;
  upperCapThicknessMm: number;
  lowerCapWidthMm: number;
  lowerCapThicknessMm: number;
  capSpanwiseTaperRatio: number; // tip cap width/thickness scale relative to root (e.g. 0.55)
  includeReinforcementGussets: boolean;
  materialId: MaterialId;
  upperCapMaterialId: MaterialId;
  lowerCapMaterialId: MaterialId;
}

export interface RibDesignParams {
  generationMode: RibGenerationMode;
  ribCount: number;
  ribSpacingM: number;
  userDefinedEtas: number[];
  ribThicknessMm: number;
  ribHeightScale: number;
  ribProfile: RibProfileType;
  cutoutHoleCount: number;
  cutoutDiameterScale: number;
  materialId: MaterialId;
}

export interface SkinStringerParams {
  upperSkinThicknessMm: number;
  lowerSkinThicknessMm: number;
  leadingEdgeSkinThicknessMm: number;
  trailingEdgeSkinThicknessMm: number;
  stringerCount: number; // total across upper + lower
  stringerSpacingFrac: number; // pitch uniformity / distribution factor across wing box
  stringerHeightMm: number;
  stringerThicknessMm: number;
  stringerStartEta: number;
  stringerEndEta: number;
  stringerProfile: StringerProfileType;
  upperSkinMaterialId: MaterialId;
  lowerSkinMaterialId: MaterialId;
  stringerMaterialId: MaterialId;
  stringerColorHex: string;
}

export type ExplodeGroupKey =
  | 'upper-skin'
  | 'lower-skin'
  | 'leading-edge'
  | 'trailing-edge'
  | 'front-spar'
  | 'rear-spar'
  | 'mid-spar'
  | 'spar-caps'
  | 'ribs'
  | 'stringers'
  | 'winglet';

export type IndividualExplodeOffsets = Record<ExplodeGroupKey, number>;

export type DirtyGroupKey =
  | 'skins'
  | 'spars'
  | 'ribs'
  | 'stringers'
  | 'winglet'
  | 'fuselage';

export interface StructuralComponentMetadata {
  id: string;
  parentId: string | null;
  name: string;
  componentType:
    | 'assembly'
    | 'sub-assembly'
    | 'spar-web'
    | 'spar-cap'
    | 'reinforcement'
    | 'rib'
    | 'skin'
    | 'stringer'
    | 'winglet'
    | 'carry-through';
  category: 'aerodynamic' | 'primary-structure' | 'secondary-structure';
  geometricDefinition: {
    profile: string;
    chordFracStart?: number;
    chordFracEnd?: number;
    chordFrac?: number;
    surface?: 'upper' | 'lower' | 'full';
    cutoutCount?: number;
  };
  position: {
    xM: number;
    yM: number;
    zM: number;
  };
  orientationDeg: {
    sweepDeg: number;
    dihedralDeg: number;
    twistDeg: number;
  };
  dimensions: {
    lengthM?: number;
    heightM?: number;
    widthM?: number;
    chordM?: number;
    thicknessMm?: number;
    boxWidthM?: number;
    holeDiameterM?: number;
  };
  materialRef: MaterialId;
  colorHex: string;
  thicknessMm: number | null;
  spanwiseLocation: {
    startEta: number;
    endEta: number;
    yStartM: number;
    yEndM: number;
  };
  visible: boolean;
  opacity: number;
  explodeGroup: ExplodeGroupKey | null;
  // Phase 2 integration hooks (no Phase 2 calculations performed here)
  futurePhase2Ready: {
    shellThicknessMm?: number;
    beamSectionType?: string;
    meshRegionTag: string;
    boundaryConditionTag?: string;
    loadApplicationRegionTag?: string;
  };
}

export interface ComponentOverride {
  customName?: string;
  visible?: boolean;
  opacity?: number;
  customColorHex?: string;
  materialRef?: MaterialId;
}

export interface TreeDisplayNode {
  id: string;
  parentId: string | null;
  childrenIds: string[];
  metadata: StructuralComponentMetadata;
}

export interface RibStationDescriptor {
  ribIndex: number;
  id: string;
  eta: number;
  yM: number;
  xSpanM: number;
  yVerticalM: number;
  zLeadingEdgeM: number;
  chordM: number;
  airfoilDepthM: number;
  wingBoxWidthM: number;
  frontSparHeightM: number;
  rearSparHeightM: number;
  thicknessMm: number;
  cutoutCount: number;
  cutoutDiameterM: number;
}

export interface CrossSectionGeometryData {
  eta: number;
  yM: number;
  localChordM: number;
  localThicknessM: number;
  thicknessToChordPct: number;
  twistDeg: number;
  wingBoxWidthM: number;
  frontSparPosM: number;
  rearSparPosM: number;
  frontSparChordFrac: number;
  rearSparChordFrac: number;
  intermediateSparChordFrac: number | null;
  frontSparHeightM: number;
  rearSparHeightM: number;
  wingBoxHeightCenterM: number;
  upperSkinThicknessMm: number;
  lowerSkinThicknessMm: number;
  sparWebThicknessMm: number;
  upperCapWidthMm: number;
  upperCapThicknessMm: number;
  lowerCapWidthMm: number;
  lowerCapThicknessMm: number;
  stringerHeightMm: number;
  stringerThicknessMm: number;
  stringerProfile: StringerProfileType;
  upperStringerPositionsXc: number[];
  lowerStringerPositionsXc: number[];
  nearestRib: RibStationDescriptor | null;
  intersectsRib: boolean;
  airfoilProfile: Array<{
    xc: number;
    zM: number;
    yUpperM: number;
    yLowerM: number;
  }>;
}

export interface WingGeometryModel {
  semiSpanM: number;
  exposedSemiSpanM: number;
  taperRatio: number;
  aspectRatio: number;
  meanAerodynamicChordM: number;
  rootPositionM: { x: number; y: number; z: number };
  tipPositionM: { x: number; y: number; z: number };
  ribs: RibStationDescriptor[];
  components: Record<string, StructuralComponentMetadata>;
  rootIds: string[];
  childrenMap: Record<string, string[]>;
  orderedComponentIds: string[];
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'pass';
  category:
    | 'Spars'
    | 'Ribs'
    | 'Skins & Boundaries'
    | 'Stringers'
    | 'Overlaps'
    | 'Manifold & Continuity';
  title: string;
  message: string;
  affectedComponentIds: string[];
}

export interface ParametricWingConfig {
  aircraftId: string;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  overrides: Record<string, ComponentOverride>;
}
