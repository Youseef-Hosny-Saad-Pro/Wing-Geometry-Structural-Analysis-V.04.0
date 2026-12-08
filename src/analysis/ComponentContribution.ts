import { ComponentSectionMetrics } from '../types/analysis';
import { ComponentCentroidEntry } from './CentroidCalculator';
import { SecondMomentSummary } from './SecondMomentCalculator';

/**
 * Produces traceable per-component section property contributions and percentage shares.
 */
export function buildComponentContributions(
  entries: ComponentCentroidEntry[],
  secondMoments: SecondMomentSummary,
  totalAreaM2: number
): ComponentSectionMetrics[] {
  const smById = new Map(secondMoments.perComponent.map((item) => [item.id, item]));
  const absTotalIxx = Math.max(1e-18, Math.abs(secondMoments.ixxM4));
  const safeTotalArea = Math.max(1e-18, totalAreaM2);

  return entries.map(({ component, moments }) => {
    const sm = smById.get(component.id);
    const contribIxx = sm?.totalIxxM4 ?? 0;

    return {
      id: component.id,
      name: component.name,
      componentType: component.componentType,
      materialRef: component.materialRef,
      colorHex: component.colorHex,
      areaM2: moments.areaM2,
      centroidXM: moments.centroidXM,
      centroidYM: moments.centroidYM,
      localIxxM4: sm?.localIxxM4 ?? moments.ixxCentroidM4,
      localIyyM4: sm?.localIyyM4 ?? moments.iyyCentroidM4,
      localIxyM4: sm?.localIxyM4 ?? moments.ixyCentroidM4,
      parallelAxisDeltaIxxM4: sm?.deltaIxxM4 ?? 0,
      parallelAxisDeltaIyyM4: sm?.deltaIyyM4 ?? 0,
      parallelAxisDeltaIxyM4: sm?.deltaIxyM4 ?? 0,
      contributionIxxM4: contribIxx,
      contributionIyyM4: sm?.totalIyyM4 ?? 0,
      contributionIxyM4: sm?.totalIxyM4 ?? 0,
      areaSharePct: (moments.areaM2 / safeTotalArea) * 100,
      ixxSharePct: (contribIxx / absTotalIxx) * 100,
    };
  });
}
