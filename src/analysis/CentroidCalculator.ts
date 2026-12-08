import { ExtractedSectionComponent, RawMoments } from '../types/analysis';
import {
  computePolygonsAggregateMoments,
  computeThinWalledSegmentsMoments,
} from './SectionGeometry';

export interface ComponentCentroidEntry {
  component: ExtractedSectionComponent;
  moments: RawMoments;
}

export interface OverallCentroidResult {
  totalAreaM2: number;
  centroidXM: number;
  centroidYM: number;
  componentEntries: ComponentCentroidEntry[];
}

/**
 * Computes exact area-weighted overall section centroid and per-component centroids
 * from extracted closed polygon regions (with thin-walled fallback if polygons are absent).
 */
export function computeSectionCentroid(
  components: ExtractedSectionComponent[]
): OverallCentroidResult {
  const componentEntries: ComponentCentroidEntry[] = [];
  let totalAreaM2 = 0;
  let sumAx = 0;
  let sumAy = 0;

  for (const comp of components) {
    if (!comp.visible) continue;
    const moments =
      comp.polygons.length > 0
        ? computePolygonsAggregateMoments(comp.polygons)
        : computeThinWalledSegmentsMoments(comp.midlines);

    componentEntries.push({ component: comp, moments });

    if (moments.areaM2 > 0) {
      totalAreaM2 += moments.areaM2;
      sumAx += moments.areaM2 * moments.centroidXM;
      sumAy += moments.areaM2 * moments.centroidYM;
    }
  }

  return {
    totalAreaM2,
    centroidXM: totalAreaM2 > 1e-16 ? sumAx / totalAreaM2 : 0,
    centroidYM: totalAreaM2 > 1e-16 ? sumAy / totalAreaM2 : 0,
    componentEntries,
  };
}
