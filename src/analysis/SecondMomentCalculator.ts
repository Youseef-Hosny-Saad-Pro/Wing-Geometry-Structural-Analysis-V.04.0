import { ComponentCentroidEntry } from './CentroidCalculator';

export interface SecondMomentSummary {
  ixxM4: number;
  iyyM4: number;
  ixyM4: number;
  perComponent: Array<{
    id: string;
    localIxxM4: number;
    localIyyM4: number;
    localIxyM4: number;
    deltaIxxM4: number;
    deltaIyyM4: number;
    deltaIxyM4: number;
    totalIxxM4: number;
    totalIyyM4: number;
    totalIxyM4: number;
  }>;
}

/**
 * Computes centroidal Second Moments of Area (Ixx, Iyy, Ixy) via the Parallel Axis Theorem:
 * Ixx = sum(Ixx_c,k + A_k * (y_c,k - Y_c)^2)
 * Iyy = sum(Iyy_c,k + A_k * (x_c,k - X_c)^2)
 * Ixy = sum(Ixy_c,k + A_k * (x_c,k - X_c) * (y_c,k - Y_c))
 */
export function computeSecondMomentsOfArea(
  entries: ComponentCentroidEntry[],
  overallCentroidX: number,
  overallCentroidY: number
): SecondMomentSummary {
  let ixxM4 = 0;
  let iyyM4 = 0;
  let ixyM4 = 0;

  const perComponent = entries.map(({ component, moments }) => {
    const area = moments.areaM2;
    const dx = moments.centroidXM - overallCentroidX;
    const dy = moments.centroidYM - overallCentroidY;

    const deltaIxxM4 = area * dy * dy;
    const deltaIyyM4 = area * dx * dx;
    const deltaIxyM4 = area * dx * dy;

    const totalIxxM4 = moments.ixxCentroidM4 + deltaIxxM4;
    const totalIyyM4 = moments.iyyCentroidM4 + deltaIyyM4;
    const totalIxyM4 = moments.ixyCentroidM4 + deltaIxyM4;

    ixxM4 += totalIxxM4;
    iyyM4 += totalIyyM4;
    ixyM4 += totalIxyM4;

    return {
      id: component.id,
      localIxxM4: moments.ixxCentroidM4,
      localIyyM4: moments.iyyCentroidM4,
      localIxyM4: moments.ixyCentroidM4,
      deltaIxxM4,
      deltaIyyM4,
      deltaIxyM4,
      totalIxxM4,
      totalIyyM4,
      totalIxyM4,
    };
  });

  return {
    ixxM4,
    iyyM4,
    ixyM4,
    perComponent,
  };
}
