import { ExtractedSectionComponent, SectionModulusResult } from '../types/analysis';

/**
 * Calculates independent positive and negative geometric section moduli
 * about centroidal X and Y axes using actual extreme vertex fibers:
 *   Sxx+ = Ixx / yMax,   Sxx- = Ixx / |yMin|
 *   Syy+ = Iyy / xMax,   Syy- = Iyy / |xMin|
 * Zero structural stresses are computed here (Phase 2 geometric property only).
 */
export function computeSectionModuli(
  components: ExtractedSectionComponent[],
  centroidXM: number,
  centroidYM: number,
  ixxM4: number,
  iyyM4: number
): SectionModulusResult {
  let yMaxM = 0;
  let yMinM = 0;
  let xMaxM = 0;
  let xMinM = 0;

  let hasVertices = false;

  for (const comp of components) {
    if (!comp.visible) continue;
    for (const poly of comp.polygons) {
      for (const pt of poly.outer) {
        const dx = pt.x - centroidXM;
        const dy = pt.y - centroidYM;
        if (!hasVertices) {
          xMaxM = dx;
          xMinM = dx;
          yMaxM = dy;
          yMinM = dy;
          hasVertices = true;
        } else {
          if (dx > xMaxM) xMaxM = dx;
          if (dx < xMinM) xMinM = dx;
          if (dy > yMaxM) yMaxM = dy;
          if (dy < yMinM) yMinM = dy;
        }
      }
    }
    for (const seg of comp.midlines) {
      for (const pt of [seg.start, seg.end]) {
        const dx = pt.x - centroidXM;
        const dy = pt.y - centroidYM;
        if (!hasVertices) {
          xMaxM = dx;
          xMinM = dx;
          yMaxM = dy;
          yMinM = dy;
          hasVertices = true;
        } else {
          if (dx > xMaxM) xMaxM = dx;
          if (dx < xMinM) xMinM = dx;
          if (dy > yMaxM) yMaxM = dy;
          if (dy < yMinM) yMinM = dy;
        }
      }
    }
  }

  const sxxPosM3 = yMaxM > 1e-12 ? ixxM4 / yMaxM : 0;
  const sxxNegM3 = Math.abs(yMinM) > 1e-12 ? ixxM4 / Math.abs(yMinM) : 0;
  const syyPosM3 = xMaxM > 1e-12 ? iyyM4 / xMaxM : 0;
  const syyNegM3 = Math.abs(xMinM) > 1e-12 ? iyyM4 / Math.abs(xMinM) : 0;

  return {
    sxxPosM3,
    sxxNegM3,
    syyPosM3,
    syyNegM3,
    yMaxM,
    yMinM,
    xMaxM,
    xMinM,
  };
}
