import { UnitSystem } from '../types/engineering';

export interface UnitConverters {
  lengthLabel: string;
  smallLengthLabel: string;
  areaLabel: string;
  massLabel: string;
  convertLength: (meters: number) => number;
  convertSmallLengthMm: (mm: number) => number;
  convertArea: (m2: number) => number;
  convertMass: (kg: number) => number;
  formatLength: (meters: number, decimals?: number) => string;
  formatSmallLength: (mm: number, decimals?: number) => string;
}

export function getUnitConverters(system: UnitSystem): UnitConverters {
  if (system === 'IMPERIAL') {
    return {
      lengthLabel: 'ft',
      smallLengthLabel: 'in',
      areaLabel: 'ft²',
      massLabel: 'lb',
      convertLength: (m) => m * 3.28084,
      convertSmallLengthMm: (mm) => mm / 25.4,
      convertArea: (m2) => m2 * 10.7639,
      convertMass: (kg) => kg * 2.20462,
      formatLength: (m, d = 2) => `${(m * 3.28084).toFixed(d)} ft`,
      formatSmallLength: (mm, d = 2) => `${(mm / 25.4).toFixed(d)} in`,
    };
  }

  return {
    lengthLabel: 'm',
    smallLengthLabel: 'mm',
    areaLabel: 'm²',
    massLabel: 'kg',
    convertLength: (m) => m,
    convertSmallLengthMm: (mm) => mm,
    convertArea: (m2) => m2,
    convertMass: (kg) => kg,
    formatLength: (m, d = 2) => `${m.toFixed(d)} m`,
    formatSmallLength: (mm, d = 1) => `${mm.toFixed(d)} mm`,
  };
}
