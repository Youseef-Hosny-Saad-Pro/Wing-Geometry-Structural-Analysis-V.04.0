import { MaterialId } from './engineering';

export type SectionPlaneMode = 'streamwise' | 'normal-to-sweep';

export type AnalysisStatus =
  | 'not-calculated'
  | 'calculating'
  | 'updated'
  | 'outdated'
  | 'calculation-failed';

export interface Point2D {
  x: number; // Chordwise aft from local leading-edge datum (m)
  y: number; // Vertical upward normal to chord datum (m)
}

export interface PolygonRegion {
  /** Outer closed boundary vertices (m); oriented counter-clockwise for positive area */
  outer: Point2D[];
  /** Optional interior cutout boundaries (m); oriented clockwise for negative area */
  holes?: Point2D[][];
}

export interface ThinWalledSegment {
  id: string;
  start: Point2D;
  end: Point2D;
  thicknessM: number;
  lengthM: number;
}

export type SectionComponentType =
  | 'upper-skin'
  | 'lower-skin'
  | 'leading-edge-skin'
  | 'trailing-edge-skin'
  | 'spar-web'
  | 'spar-cap'
  | 'stringer'
  | 'reinforcement';

export interface ExtractedSectionComponent {
  id: string;
  parentId: string | null;
  name: string;
  componentType: SectionComponentType;
  materialRef: MaterialId;
  colorHex: string;
  visible: boolean;
  /** Exact 2D closed polygon(s) in section coordinates (m) without overlap */
  polygons: PolygonRegion[];
  /** Equivalent thin-walled midline segments where applicable (m) */
  midlines: ThinWalledSegment[];
  wallThicknessM: number | null;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
}

export interface RawMoments {
  areaM2: number;
  qxM3: number; // first moment int(y dA)
  qyM3: number; // first moment int(x dA)
  ixxOriginM4: number; // int(y^2 dA)
  iyyOriginM4: number; // int(x^2 dA)
  ixyOriginM4: number; // int(x*y dA)
  centroidXM: number;
  centroidYM: number;
  ixxCentroidM4: number;
  iyyCentroidM4: number;
  ixyCentroidM4: number;
}

export interface ComponentSectionMetrics {
  id: string;
  name: string;
  componentType: SectionComponentType;
  materialRef: MaterialId;
  colorHex: string;
  areaM2: number;
  centroidXM: number;
  centroidYM: number;
  localIxxM4: number;
  localIyyM4: number;
  localIxyM4: number;
  parallelAxisDeltaIxxM4: number;
  parallelAxisDeltaIyyM4: number;
  parallelAxisDeltaIxyM4: number;
  contributionIxxM4: number;
  contributionIyyM4: number;
  contributionIxyM4: number;
  areaSharePct: number;
  ixxSharePct: number;
}

export interface PrincipalProperties {
  i1M4: number; // Major principal moment of area
  i2M4: number; // Minor principal moment of area
  principalAngleRad: number; // Orientation of I1 axis relative to +X (rad)
  principalAngleDeg: number; // Orientation of I1 axis relative to +X (deg)
  minorAxisAngleDeg: number; // Orientation of I2 axis (principalAngleDeg + 90)
}

export interface SectionModulusResult {
  sxxPosM3: number; // Ixx / yMax (top extreme fiber relative to centroid)
  sxxNegM3: number; // Ixx / |yMin| (bottom extreme fiber relative to centroid)
  syyPosM3: number; // Iyy / xMax (aft extreme fiber relative to centroid)
  syyNegM3: number; // Iyy / |xMin| (forward extreme fiber relative to centroid)
  yMaxM: number; // Max +y distance from overall centroid
  yMinM: number; // Min y distance (negative) from overall centroid
  xMaxM: number; // Max +x distance from overall centroid
  xMinM: number; // Min x distance (negative) from overall centroid
}

export interface TopologyNode {
  id: string;
  label: string;
  xM: number;
  yM: number;
  connectedWallIds: string[];
}

export interface TopologyWallSegment {
  id: string;
  componentId: string;
  startNodeId: string;
  endNodeId: string;
  thicknessM: number;
  lengthM: number;
  isClosedCellMember: boolean;
  cellIds: string[];
  polyline: Point2D[];
}

export interface EnclosedCellDescriptor {
  id: string;
  name: string;
  wallIds: string[];
  boundaryPolygon: Point2D[];
  enclosedAreaM2: number;
  perimeterM: number;
}

export interface ShearCenterTopologyFramework {
  phaseLabel: string;
  solverImplemented: false;
  nodes: TopologyNode[];
  walls: TopologyWallSegment[];
  closedCells: EnclosedCellDescriptor[];
  openWallIds: string[];
  totalEnclosedAreaM2: number;
  assumptions: string[];
}

export interface AnalysisValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  code:
    | 'ZERO_AREA'
    | 'INVALID_PLANFORM'
    | 'OVERLAPPING_COMPONENTS'
    | 'THIN_OR_NEGATIVE_WALL'
    | 'DISCONNECTED_REGION'
    | 'INVALID_TOPOLOGY';
  message: string;
  componentIds: string[];
}

export interface CoordinateSystemSpec {
  originDescription: string;
  xAxisDescription: string;
  yAxisDescription: string;
  planeOrientation: SectionPlaneMode;
  sweepAngleDeg: number;
  dihedralAngleDeg: number;
  twistDeg: number;
  cosSweepFactor: number;
  stationGlobalPosM: { x: number; y: number; z: number };
}

export interface ExtractedSectionModel {
  eta: number;
  yM: number;
  localChordM: number;
  effectivePlaneChordM: number;
  localThicknessM: number;
  wingBoxWidthM: number;
  frontSparHeightM: number;
  rearSparHeightM: number;
  intersectsRib: boolean;
  nearestRibId: string | null;
  coordinateSystem: CoordinateSystemSpec;
  airfoilContour: Point2D[];
  components: ExtractedSectionComponent[];
  topology: ShearCenterTopologyFramework;
  validationIssues: AnalysisValidationIssue[];
}

export interface SectionAnalysisResult {
  configHash: string;
  status: AnalysisStatus;
  valid: boolean;
  validationIssues: AnalysisValidationIssue[];
  coordinateSystem: CoordinateSystemSpec;
  extracted: ExtractedSectionModel;
  geometrySummary: {
    eta: number;
    yM: number;
    localChordM: number;
    effectivePlaneChordM: number;
    totalAreaM2: number;
    componentCount: number;
    enclosedCellCount: number;
  };
  centroid: {
    xM: number;
    yM: number;
  };
  secondMoments: {
    ixxM4: number;
    iyyM4: number;
    ixyM4: number;
  };
  principal: PrincipalProperties;
  sectionModulus: SectionModulusResult;
  componentContributions: ComponentSectionMetrics[];
  topology: ShearCenterTopologyFramework;
  computedAt: string;
}

export interface SpanwiseStationSample {
  eta: number;
  yM: number;
  label: string;
  localChordM: number;
  areaM2: number;
  centroidXM: number;
  centroidYM: number;
  ixxM4: number;
  iyyM4: number;
  ixyM4: number;
  i1M4: number;
  i2M4: number;
  principalAngleDeg: number;
  sxxPosM3: number;
  sxxNegM3: number;
  syyPosM3: number;
  syyNegM3: number;
  enclosedCellCount: number;
  componentCount: number;
  valid: boolean;
  errorMessage?: string;
}

export interface SpanwiseAnalysisResult {
  configHash: string;
  planeMode: SectionPlaneMode;
  stationCount: number;
  stations: SpanwiseStationSample[];
  keyStations: SpanwiseStationSample[];
  generatedAt: string;
}

export interface CrossSectionViewerSettings {
  showAirfoilContour: boolean;
  showSkins: boolean;
  showSparsAndCaps: boolean;
  showStringers: boolean;
  showReinforcements: boolean;
  showCentroids: boolean;
  showGeometricAxes: boolean;
  showCentroidalAxes: boolean;
  showPrincipalAxes: boolean;
  showTopologyCells: boolean;
  showAnnotations: boolean;
  includeAerodynamicSkins: boolean;
  customColors: Record<string, string>;
}
