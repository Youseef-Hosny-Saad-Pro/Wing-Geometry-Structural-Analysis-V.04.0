import { Point2D, PrincipalProperties, SectionComponentType, SectionPlaneMode } from './analysis';
import { MaterialId } from './engineering';

export type Phase3AnalysisStatus =
  | 'not-calculated'
  | 'calculating'
  | 'updated'
  | 'outdated'
  | 'calculation-failed'
  | 'invalid-structural-topology';

export type SectionTopologyClass =
  | 'open'
  | 'single-cell'
  | 'multi-cell'
  | 'mixed-open-closed';

export type LoadReferenceSystem = 'local-section' | 'global-wing';
export type LoadCaseSource = 'illustrative-preset' | 'user-defined';
export type TorqueOriginMode = 'shear-center' | 'centroid' | 'le-datum' | 'custom';
export type ShearModulusMode = 'from-components' | 'uniform-override';
export type TorqueSpanDistribution = 'uniform' | 'linear-tip-to-root';

export interface EngineeringLoadCase {
  id: string;
  name: string;
  description: string;
  source: LoadCaseSource;
  disclaimer?: string;
  referenceSystem: LoadReferenceSystem;
  /** Vertical shear Vy (+Y upward in local section), kN */
  verticalShearKN: number;
  /** Horizontal / chordwise shear Vz (+X aft toward trailing edge in local section), kN */
  horizontalShearKN: number;
  /** Bending moment Mx about local chordwise X axis, kN·m */
  bendingMomentMxKNm: number;
  /** Bending moment My about local vertical Y axis, kN·m */
  bendingMomentMyKNm: number;
  /** Applied external torque T (+CCW in local section (x, y) / nose-up twist), kN·m */
  appliedTorqueKNm: number;
  /** Reference point about which appliedTorqueKNm and shear forces act */
  torqueOriginMode: TorqueOriginMode;
  torqueOriginXM?: number;
  torqueOriginYM?: number;
  materialMode: ShearModulusMode;
  uniformShearModulusGPa: number;
  boundaryCondition: 'cantilever-root-fixed';
  /** Optional explicit span length override (m); defaults to wing semi-span */
  effectiveLengthM?: number;
  torqueDistribution: TorqueSpanDistribution;
}

export interface ResolvedSectionLoads {
  referenceSystem: LoadReferenceSystem;
  appliedPointDescription: string;
  appliedOriginXM: number;
  appliedOriginYM: number;
  /** Vertical shear force (+Y upward), N */
  vyN: number;
  /** Horizontal / chordwise shear force (+X aft), N */
  vzN: number;
  /** Pure couple / torque specified in load case, N·m */
  appliedTorqueNm: number;
  /** Equivalent total torque about the section shear center, N·m */
  torqueAboutShearCenterNm: number;
  /** Equivalent total torque about the section centroid, N·m */
  torqueAboutCentroidNm: number;
  mxNm: number;
  myNm: number;
  transformationNote: string;
}

export interface ShearWallDiscretizationPoint {
  sM: number;
  xM: number;
  yM: number;
  tx: number;
  ty: number;
  /** Open-path flexural shear flow qb(s), N/m */
  qOpenNm: number;
  /** Closed-cell redundant flexural flow q0_flex, N/m */
  qRedundantFlexNm: number;
  /** Total flexural shear flow (qb + q0_flex), N/m */
  qFlexuralNm: number;
  /** Pure Bredt-Batho torsional shear flow q_T, N/m */
  qTorsionNm: number;
  /** Combined shear flow q_total = q_flex + q_T, N/m */
  qCombinedNm: number;
  /** Shear stress tau = q / t in MPa */
  tauMPa: number;
}

export interface ShearWallResult {
  wallId: string;
  componentId: string;
  componentName: string;
  componentType: SectionComponentType;
  materialRef: MaterialId;
  shearModulusGPa: number;
  startNodeId: string;
  endNodeId: string;
  thicknessM: number;
  lengthM: number;
  isClosedCellMember: boolean;
  cellIds: string[];
  startPoint: Point2D;
  endPoint: Point2D;
  midPoint: Point2D;
  points: ShearWallDiscretizationPoint[];
  qOpenAvgNm: number;
  qFlexuralAvgNm: number;
  qTorsionAvgNm: number;
  qCombinedAvgNm: number;
  qMaxSignedNm: number;
  qMinSignedNm: number;
  qMaxAbsNm: number;
  tauMaxAbsMPa: number;
  tauMinSignedMPa: number;
  tauMaxSignedMPa: number;
  tauAvgAbsMPa: number;
  /** Dominant flow direction along wall start -> end (+1 forward, -1 reverse, 0 zero) */
  flowDirectionSign: 1 | -1 | 0;
}

export interface ClosedCellShearResult {
  cellId: string;
  name: string;
  enclosedAreaM2: number;
  perimeterM: number;
  wallIds: string[];
  /** Constant cell flexural corrective shear flow q0_flex, N/m */
  q0FlexuralNm: number;
  /** Constant cell torsional shear flow q0_T under applied torque, N/m */
  qTorsionCellNm: number;
  /** Total constant cell loop flow q0_total, N/m */
  q0TotalNm: number;
  /** Torque carried by this cell (2 * Am * q0_T), N·m */
  torqueCarriedNm: number;
  torqueSharePct: number;
  /** Cell twist rate dtheta/dy, rad/m */
  cellTwistRateRadPerM: number;
  /** Single-cell equivalent Bredt-Batho J = 4*Am^2 / sum(ds/t), m^4 */
  cellIndividualJM4: number;
}

export interface BoomIdealizationSummary {
  componentId: string;
  name: string;
  componentType: SectionComponentType;
  areaM2: number;
  xM: number;
  yM: number;
  attachedNodeId: string;
  attachedWallId: string;
}

export interface EquilibriumVerification {
  sumFxN: number;
  appliedVzN: number;
  errorFxN: number;
  relErrorFxPct: number;
  sumFyN: number;
  appliedVyN: number;
  errorFyN: number;
  relErrorFyPct: number;
  sumMomentAboutScNm: number;
  appliedTorqueAboutScNm: number;
  errorMomentNm: number;
  relErrorMomentPct: number;
  maxCellTwistDeviationRadPerM: number;
  passed: boolean;
}

export interface ShearCenterResult {
  xScM: number;
  yScM: number;
  offsetFromCentroidXM: number;
  offsetFromCentroidYM: number;
  distanceFromCentroidM: number;
  /** Shear center coordinates along Principal Axes (u along I1, v along I2) relative to centroid */
  principalUM: number;
  principalVM: number;
  chordwisePct: number;
  methodDescription: string;
}

export interface TorsionSectionResult {
  topologyClass: SectionTopologyClass;
  /** Equivalent torsional constant J (m^4) */
  torsionalConstantJM4: number;
  /** Effective torsional stiffness (GJ)_eff (N·m^2) */
  effectiveGJNm2: number;
  /** Stiffness-weighted effective shear modulus (GPa) */
  effectiveShearModulusGPa: number;
  /** Rate of twist dtheta/dy (rad/m) */
  twistRateRadPerM: number;
  /** Rate of twist dtheta/dy (deg/m) */
  twistRateDegPerM: number;
  pureTorsionMaxShearFlowNm: number;
  pureTorsionMaxStressMPa: number;
  openBranchesJM4: number;
  cells: ClosedCellShearResult[];
}

export interface ShearStressSummary {
  maxSignedShearFlowNm: number;
  minSignedShearFlowNm: number;
  maxAbsShearFlowNm: number;
  maxShearFlowLocation: {
    wallId: string;
    componentName: string;
    xM: number;
    yM: number;
  };
  maxSignedStressMPa: number;
  minSignedStressMPa: number;
  maxAbsStressMPa: number;
  avgAbsStressMPa: number;
  maxStressLocation: {
    wallId: string;
    componentName: string;
    xM: number;
    yM: number;
    valueMPa: number;
  };
}

export interface Phase3ValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  code:
    | 'INVALID_SECTION'
    | 'INVALID_TOPOLOGY'
    | 'INVALID_LOADS'
    | 'INVALID_MATERIAL_G'
    | 'SINGULAR_SYSTEM'
    | 'EQUILIBRIUM_MISMATCH';
  message: string;
  componentIds: string[];
}

export interface Phase3SectionResult {
  configHash: string;
  loadCaseId: string;
  loadCaseName: string;
  status: Phase3AnalysisStatus;
  valid: boolean;
  topologyClass: SectionTopologyClass;
  validationIssues: Phase3ValidationIssue[];
  eta: number;
  yM: number;
  planeMode: SectionPlaneMode;
  localChordM: number;
  effectivePlaneChordM: number;
  centroid: { xM: number; yM: number };
  secondMoments: { ixxM4: number; iyyM4: number; ixyM4: number };
  principal: PrincipalProperties;
  resolvedLoads: ResolvedSectionLoads;
  shearCenter: ShearCenterResult;
  torsion: TorsionSectionResult;
  stressSummary: ShearStressSummary;
  walls: ShearWallResult[];
  nodes: Array<{ id: string; label: string; xM: number; yM: number }>;
  booms: BoomIdealizationSummary[];
  equilibrium: EquilibriumVerification;
  effectiveLengthM: number;
  accumulatedTwistAtStationRad: number;
  accumulatedTwistAtStationDeg: number;
  assumptions: string[];
  computedAt: string;
}

export interface Phase3SpanwiseSample {
  eta: number;
  yM: number;
  label: string;
  valid: boolean;
  errorMessage?: string;
  maxAbsShearFlowNm: number;
  minSignedShearFlowNm: number;
  maxShearStressMPa: number;
  shearCenterXM: number;
  shearCenterYM: number;
  scOffsetFromCentroidXM: number;
  torsionalConstantJM4: number;
  effectiveGJNm2: number;
  twistRateRadPerM: number;
  twistRateDegPerM: number;
  accumulatedTwistRad: number;
  accumulatedTwistDeg: number;
  localTorqueNm: number;
  localVyN: number;
  localVzN: number;
}

export interface Phase3SpanwiseResult {
  configHash: string;
  loadCaseId: string;
  loadCaseName: string;
  planeMode: SectionPlaneMode;
  stationCount: number;
  wingSemiSpanM: number;
  tipTwistDeg: number;
  tipTwistRad: number;
  stations: Phase3SpanwiseSample[];
  keyStations: Phase3SpanwiseSample[];
  generatedAt: string;
}

export type Phase3VisualizationMode =
  | 'open-path'
  | 'circulatory'
  | 'multi-cell'
  | 'torsional'
  | 'combined'
  | 'shear-stress'
  | 'twist-comparison'
  | 'compare-cases';

export type Phase3ColorMap = 'viridis' | 'coolwarm' | 'plasma' | 'jet-eng';

export interface Phase3ViewerSettings {
  mode: Phase3VisualizationMode;
  colorMap: Phase3ColorMap;
  arrowDensity: number; // 1 to 5
  arrowScale: number; // 0.5 to 2.5
  showFlowArrows: boolean;
  showShearCenter: boolean;
  showCentroid: boolean;
  showCellLoops: boolean;
  showStressPeakMarker: boolean;
  showValueLabels: boolean;
  showComponentOutlines: boolean;
  twistAmplification: number; // 1 to 100 (explicitly labeled as visualization scale)
  customColors: Record<string, string>;
}

export interface Phase3Twist3DOverlayState {
  enabled: boolean;
  amplificationScale: number;
  showUndeformedReference: boolean;
  stationTwistDeg: Array<{ eta: number; twistDeg: number; xScM: number }>;
  tipTwistDeg?: number;
  animationPhase: number; // 0..1 when animating, 1 when static deformed
}
