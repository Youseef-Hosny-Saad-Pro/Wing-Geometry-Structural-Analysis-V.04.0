import { MATERIALS_DATABASE } from '../../data/materialsDatabase';
import {
  Point2D,
  SectionAnalysisResult,
  SectionComponentType,
} from '../../types/analysis';
import { MaterialId } from '../../types/engineering';
import {
  BoomIdealizationSummary,
  EngineeringLoadCase,
  Phase3ValidationIssue,
  SectionTopologyClass,
} from '../../types/phase3';
import { computeSimplePolygonMoments } from '../SectionGeometry';

export interface SolverGraphNode {
  id: string;
  label: string;
  xM: number;
  yM: number;
  boomAreaM2: number;
}

export interface SolverGraphWall {
  id: string;
  originalWallId: string;
  componentId: string;
  componentName: string;
  componentType: SectionComponentType;
  materialRef: MaterialId;
  shearModulusPa: number;
  shearModulusGPa: number;
  startNodeId: string;
  endNodeId: string;
  thicknessM: number;
  polyline: Point2D[];
  lengthM: number;
  isClosedCellMember: boolean;
  cellIds: string[];
}

export interface SolverClosedCell {
  id: string;
  name: string;
  enclosedAreaM2: number;
  perimeterM: number;
  /** Ordered directed wall traversals forming a CCW closed loop */
  loopWalls: Array<{ wallId: string; sign: 1 | -1 }>;
}

export interface SolverGraphModel {
  valid: boolean;
  topologyClass: SectionTopologyClass;
  issues: Phase3ValidationIssue[];
  nodes: SolverGraphNode[];
  walls: SolverGraphWall[];
  cells: SolverClosedCell[];
  booms: BoomIdealizationSummary[];
  /** Walls grouped by original Phase 2 wallId for clean reporting */
  originalWallOrder: string[];
}

function polylineLength(pts: Point2D[]): number {
  let l = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    l += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return l;
}

/**
 * Computes signed area of a closed loop of directed wall traversals.
 * Positive => CCW, Negative => CW.
 */
function computeDirectedLoopSignedArea(
  loop: Array<{ wallId: string; sign: 1 | -1 }>,
  wallMap: Map<string, SolverGraphWall>
): number {
  const poly: Point2D[] = [];
  for (const step of loop) {
    const w = wallMap.get(step.wallId);
    if (!w) continue;
    const pts = step.sign === 1 ? w.polyline : [...w.polyline].reverse();
    for (let i = 0; i < pts.length - 1; i++) {
      poly.push(pts[i]);
    }
  }
  if (poly.length < 3) return 0;
  return computeSimplePolygonMoments(poly).areaM2;
}

/**
 * Orders an unordered or partially ordered set of wallIds belonging to a cell
 * into a continuous closed directed traversal, oriented CCW (signedArea > 0).
 */
function orderAndOrientCellLoop(
  cellId: string,
  wallIds: string[],
  wallMap: Map<string, SolverGraphWall>
): { ok: boolean; loop: Array<{ wallId: string; sign: 1 | -1 }>; signedArea: number; reason?: string } {
  const remaining = [...wallIds];
  if (remaining.length < 2) {
    return {
      ok: false,
      loop: [],
      signedArea: 0,
      reason: `Closed cell "${cellId}" has fewer than 2 walls.`,
    };
  }

  const firstId = remaining.shift()!;
  const firstWall = wallMap.get(firstId);
  if (!firstWall) {
    return { ok: false, loop: [], signedArea: 0, reason: `Missing wall "${firstId}" in cell "${cellId}".` };
  }

  const loop: Array<{ wallId: string; sign: 1 | -1 }> = [{ wallId: firstId, sign: 1 }];
  const startNode = firstWall.startNodeId;
  let curNode = firstWall.endNodeId;

  while (remaining.length > 0) {
    const idx = remaining.findIndex((wid) => {
      const w = wallMap.get(wid);
      return w && (w.startNodeId === curNode || w.endNodeId === curNode);
    });
    if (idx === -1) {
      return {
        ok: false,
        loop: [],
        signedArea: 0,
        reason: `Cell "${cellId}" wall loop is open or disconnected at node "${curNode}".`,
      };
    }
    const nextId = remaining.splice(idx, 1)[0];
    const nextWall = wallMap.get(nextId)!;
    if (nextWall.startNodeId === curNode) {
      loop.push({ wallId: nextId, sign: 1 });
      curNode = nextWall.endNodeId;
    } else {
      loop.push({ wallId: nextId, sign: -1 });
      curNode = nextWall.startNodeId;
    }
  }

  if (curNode !== startNode) {
    return {
      ok: false,
      loop: [],
      signedArea: 0,
      reason: `Cell "${cellId}" loop failed to close back to "${startNode}" (ended at "${curNode}").`,
    };
  }

  const signedArea = computeDirectedLoopSignedArea(loop, wallMap);
  if (Math.abs(signedArea) <= 1e-9) {
    return {
      ok: false,
      loop: [],
      signedArea: 0,
      reason: `Cell "${cellId}" has near-zero enclosed area.`,
    };
  }

  // Normalize to CCW (positive area)
  if (signedArea < 0) {
    const reversed = [...loop]
      .reverse()
      .map((s) => ({ wallId: s.wallId, sign: (s.sign === 1 ? -1 : 1) as 1 | -1 }));
    return { ok: true, loop: reversed, signedArea: -signedArea };
  }
  return { ok: true, loop, signedArea };
}

/**
 * Projects a point (px, py) onto a polyline and returns closest segment index, parametric u in [0,1],
 * projected point, and perpendicular distance.
 */
function projectPointToPolyline(
  pt: Point2D,
  polyline: Point2D[]
): { segIdx: number; u: number; proj: Point2D; dist: number } {
  let bestDist = Infinity;
  let bestSeg = 0;
  let bestU = 0;
  let bestProj = polyline[0];

  for (let i = 0; i < polyline.length - 1; i++) {
    const a = polyline[i];
    const b = polyline[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let u = lenSq > 1e-16 ? ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq : 0;
    u = Math.max(0.02, Math.min(0.98, u));
    const px = a.x + u * dx;
    const py = a.y + u * dy;
    const d = Math.hypot(pt.x - px, pt.y - py);
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
      bestU = u;
      bestProj = { x: px, y: py };
    }
  }
  return { segIdx: bestSeg, u: bestU, proj: bestProj, dist: bestDist };
}

/**
 * Builds an analytical SolverGraphModel directly from Phase 2 SectionAnalysisResult
 * and the active Phase 3 EngineeringLoadCase.
 */
export function buildSolverGraphFromSection(
  section: SectionAnalysisResult,
  loadCase: EngineeringLoadCase
): SolverGraphModel {
  const issues: Phase3ValidationIssue[] = [];

  if (!section.valid) {
    issues.push({
      id: 'p3-invalid-p2',
      severity: 'error',
      code: 'INVALID_SECTION',
      message:
        'Phase 2 cross-section geometry is invalid or has zero area. Fix Phase 1/2 geometry errors before Phase 3 calculation.',
      componentIds: [],
    });
    return {
      valid: false,
      topologyClass: 'open',
      issues,
      nodes: [],
      walls: [],
      cells: [],
      booms: [],
      originalWallOrder: [],
    };
  }

  const topo = section.topology;
  if (topo.walls.length === 0) {
    issues.push({
      id: 'p3-no-walls',
      severity: 'error',
      code: 'INVALID_TOPOLOGY',
      message: 'Extracted cross-section contains no structural thin-walled segments.',
      componentIds: [],
    });
    return {
      valid: false,
      topologyClass: 'open',
      issues,
      nodes: [],
      walls: [],
      cells: [],
      booms: [],
      originalWallOrder: [],
    };
  }

  const compMap = new Map(section.extracted.components.map((c) => [c.id, c]));
  const contribMap = new Map(section.componentContributions.map((m) => [m.id, m]));

  const nodesMap = new Map<string, SolverGraphNode>();
  for (const n of topo.nodes) {
    nodesMap.set(n.id, {
      id: n.id,
      label: n.label,
      xM: n.xM,
      yM: n.yM,
      boomAreaM2: 0,
    });
  }

  const resolveShearModulusGPa = (matId: MaterialId, compId: string): number => {
    if (loadCase.materialMode === 'uniform-override') {
      return loadCase.uniformShearModulusGPa;
    }
    const spec = MATERIALS_DATABASE[matId];
    if (!spec || !Number.isFinite(spec.shearModulusGPa) || spec.shearModulusGPa <= 0) {
      issues.push({
        id: `p3-bad-g-${compId}`,
        severity: 'error',
        code: 'INVALID_MATERIAL_G',
        message: `Component "${compId}" has missing or non-positive shear modulus G.`,
        componentIds: [compId],
      });
      return 0;
    }
    return spec.shearModulusGPa;
  };

  // Build initial base walls
  const baseWalls: SolverGraphWall[] = [];
  for (const w of topo.walls) {
    const comp = compMap.get(w.componentId);
    const compName = comp?.name ?? w.componentId;
    const compType = comp?.componentType ?? 'spar-web';
    const matRef = comp?.materialRef ?? 'al-7075-t6';
    const gGPa = resolveShearModulusGPa(matRef, w.componentId);

    // Account for double-web spar profiles (box-beam, hat-section, built-up) directly from extracted midlines
    const midlineCount =
      compType === 'spar-web' && comp && comp.midlines.length > 1 ? comp.midlines.length : 1;
    const effThicknessM = w.thicknessM * midlineCount;

    if (!Number.isFinite(effThicknessM) || effThicknessM <= 0) {
      issues.push({
        id: `p3-bad-t-${w.id}`,
        severity: 'error',
        code: 'INVALID_TOPOLOGY',
        message: `Wall "${compName}" has non-positive thickness (${effThicknessM}).`,
        componentIds: [w.componentId],
      });
      continue;
    }

    // Snap polyline start/end coordinates exactly to start/end node positions for geometric closure
    const poly = w.polyline.map((p) => ({ ...p }));
    const sNode = nodesMap.get(w.startNodeId);
    const eNode = nodesMap.get(w.endNodeId);
    if (!sNode || !eNode) {
      issues.push({
        id: `p3-bad-nodes-${w.id}`,
        severity: 'error',
        code: 'INVALID_TOPOLOGY',
        message: `Wall "${w.id}" references missing topology nodes (${w.startNodeId} -> ${w.endNodeId}).`,
        componentIds: [w.componentId],
      });
      continue;
    }
    poly[0] = { x: sNode.xM, y: sNode.yM };
    poly[poly.length - 1] = { x: eNode.xM, y: eNode.yM };

    const len = polylineLength(poly);
    if (len <= 1e-9) {
      issues.push({
        id: `p3-zero-len-${w.id}`,
        severity: 'error',
        code: 'INVALID_TOPOLOGY',
        message: `Wall "${compName}" has zero length.`,
        componentIds: [w.componentId],
      });
      continue;
    }

    baseWalls.push({
      id: w.id,
      originalWallId: w.id,
      componentId: w.componentId,
      componentName: compName,
      componentType: compType,
      materialRef: matRef,
      shearModulusPa: gGPa * 1e9,
      shearModulusGPa: gGPa,
      startNodeId: w.startNodeId,
      endNodeId: w.endNodeId,
      thicknessM: effThicknessM,
      polyline: poly,
      lengthM: len,
      isClosedCellMember: w.isClosedCellMember,
      cellIds: [...w.cellIds],
    });
  }

  if (issues.some((i) => i.severity === 'error')) {
    return {
      valid: false,
      topologyClass: 'open',
      issues,
      nodes: Array.from(nodesMap.values()),
      walls: baseWalls,
      cells: [],
      booms: [],
      originalWallOrder: baseWalls.map((w) => w.id),
    };
  }

  // Attach spar caps, corner reinforcements, and longitudinal stringers as discrete axial booms
  const booms: BoomIdealizationSummary[] = [];
  const stringerSplitsByWall = new Map<
    string,
    Array<{
      segIdx: number;
      u: number;
      proj: Point2D;
      areaM2: number;
      compId: string;
      compName: string;
      compType: SectionComponentType;
    }>
  >();

  for (const comp of section.extracted.components) {
    if (!comp.visible) continue;
    const contrib = contribMap.get(comp.id);
    if (!contrib || contrib.areaM2 <= 1e-12) continue;

    if (comp.componentType === 'spar-cap' || comp.componentType === 'reinforcement') {
      // Find nearest topology junction node (spar top or bottom)
      let bestNodeId = '';
      let bestDist = Infinity;
      for (const n of nodesMap.values()) {
        const d = Math.hypot(n.xM - contrib.centroidXM, n.yM - contrib.centroidYM);
        if (d < bestDist) {
          bestDist = d;
          bestNodeId = n.id;
        }
      }
      if (bestNodeId) {
        const node = nodesMap.get(bestNodeId)!;
        node.boomAreaM2 += contrib.areaM2;
        const attachedWallId =
          baseWalls.find((w) => w.startNodeId === bestNodeId || w.endNodeId === bestNodeId)?.id ??
          baseWalls[0].id;
        booms.push({
          componentId: comp.id,
          name: comp.name,
          componentType: comp.componentType,
          areaM2: contrib.areaM2,
          xM: node.xM,
          yM: node.yM,
          attachedNodeId: bestNodeId,
          attachedWallId,
        });
      }
    } else if (comp.componentType === 'stringer') {
      const targetSkinType: SectionComponentType = comp.id.startsWith('upper')
        ? 'upper-skin'
        : 'lower-skin';
      const candidateWalls = baseWalls.filter((w) => w.componentType === targetSkinType);
      if (candidateWalls.length === 0) continue;

      let bestWall: SolverGraphWall | null = null;
      let bestProj: ReturnType<typeof projectPointToPolyline> | null = null;
      for (const w of candidateWalls) {
        const pr = projectPointToPolyline(
          { x: contrib.centroidXM, y: contrib.centroidYM },
          w.polyline
        );
        if (!bestProj || pr.dist < bestProj.dist) {
          bestProj = pr;
          bestWall = w;
        }
      }
      if (bestWall && bestProj) {
        const arr = stringerSplitsByWall.get(bestWall.id) ?? [];
        arr.push({
          segIdx: bestProj.segIdx,
          u: bestProj.u,
          proj: bestProj.proj,
          areaM2: contrib.areaM2,
          compId: comp.id,
          compName: comp.name,
          compType: comp.componentType,
        });
        stringerSplitsByWall.set(bestWall.id, arr);
      }
    }
  }

  // Split skin walls cleanly at stringer attachment points and update cell wall references
  const finalWalls: SolverGraphWall[] = [];
  const wallSplitReplacement = new Map<string, string[]>();

  for (const w of baseWalls) {
    const splits = stringerSplitsByWall.get(w.id);
    if (!splits || splits.length === 0) {
      finalWalls.push(w);
      wallSplitReplacement.set(w.id, [w.id]);
      continue;
    }

    // Sort splits monotonically along the wall polyline
    splits.sort((a, b) => (a.segIdx !== b.segIdx ? a.segIdx - b.segIdx : a.u - b.u));

    const subIds: string[] = [];
    let curStartNodeId = w.startNodeId;
    let curPoly: Point2D[] = [w.polyline[0]];
    let curSeg = 0;

    for (let sIdx = 0; sIdx < splits.length; sIdx++) {
      const sp = splits[sIdx];
      while (curSeg < sp.segIdx) {
        curSeg++;
        curPoly.push(w.polyline[curSeg]);
      }
      // Avoid zero-length split point if identical to previous point
      const lastPt = curPoly[curPoly.length - 1];
      if (Math.hypot(sp.proj.x - lastPt.x, sp.proj.y - lastPt.y) < 1e-6) {
        const node = nodesMap.get(curStartNodeId)!;
        node.boomAreaM2 += sp.areaM2;
        booms.push({
          componentId: sp.compId,
          name: sp.compName,
          componentType: sp.compType,
          areaM2: sp.areaM2,
          xM: node.xM,
          yM: node.yM,
          attachedNodeId: node.id,
          attachedWallId: w.id,
        });
        continue;
      }

      const splitNodeId = `${w.id}-n-${sIdx + 1}`;
      nodesMap.set(splitNodeId, {
        id: splitNodeId,
        label: `${sp.compName} Attachment`,
        xM: sp.proj.x,
        yM: sp.proj.y,
        boomAreaM2: sp.areaM2,
      });
      booms.push({
        componentId: sp.compId,
        name: sp.compName,
        componentType: sp.compType,
        areaM2: sp.areaM2,
        xM: sp.proj.x,
        yM: sp.proj.y,
        attachedNodeId: splitNodeId,
        attachedWallId: w.id,
      });

      curPoly.push(sp.proj);
      const subId = `${w.id}__part_${subIds.length}`;
      finalWalls.push({
        ...w,
        id: subId,
        startNodeId: curStartNodeId,
        endNodeId: splitNodeId,
        polyline: curPoly,
        lengthM: polylineLength(curPoly),
      });
      subIds.push(subId);

      curStartNodeId = splitNodeId;
      curPoly = [sp.proj];
    }

    // Remainder to w.endNodeId
    for (let k = curSeg + 1; k < w.polyline.length; k++) {
      curPoly.push(w.polyline[k]);
    }
    const lastSubId = `${w.id}__part_${subIds.length}`;
    finalWalls.push({
      ...w,
      id: lastSubId,
      startNodeId: curStartNodeId,
      endNodeId: w.endNodeId,
      polyline: curPoly,
      lengthM: polylineLength(curPoly),
    });
    subIds.push(lastSubId);
    wallSplitReplacement.set(w.id, subIds);
  }

  // Rebuild closed cell loops using split sub-wall IDs and enforce continuous CCW orientation
  const finalWallMap = new Map(finalWalls.map((w) => [w.id, w]));
  const cells: SolverClosedCell[] = [];

  for (const c of topo.closedCells) {
    const expandedWallIds: string[] = [];
    for (const origWid of c.wallIds) {
      const repl = wallSplitReplacement.get(origWid);
      if (repl) expandedWallIds.push(...repl);
    }
    const ordered = orderAndOrientCellLoop(c.id, expandedWallIds, finalWallMap);
    if (!ordered.ok) {
      issues.push({
        id: `p3-cell-loop-${c.id}`,
        severity: 'error',
        code: 'INVALID_TOPOLOGY',
        message: ordered.reason ?? `Closed cell "${c.name}" has broken connectivity.`,
        componentIds: [],
      });
      continue;
    }

    let perim = 0;
    for (const step of ordered.loop) {
      perim += finalWallMap.get(step.wallId)?.lengthM ?? 0;
    }
    cells.push({
      id: c.id,
      name: c.name,
      enclosedAreaM2: ordered.signedArea,
      perimeterM: perim,
      loopWalls: ordered.loop,
    });
  }

  const hasOpenWalls = finalWalls.some((w) => !w.isClosedCellMember);
  let topologyClass: SectionTopologyClass = 'open';
  if (cells.length === 0) {
    topologyClass = 'open';
  } else if (cells.length === 1 && !hasOpenWalls) {
    topologyClass = 'single-cell';
  } else if (cells.length > 1 && !hasOpenWalls) {
    topologyClass = 'multi-cell';
  } else {
    topologyClass = 'mixed-open-closed';
  }

  return {
    valid: !issues.some((i) => i.severity === 'error'),
    topologyClass,
    issues,
    nodes: Array.from(nodesMap.values()),
    walls: finalWalls,
    cells,
    booms,
    originalWallOrder: baseWalls.map((w) => w.id),
  };
}
