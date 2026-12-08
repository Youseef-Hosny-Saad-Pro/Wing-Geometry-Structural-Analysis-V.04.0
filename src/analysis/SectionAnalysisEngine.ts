import {
  AnalysisValidationIssue,
  ExtractedSectionComponent,
  ExtractedSectionModel,
  SectionAnalysisResult,
  SectionPlaneMode,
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
import { computeSectionCentroid } from './CentroidCalculator';
import { buildComponentContributions } from './ComponentContribution';
import { extractWingCrossSection, ExtractSectionOptions } from './CrossSectionExtractor';
import { computePrincipalAxes } from './PrincipalAxesCalculator';
import { computeSecondMomentsOfArea } from './SecondMomentCalculator';
import { computeSectionModuli } from './SectionModulusCalculator';

/**
 * Deterministic hash of all Phase 1 structural parameters and visibility overrides
 * that affect cross-section geometry extraction & section properties.
 */
export function computeAnalysisConfigHash(input: {
  aircraftId: string;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  planeMode: SectionPlaneMode;
  includeAerodynamicSkins: boolean;
  visibilityKey?: string;
}): string {
  return JSON.stringify({
    a: input.aircraftId,
    g: input.geometry,
    sp: input.spar,
    r: input.rib,
    sk: input.skinStringer,
    pm: input.planeMode,
    inc: input.includeAerodynamicSkins,
    v: input.visibilityKey ?? '',
  });
}

/**
 * Runs complete Phase 2 geometric section analysis on an extracted wing section model.
 * Rejects invalid/zero-area/overlapping geometry without silently returning bogus numbers.
 */
export function analyzeExtractedSection(
  extracted: ExtractedSectionModel,
  configHash: string
): SectionAnalysisResult {
  const errors = extracted.validationIssues.filter((i) => i.severity === 'error');
  const valid = errors.length === 0;

  if (!valid) {
    return {
      configHash,
      status: 'calculation-failed',
      valid: false,
      validationIssues: extracted.validationIssues,
      coordinateSystem: extracted.coordinateSystem,
      extracted,
      geometrySummary: {
        eta: extracted.eta,
        yM: extracted.yM,
        localChordM: extracted.localChordM,
        effectivePlaneChordM: extracted.effectivePlaneChordM,
        totalAreaM2: 0,
        componentCount: extracted.components.filter((c) => c.visible).length,
        enclosedCellCount: extracted.topology.closedCells.length,
      },
      centroid: { xM: 0, yM: 0 },
      secondMoments: { ixxM4: 0, iyyM4: 0, ixyM4: 0 },
      principal: {
        i1M4: 0,
        i2M4: 0,
        principalAngleRad: 0,
        principalAngleDeg: 0,
        minorAxisAngleDeg: 90,
      },
      sectionModulus: {
        sxxPosM3: 0,
        sxxNegM3: 0,
        syyPosM3: 0,
        syyNegM3: 0,
        yMaxM: 0,
        yMinM: 0,
        xMaxM: 0,
        xMinM: 0,
      },
      componentContributions: [],
      topology: extracted.topology,
      computedAt: new Date().toISOString(),
    };
  }

  const centroidRes = computeSectionCentroid(extracted.components);
  const secondMoments = computeSecondMomentsOfArea(
    centroidRes.componentEntries,
    centroidRes.centroidXM,
    centroidRes.centroidYM
  );
  const principal = computePrincipalAxes(
    secondMoments.ixxM4,
    secondMoments.iyyM4,
    secondMoments.ixyM4
  );
  const sectionModulus = computeSectionModuli(
    extracted.components,
    centroidRes.centroidXM,
    centroidRes.centroidYM,
    secondMoments.ixxM4,
    secondMoments.iyyM4
  );
  const componentContributions = buildComponentContributions(
    centroidRes.componentEntries,
    secondMoments,
    centroidRes.totalAreaM2
  );

  return {
    configHash,
    status: 'updated',
    valid: true,
    validationIssues: extracted.validationIssues,
    coordinateSystem: extracted.coordinateSystem,
    extracted,
    geometrySummary: {
      eta: extracted.eta,
      yM: extracted.yM,
      localChordM: extracted.localChordM,
      effectivePlaneChordM: extracted.effectivePlaneChordM,
      totalAreaM2: centroidRes.totalAreaM2,
      componentCount: centroidRes.componentEntries.length,
      enclosedCellCount: extracted.topology.closedCells.length,
    },
    centroid: {
      xM: centroidRes.centroidXM,
      yM: centroidRes.centroidYM,
    },
    secondMoments: {
      ixxM4: secondMoments.ixxM4,
      iyyM4: secondMoments.iyyM4,
      ixyM4: secondMoments.ixyM4,
    },
    principal,
    sectionModulus,
    componentContributions,
    topology: extracted.topology,
    computedAt: new Date().toISOString(),
  };
}

/**
 * End-to-end Phase 2 analysis at a spanwise station eta in [0, 1] directly from Phase 1 parameters.
 */
export function analyzeWingSectionAtEta(
  eta: number,
  aircraftId: string,
  geometry: WingGeometryParams,
  spar: SparDesignParams,
  rib: RibDesignParams,
  skinStringer: SkinStringerParams,
  ribs: RibStationDescriptor[],
  componentsMeta: Record<string, StructuralComponentMetadata>,
  options: ExtractSectionOptions = {}
): SectionAnalysisResult {
  const planeMode = options.planeMode ?? 'streamwise';
  const includeAerodynamicSkins = options.includeAerodynamicSkins ?? true;
  const visibilityKey = Object.values(componentsMeta)
    .map((c) => `${c.id}:${c.visible ? 1 : 0}`)
    .join('|');

  const configHash = computeAnalysisConfigHash({
    aircraftId,
    geometry,
    spar,
    rib,
    skinStringer,
    planeMode,
    includeAerodynamicSkins,
    visibilityKey,
  });

  const extracted = extractWingCrossSection(
    eta,
    geometry,
    spar,
    rib,
    skinStringer,
    ribs,
    componentsMeta,
    options
  );

  return analyzeExtractedSection(extracted, configHash);
}

/**
 * Pure polygon assembly analyzer used for independent analytical verification benchmarks
 * (solid rectangle, hollow box, symmetric/asymmetric I-section, T-section, L-section, built-up).
 */
export function analyzeCustomPolygonAssembly(
  components: ExtractedSectionComponent[],
  configHash = 'custom-benchmark'
): {
  valid: boolean;
  issues: AnalysisValidationIssue[];
  totalAreaM2: number;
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
} {
  const issues = validateExtractedSection(components);
  const hasErrors = issues.some((i) => i.severity === 'error');
  if (hasErrors) {
    return {
      valid: false,
      issues,
      totalAreaM2: 0,
      centroidXM: 0,
      centroidYM: 0,
      ixxM4: 0,
      iyyM4: 0,
      ixyM4: 0,
      i1M4: 0,
      i2M4: 0,
      principalAngleDeg: 0,
      sxxPosM3: 0,
      sxxNegM3: 0,
      syyPosM3: 0,
      syyNegM3: 0,
    };
  }

  const centroidRes = computeSectionCentroid(components);
  const secondMoments = computeSecondMomentsOfArea(
    centroidRes.componentEntries,
    centroidRes.centroidXM,
    centroidRes.centroidYM
  );
  const principal = computePrincipalAxes(
    secondMoments.ixxM4,
    secondMoments.iyyM4,
    secondMoments.ixyM4
  );
  const modulus = computeSectionModuli(
    components,
    centroidRes.centroidXM,
    centroidRes.centroidYM,
    secondMoments.ixxM4,
    secondMoments.iyyM4
  );

  return {
    valid: true,
    issues,
    totalAreaM2: centroidRes.totalAreaM2,
    centroidXM: centroidRes.centroidXM,
    centroidYM: centroidRes.centroidYM,
    ixxM4: secondMoments.ixxM4,
    iyyM4: secondMoments.iyyM4,
    ixyM4: secondMoments.ixyM4,
    i1M4: principal.i1M4,
    i2M4: principal.i2M4,
    principalAngleDeg: principal.principalAngleDeg,
    sxxPosM3: modulus.sxxPosM3,
    sxxNegM3: modulus.sxxNegM3,
    syyPosM3: modulus.syyPosM3,
    syyNegM3: modulus.syyNegM3,
  };
}
