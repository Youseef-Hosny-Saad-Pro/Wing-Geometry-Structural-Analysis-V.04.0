import { UnitSystem } from '../types/engineering';

export type SectionMetricScale = 'engineering' | 'base-si';

export interface SectionUnitFormatter {
  system: UnitSystem;
  scale: SectionMetricScale;
  lengthUnit: string;
  coordUnit: string;
  areaUnit: string;
  inertiaUnit: string;
  modulusUnit: string;
  formatLengthM: (m: number, decimals?: number) => string;
  formatCoordM: (m: number, decimals?: number) => string;
  formatAreaM2: (m2: number, decimals?: number) => string;
  formatInertiaM4: (m4: number, decimals?: number) => string;
  formatModulusM3: (m3: number, decimals?: number) => string;
  convertAreaValue: (m2: number) => number;
  convertCoordValue: (m: number) => number;
  convertInertiaValue: (m4: number) => number;
  convertModulusValue: (m3: number) => number;
}

const M_TO_MM = 1000;
const M_TO_IN = 39.37007874;
const M_TO_FT = 3.280839895;
const M2_TO_CM2 = 1e4;
const M2_TO_IN2 = 1550.003100006;
const M4_TO_CM4 = 1e8;
const M4_TO_IN4 = 2402509.60755;
const M3_TO_CM3 = 1e6;
const M3_TO_IN3 = 61023.7440947;

function fmtNum(val: number, decimals: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs > 0 && abs < 1e-4) {
    return val.toExponential(3);
  }
  if (abs >= 1e7) {
    return val.toExponential(3);
  }
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function getSectionUnitFormatter(
  system: UnitSystem,
  scale: SectionMetricScale = 'engineering'
): SectionUnitFormatter {
  if (system === 'IMPERIAL') {
    return {
      system,
      scale,
      lengthUnit: 'ft',
      coordUnit: 'in',
      areaUnit: 'in²',
      inertiaUnit: 'in⁴',
      modulusUnit: 'in³',
      convertAreaValue: (m2) => m2 * M2_TO_IN2,
      convertCoordValue: (m) => m * M_TO_IN,
      convertInertiaValue: (m4) => m4 * M4_TO_IN4,
      convertModulusValue: (m3) => m3 * M3_TO_IN3,
      formatLengthM: (m, d = 2) => `${fmtNum(m * M_TO_FT, d)} ft`,
      formatCoordM: (m, d = 2) => `${fmtNum(m * M_TO_IN, d)} in`,
      formatAreaM2: (m2, d = 2) => `${fmtNum(m2 * M2_TO_IN2, d)} in²`,
      formatInertiaM4: (m4, d = 1) => `${fmtNum(m4 * M4_TO_IN4, d)} in⁴`,
      formatModulusM3: (m3, d = 1) => `${fmtNum(m3 * M3_TO_IN3, d)} in³`,
    };
  }

  if (scale === 'base-si') {
    return {
      system,
      scale,
      lengthUnit: 'm',
      coordUnit: 'm',
      areaUnit: 'm²',
      inertiaUnit: 'm⁴',
      modulusUnit: 'm³',
      convertAreaValue: (m2) => m2,
      convertCoordValue: (m) => m,
      convertInertiaValue: (m4) => m4,
      convertModulusValue: (m3) => m3,
      formatLengthM: (m, d = 3) => `${fmtNum(m, d)} m`,
      formatCoordM: (m, d = 4) => `${fmtNum(m, d)} m`,
      formatAreaM2: (m2, d = 5) => `${fmtNum(m2, d)} m²`,
      formatInertiaM4: (m4, d = 6) => `${fmtNum(m4, d)} m⁴`,
      formatModulusM3: (m3, d = 5) => `${fmtNum(m3, d)} m³`,
    };
  }

  return {
    system,
    scale,
    lengthUnit: 'm',
    coordUnit: 'mm',
    areaUnit: 'cm²',
    inertiaUnit: 'cm⁴',
    modulusUnit: 'cm³',
    convertAreaValue: (m2) => m2 * M2_TO_CM2,
    convertCoordValue: (m) => m * M_TO_MM,
    convertInertiaValue: (m4) => m4 * M4_TO_CM4,
    convertModulusValue: (m3) => m3 * M3_TO_CM3,
    formatLengthM: (m, d = 2) => `${fmtNum(m, d)} m`,
    formatCoordM: (m, d = 1) => `${fmtNum(m * M_TO_MM, d)} mm`,
    formatAreaM2: (m2, d = 2) => `${fmtNum(m2 * M2_TO_CM2, d)} cm²`,
    formatInertiaM4: (m4, d = 1) => `${fmtNum(m4 * M4_TO_CM4, d)} cm⁴`,
    formatModulusM3: (m3, d = 1) => `${fmtNum(m3 * M3_TO_CM3, d)} cm³`,
  };
}
