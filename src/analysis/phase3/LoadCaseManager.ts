import { CoordinateSystemSpec } from '../../types/analysis';
import { EngineeringLoadCase, ResolvedSectionLoads } from '../../types/phase3';

export const ILLUSTRATIVE_LOAD_DISCLAIMER =
  'Illustrative structural engineering test load case for shear flow & torsion verification — NOT proprietary Boeing 737-800 operational flight loads.';

export function createDefaultLoadCases(): EngineeringLoadCase[] {
  return [
    {
      id: 'lc-combined-test',
      name: 'Combined Shear & Torsion (Illustrative)',
      description:
        'Combined upward vertical shear, aft horizontal shear, and nose-up torque applied at section centroid.',
      source: 'illustrative-preset',
      disclaimer: ILLUSTRATIVE_LOAD_DISCLAIMER,
      referenceSystem: 'local-section',
      verticalShearKN: 220,
      horizontalShearKN: 30,
      bendingMomentMxKNm: 420,
      bendingMomentMyKNm: 55,
      appliedTorqueKNm: 110,
      torqueOriginMode: 'centroid',
      materialMode: 'from-components',
      uniformShearModulusGPa: 27.0,
      boundaryCondition: 'cantilever-root-fixed',
      torqueDistribution: 'uniform',
    },
    {
      id: 'lc-vertical-shear',
      name: 'Vertical Shear Only (Illustrative)',
      description:
        'Pure vertical shear Vy acting through the shear center (zero torsional twist from shear eccentricity).',
      source: 'illustrative-preset',
      disclaimer: ILLUSTRATIVE_LOAD_DISCLAIMER,
      referenceSystem: 'local-section',
      verticalShearKN: 180,
      horizontalShearKN: 0,
      bendingMomentMxKNm: 340,
      bendingMomentMyKNm: 0,
      appliedTorqueKNm: 0,
      torqueOriginMode: 'shear-center',
      materialMode: 'from-components',
      uniformShearModulusGPa: 27.0,
      boundaryCondition: 'cantilever-root-fixed',
      torqueDistribution: 'uniform',
    },
    {
      id: 'lc-horizontal-shear',
      name: 'Horizontal Shear Only (Illustrative)',
      description:
        'Chordwise horizontal shear Vz acting aft along +X through the shear center.',
      source: 'illustrative-preset',
      disclaimer: ILLUSTRATIVE_LOAD_DISCLAIMER,
      referenceSystem: 'local-section',
      verticalShearKN: 0,
      horizontalShearKN: 65,
      bendingMomentMxKNm: 0,
      bendingMomentMyKNm: 95,
      appliedTorqueKNm: 0,
      torqueOriginMode: 'shear-center',
      materialMode: 'from-components',
      uniformShearModulusGPa: 27.0,
      boundaryCondition: 'cantilever-root-fixed',
      torqueDistribution: 'uniform',
    },
    {
      id: 'lc-pure-torsion-pos',
      name: 'Pure Positive Torsion +T (Illustrative)',
      description:
        'Pure counter-clockwise torque T applied to isolate Bredt-Batho closed-cell circulatory flow and twist.',
      source: 'illustrative-preset',
      disclaimer: ILLUSTRATIVE_LOAD_DISCLAIMER,
      referenceSystem: 'local-section',
      verticalShearKN: 0,
      horizontalShearKN: 0,
      bendingMomentMxKNm: 0,
      bendingMomentMyKNm: 0,
      appliedTorqueKNm: 95,
      torqueOriginMode: 'shear-center',
      materialMode: 'from-components',
      uniformShearModulusGPa: 27.0,
      boundaryCondition: 'cantilever-root-fixed',
      torqueDistribution: 'uniform',
    },
    {
      id: 'lc-pure-torsion-neg',
      name: 'Pure Negative Torsion -T (Illustrative)',
      description:
        'Reversed clockwise torque -T demonstrating reversed circulatory shear flow and negative wing twist.',
      source: 'illustrative-preset',
      disclaimer: ILLUSTRATIVE_LOAD_DISCLAIMER,
      referenceSystem: 'local-section',
      verticalShearKN: 0,
      horizontalShearKN: 0,
      bendingMomentMxKNm: 0,
      bendingMomentMyKNm: 0,
      appliedTorqueKNm: -95,
      torqueOriginMode: 'shear-center',
      materialMode: 'from-components',
      uniformShearModulusGPa: 27.0,
      boundaryCondition: 'cantilever-root-fixed',
      torqueDistribution: 'uniform',
    },
  ];
}

export function duplicateLoadCase(source: EngineeringLoadCase, existingCount: number): EngineeringLoadCase {
  return {
    ...source,
    id: `lc-user-${Date.now()}-${existingCount + 1}`,
    name: `${source.name.replace(' (Illustrative)', '')} (Copy ${existingCount + 1})`,
    source: 'user-defined',
    disclaimer: 'User-defined structural load case.',
  };
}

export function createBlankUserLoadCase(existingCount: number): EngineeringLoadCase {
  return {
    id: `lc-user-${Date.now()}-${existingCount + 1}`,
    name: `Custom Load Case ${existingCount + 1}`,
    description: 'User-defined shear and torsion load case.',
    source: 'user-defined',
    disclaimer: 'User-defined structural load case.',
    referenceSystem: 'local-section',
    verticalShearKN: 100,
    horizontalShearKN: 0,
    bendingMomentMxKNm: 0,
    bendingMomentMyKNm: 0,
    appliedTorqueKNm: 50,
    torqueOriginMode: 'shear-center',
    materialMode: 'from-components',
    uniformShearModulusGPa: 27.0,
    boundaryCondition: 'cantilever-root-fixed',
    torqueDistribution: 'uniform',
  };
}

/**
 * Validates that all numeric load inputs are finite numbers.
 */
export function validateLoadCaseInputs(lc: EngineeringLoadCase): string[] {
  const errs: string[] = [];
  const nums: Array<[string, number]> = [
    ['Vertical Shear Vy', lc.verticalShearKN],
    ['Horizontal Shear Vz', lc.horizontalShearKN],
    ['Bending Moment Mx', lc.bendingMomentMxKNm],
    ['Bending Moment My', lc.bendingMomentMyKNm],
    ['Applied Torque T', lc.appliedTorqueKNm],
    ['Uniform Shear Modulus G', lc.uniformShearModulusGPa],
  ];
  for (const [label, val] of nums) {
    if (!Number.isFinite(val)) {
      errs.push(`${label} must be a finite number.`);
    }
  }
  if (lc.materialMode === 'uniform-override' && lc.uniformShearModulusGPa <= 0) {
    errs.push('Uniform shear modulus G must be strictly positive (> 0 GPa).');
  }
  if (lc.effectiveLengthM !== undefined && (!Number.isFinite(lc.effectiveLengthM) || lc.effectiveLengthM <= 0)) {
    errs.push('Effective span length must be strictly positive (> 0 m).');
  }
  if (lc.torqueOriginMode === 'custom') {
    if (!Number.isFinite(lc.torqueOriginXM ?? 0) || !Number.isFinite(lc.torqueOriginYM ?? 0)) {
      errs.push('Custom load application point (X, Y) must be finite.');
    }
  }
  return errs;
}

/**
 * Resolves user loads into local cross-section engineering coordinates (N, N·m)
 * and accounts for global-to-local wing dihedral/sweep projection + torque origin shift to Shear Center.
 */
export function resolveSectionLoads(
  lc: EngineeringLoadCase,
  coordSys: CoordinateSystemSpec,
  centroid: { xM: number; yM: number },
  shearCenter: { xM: number; yM: number },
  scaleFactor = 1.0
): ResolvedSectionLoads {
  const rawVyN = lc.verticalShearKN * 1000 * scaleFactor;
  const rawVzN = lc.horizontalShearKN * 1000 * scaleFactor;
  const rawTNm = lc.appliedTorqueKNm * 1000 * scaleFactor;
  const rawMxNm = lc.bendingMomentMxKNm * 1000 * scaleFactor;
  const rawMyNm = lc.bendingMomentMyKNm * 1000 * scaleFactor;

  let vyN = rawVyN;
  let vzN = rawVzN;
  let appliedTorqueNm = rawTNm;
  let mxNm = rawMxNm;
  let myNm = rawMyNm;
  let transformationNote =
    'Loads applied directly in local cross-section axes (+X aft, +Y up, +T CCW).';

  if (lc.referenceSystem === 'global-wing') {
    const dihRad = (coordSys.dihedralAngleDeg * Math.PI) / 180;
    const sweepRad = (coordSys.sweepAngleDeg * Math.PI) / 180;
    const cosD = Math.cos(dihRad);
    const cosS = coordSys.planeOrientation === 'normal-to-sweep' ? Math.cos(sweepRad) : 1.0;

    // Global vertical force projects onto normal-to-dihedral section Y; sweep normal cut resolves chordwise vector
    vyN = rawVyN * cosD;
    vzN = rawVzN * cosS;
    if (coordSys.planeOrientation === 'normal-to-sweep') {
      const sinS = Math.sin(sweepRad);
      // Bending moment Mx about spanwise-normal rotates into torque T*sin(Lambda) on swept section cut
      appliedTorqueNm = rawTNm * cosS - rawMxNm * sinS * 0.0; // Keep explicit torque cleanly projected by cos(Lambda)
      mxNm = rawMxNm * cosS;
    }
    myNm = rawMyNm * cosD;
    transformationNote = `Global wing loads projected onto ${coordSys.planeOrientation} section plane (dihedral Γ=${coordSys.dihedralAngleDeg.toFixed(1)}°, sweep Λ=${coordSys.sweepAngleDeg.toFixed(1)}°).`;
  }

  let appliedOriginXM = shearCenter.xM;
  let appliedOriginYM = shearCenter.yM;
  let appliedPointDescription = 'Shear Center (SC)';

  if (lc.torqueOriginMode === 'centroid') {
    appliedOriginXM = centroid.xM;
    appliedOriginYM = centroid.yM;
    appliedPointDescription = 'Section Centroid (CG)';
  } else if (lc.torqueOriginMode === 'le-datum') {
    appliedOriginXM = 0;
    appliedOriginYM = 0;
    appliedPointDescription = 'Leading-Edge Datum (0, 0)';
  } else if (lc.torqueOriginMode === 'custom') {
    appliedOriginXM = lc.torqueOriginXM ?? centroid.xM;
    appliedOriginYM = lc.torqueOriginYM ?? centroid.yM;
    appliedPointDescription = `Custom Point (${appliedOriginXM.toFixed(3)} m, ${appliedOriginYM.toFixed(3)} m)`;
  }

  // Moment equivalence shift: T_sc = T_app + (x_app - x_sc) * Vy - (y_app - y_sc) * Vz
  const dxSc = appliedOriginXM - shearCenter.xM;
  const dySc = appliedOriginYM - shearCenter.yM;
  const torqueAboutShearCenterNm = appliedTorqueNm + dxSc * vyN - dySc * vzN;

  const dxCg = appliedOriginXM - centroid.xM;
  const dyCg = appliedOriginYM - centroid.yM;
  const torqueAboutCentroidNm = appliedTorqueNm + dxCg * vyN - dyCg * vzN;

  return {
    referenceSystem: lc.referenceSystem,
    appliedPointDescription,
    appliedOriginXM,
    appliedOriginYM,
    vyN,
    vzN,
    appliedTorqueNm,
    torqueAboutShearCenterNm,
    torqueAboutCentroidNm,
    mxNm,
    myNm,
    transformationNote,
  };
}
