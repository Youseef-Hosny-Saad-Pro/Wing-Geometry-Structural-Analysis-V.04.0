import { Point2D, PrincipalProperties } from '../../types/analysis';
import {
  ClosedCellShearResult,
  EngineeringLoadCase,
  EquilibriumVerification,
  Phase3SectionResult,
  Phase3ValidationIssue,
  ShearCenterResult,
  ShearWallDiscretizationPoint,
  ShearWallResult,
  TorsionSectionResult,
} from '../../types/phase3';
import { solveLinearSystem } from './LinearSolver';
import { resolveSectionLoads, validateLoadCaseInputs } from './LoadCaseManager';
import { SolverGraphModel, SolverGraphWall } from './SectionGraphBuilder';

// 3-point Gauss-Legendre quadrature on [0, 1] (machine-exact for degree <= 5 polynomials)
const GL3_NODES = [
  0.5 - 0.5 * Math.sqrt(3 / 5),
  0.5,
  0.5 + 0.5 * Math.sqrt(3 / 5),
];
const GL3_WEIGHTS = [5 / 18, 8 / 18, 5 / 18];

export interface ThinWallInertiaProperties {
  totalAreaM2: number;
  centroidXM: number;
  centroidYM: number;
  ixxM4: number;
  iyyM4: number;
  ixyM4: number;
  detM8: number;
}

/**
 * Computes exact thin-walled centerline + lumped boom section properties
 * so shear flow dq/ds = -(ky*y + kx*x)*t satisfies global equilibrium exactly.
 */
export function computeThinWallInertiaProperties(
  graph: SolverGraphModel
): ThinWallInertiaProperties {
  let area = 0;
  let qy = 0; // int x dA
  let qx = 0; // int y dA

  for (const w of graph.walls) {
    for (let i = 0; i < w.polyline.length - 1; i++) {
      const a = w.polyline[i];
      const b = w.polyline[i + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L <= 1e-12) continue;
      const dA = w.thicknessM * L;
      area += dA;
      qy += dA * 0.5 * (a.x + b.x);
      qx += dA * 0.5 * (a.y + b.y);
    }
  }
  for (const n of graph.nodes) {
    if (n.boomAreaM2 > 0) {
      area += n.boomAreaM2;
      qy += n.boomAreaM2 * n.xM;
      qx += n.boomAreaM2 * n.yM;
    }
  }

  const cx = area > 1e-16 ? qy / area : 0;
  const cy = area > 1e-16 ? qx / area : 0;

  let ixx = 0;
  let iyy = 0;
  let ixy = 0;

  for (const w of graph.walls) {
    for (let i = 0; i < w.polyline.length - 1; i++) {
      const a = w.polyline[i];
      const b = w.polyline[i + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L <= 1e-12) continue;
      const dA = w.thicknessM * L;
      const x0 = a.x - cx;
      const y0 = a.y - cy;
      const x1 = b.x - cx;
      const y1 = b.y - cy;

      ixx += dA * ((y0 * y0 + y0 * y1 + y1 * y1) / 3);
      iyy += dA * ((x0 * x0 + x0 * x1 + x1 * x1) / 3);
      ixy += dA * ((2 * x0 * y0 + x0 * y1 + x1 * y0 + 2 * x1 * y1) / 6);
    }
  }
  for (const n of graph.nodes) {
    if (n.boomAreaM2 > 0) {
      const dx = n.xM - cx;
      const dy = n.yM - cy;
      ixx += n.boomAreaM2 * dy * dy;
      iyy += n.boomAreaM2 * dx * dx;
      ixy += n.boomAreaM2 * dx * dy;
    }
  }

  return {
    totalAreaM2: area,
    centroidXM: cx,
    centroidYM: cy,
    ixxM4: ixx,
    iyyM4: iyy,
    ixyM4: ixy,
    detM8: ixx * iyy - ixy * ixy,
  };
}

/**
 * Splits any unsealed open-branch node where multiple open walls meet without forming a declared cell
 * (such as trailing-edge upper and lower panels meeting at an unsealed TE flap gap).
 */
function sanitizeOpenTipCycles(graph: SolverGraphModel): {
  nodes: SolverGraphModel['nodes'];
  walls: SolverGraphWall[];
} {
  const nodes = graph.nodes.map((n) => ({ ...n }));
  const walls = graph.walls.map((w) => ({
    ...w,
    polyline: w.polyline.map((p) => ({ ...p })),
  }));

  // Find nodes touched by 2+ open walls and 0 closed-cell walls
  const nodeAdj = new Map<string, SolverGraphWall[]>();
  for (const n of nodes) nodeAdj.set(n.id, []);
  for (const w of walls) {
    nodeAdj.get(w.startNodeId)?.push(w);
    nodeAdj.get(w.endNodeId)?.push(w);
  }

  for (const n of [...nodes]) {
    const adj = nodeAdj.get(n.id) ?? [];
    if (adj.length >= 2 && adj.every((w) => !w.isClosedCellMember) && n.id.includes('te-tip')) {
      // Split into independent free tips so TE upper & lower panels act as true open branches
      for (let k = 1; k < adj.length; k++) {
        const w = adj[k];
        const freeId = `${n.id}__free_${k}`;
        nodes.push({
          id: freeId,
          label: `${n.label} (Free Edge)`,
          xM: n.xM,
          yM: n.yM,
          boomAreaM2: 0,
        });
        if (w.endNodeId === n.id) w.endNodeId = freeId;
        else if (w.startNodeId === n.id) w.startNodeId = freeId;
      }
    }
  }

  return { nodes, walls };
}

/**
 * Checks structural graph connectivity: returns array of connected node components.
 */
function findConnectedComponents(
  nodes: SolverGraphModel['nodes'],
  walls: SolverGraphWall[]
): string[][] {
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const w of walls) {
    adj.get(w.startNodeId)?.push(w.endNodeId);
    adj.get(w.endNodeId)?.push(w.startNodeId);
  }

  const visited = new Set<string>();
  const comps: string[][] = [];
  for (const n of nodes) {
    if (visited.has(n.id)) continue;
    // Ignore isolated unused nodes if any
    if ((adj.get(n.id)?.length ?? 0) === 0 && n.boomAreaM2 === 0) continue;
    const comp: string[] = [];
    const queue = [n.id];
    visited.add(n.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    comps.push(comp);
  }
  return comps;
}

interface WallFlexSolution {
  /** Base shear flow qb(startNode) of this wall, N/m */
  qStart: number;
  /** Base shear flow qb(endNode) of this wall, N/m */
  qEnd: number;
  /** Integral int_0^L qb(s) / (G*t) ds */
  twistIntegralOverGt: number;
  /** Resultant force x-component int qb * tx ds */
  fxN: number;
  /** Resultant force y-component int qb * ty ds */
  fyN: number;
  /** Resultant CCW moment about origin (0, 0) */
  momentOriginNm: number;
  /** Resultant CCW moment about reference (xRef, yRef) */
  momentRefNm: number;
}

/**
 * Evaluates open-path flexural shear flow qb(s) along a wall given its starting flow qStart,
 * bending shear coefficients kx, ky, and section centroid (cx, cy).
 */
function integrateWallFlexuralProfile(
  w: SolverGraphWall,
  qStart: number,
  kx: number,
  ky: number,
  cx: number,
  cy: number,
  xRef: number,
  yRef: number
): WallFlexSolution {
  let qCur = qStart;
  let twistIntegralOverGt = 0;
  let fxN = 0;
  let fyN = 0;
  let momentOriginNm = 0;
  let momentRefNm = 0;

  for (let i = 0; i < w.polyline.length - 1; i++) {
    const a = w.polyline[i];
    const b = w.polyline[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    if (L <= 1e-12) continue;

    const tx = dx / L;
    const ty = dy / L;
    const x0c = a.x - cx;
    const y0c = a.y - cy;
    const dxc = dx;
    const dyc = dy;

    const c1 = -(ky * y0c + kx * x0c) * w.thicknessM * L;
    const c2 = -0.5 * (ky * dyc + kx * dxc) * w.thicknessM * L;

    for (let g = 0; g < 3; g++) {
      const u = GL3_NODES[g];
      const wt = GL3_WEIGHTS[g] * L;
      const qVal = qCur + c1 * u + c2 * u * u;
      const xPt = a.x + u * dx;
      const yPt = a.y + u * dy;

      twistIntegralOverGt += (qVal / (w.shearModulusPa * w.thicknessM)) * wt;
      fxN += qVal * tx * wt;
      fyN += qVal * ty * wt;
      momentOriginNm += qVal * (xPt * ty - yPt * tx) * wt;
      momentRefNm += qVal * ((xPt - xRef) * ty - (yPt - yRef) * tx) * wt;
    }

    qCur = qCur + c1 + c2;
  }

  return {
    qStart,
    qEnd: qCur,
    twistIntegralOverGt,
    fxN,
    fyN,
    momentOriginNm,
    momentRefNm,
  };
}

/**
 * Solves open-path base flexural shear flow qb(s) on a spanning tree of the wall graph
 * (cutting one edge per cycle with qStart = 0 on cut edges, satisfying nodal Kirchhoff flow
 * conservation with attached boom jumps delta_q = -(ky*y + kx*x)*A_boom).
 */
function solveBaseFlexuralFlow(
  nodes: SolverGraphModel['nodes'],
  walls: SolverGraphWall[],
  inertia: ThinWallInertiaProperties,
  vzN: number,
  vyN: number,
  xRef: number,
  yRef: number
): Map<string, WallFlexSolution> {
  const { centroidXM: cx, centroidYM: cy, ixxM4: ixx, iyyM4: iyy, ixyM4: ixy, detM8: det } =
    inertia;

  const ky = (vyN * iyy - vzN * ixy) / det;
  const kx = (vzN * ixx - vyN * ixy) / det;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, Array<{ wall: SolverGraphWall; other: string }>>();
  for (const n of nodes) adj.set(n.id, []);
  for (const w of walls) {
    adj.get(w.startNodeId)?.push({ wall: w, other: w.endNodeId });
    adj.get(w.endNodeId)?.push({ wall: w, other: w.startNodeId });
  }

  // Build spanning tree per connected component
  const treeWallIds = new Set<string>();
  const visited = new Set<string>();
  const parentEdge = new Map<string, { parentNode: string; wall: SolverGraphWall }>();
  const bfsOrder: string[] = [];

  for (const startNode of nodes) {
    if (visited.has(startNode.id)) continue;
    if ((adj.get(startNode.id)?.length ?? 0) === 0) continue;
    visited.add(startNode.id);
    const queue = [startNode.id];
    while (queue.length > 0) {
      const u = queue.shift()!;
      bfsOrder.push(u);
      for (const edge of adj.get(u) ?? []) {
        if (!visited.has(edge.other)) {
          visited.add(edge.other);
          treeWallIds.add(edge.wall.id);
          parentEdge.set(edge.other, { parentNode: u, wall: edge.wall });
          queue.push(edge.other);
        }
      }
    }
  }

  // Accumulated nodal net injection from cut edges and boom jumps
  const nodalNetInflow = new Map<string, number>();
  for (const n of nodes) {
    const dx = n.xM - cx;
    const dy = n.yM - cy;
    // Boom axial force gradient adds -(ky*dy + kx*dx)*A_boom to outgoing shear flow
    const deltaQBoom = n.boomAreaM2 > 0 ? -(ky * dy + kx * dx) * n.boomAreaM2 : 0;
    nodalNetInflow.set(n.id, deltaQBoom);
  }

  const results = new Map<string, WallFlexSolution>();

  // 1. Solve all non-tree (cut) edges with qStart = 0
  for (const w of walls) {
    if (treeWallIds.has(w.id)) continue;
    const sol = integrateWallFlexuralProfile(w, 0, kx, ky, cx, cy, xRef, yRef);
    results.set(w.id, sol);
    // Cut edge carries qStart=0 out of startNode and qEnd into endNode
    nodalNetInflow.set(w.endNodeId, (nodalNetInflow.get(w.endNodeId) ?? 0) + sol.qEnd);
  }

  // 2. Process tree nodes in reverse BFS order (leaves -> root)
  for (let idx = bfsOrder.length - 1; idx >= 0; idx--) {
    const nodeId = bfsOrder[idx];
    const pInfo = parentEdge.get(nodeId);
    if (!pInfo) continue; // root node of component

    const { parentNode, wall } = pInfo;
    const curInflow = nodalNetInflow.get(nodeId) ?? 0;

    if (wall.endNodeId === nodeId) {
      // Wall enters nodeId from parentNode:
      // To balance nodeId (sum entering = 0): qEnd(wall) + curInflow = 0 => qEnd = -curInflow
      // First compute with qStart=0 to get change deltaQ = qEnd(0), then qStart = -curInflow - deltaQ
      const trial = integrateWallFlexuralProfile(wall, 0, kx, ky, cx, cy, xRef, yRef);
      const qStart = -curInflow - trial.qEnd;
      const sol = integrateWallFlexuralProfile(wall, qStart, kx, ky, cx, cy, xRef, yRef);
      results.set(wall.id, sol);
      // Wall leaves parentNode with qStart => removes qStart from parentNode's inflow
      nodalNetInflow.set(parentNode, (nodalNetInflow.get(parentNode) ?? 0) - sol.qStart);
    } else {
      // Wall leaves nodeId toward parentNode:
      // Outgoing flow qStart must equal curInflow
      const sol = integrateWallFlexuralProfile(wall, curInflow, kx, ky, cx, cy, xRef, yRef);
      results.set(wall.id, sol);
      // Wall enters parentNode with sol.qEnd => adds sol.qEnd to parentNode's inflow
      nodalNetInflow.set(parentNode, (nodalNetInflow.get(parentNode) ?? 0) + sol.qEnd);
    }
  }

  // Sanity guard: ensure nodeMap referenced cleanly
  void nodeMap;
  return results;
}

/**
 * Computes closed-cell redundant flexural flow q0_flex (with zero twist rate theta' = 0)
 * OR full coupled multi-cell system [q0_1, ..., q0_M, theta']^T.
 */
function solveMultiCellCompatibility(
  graph: SolverGraphModel,
  wallMap: Map<string, SolverGraphWall>,
  flexMap: Map<string, WallFlexSolution>,
  mode: 'zero-twist-flex' | 'coupled-torque',
  appliedTorqueRefNm: number
): {
  q0Cells: number[];
  twistRateClosedRadPerM: number;
} {
  const M = graph.cells.length;
  if (M === 0) {
    return { q0Cells: [], twistRateClosedRadPerM: 0 };
  }

  // Build flexibility matrix delta_ij = sum_{w in c_i cap c_j} sigma_{i,w} * sigma_{j,w} * L_w / (G_w * t_w)
  const delta: number[][] = Array.from({ length: M }, () => new Array<number>(M).fill(0));
  const rhsFlex = new Array<number>(M).fill(0);

  for (let i = 0; i < M; i++) {
    const cellI = graph.cells[i];
    const cellISigns = new Map<string, 1 | -1>();
    for (const step of cellI.loopWalls) {
      cellISigns.set(step.wallId, (cellISigns.get(step.wallId) ?? 0) + step.sign as 1 | -1);
      const w = wallMap.get(step.wallId)!;
      const flexSol = flexMap.get(step.wallId);
      if (flexSol) {
        rhsFlex[i] -= step.sign * flexSol.twistIntegralOverGt;
      }
      delta[i][i] += w.lengthM / (w.shearModulusPa * w.thicknessM);
    }

    for (let j = 0; j < M; j++) {
      if (i === j) continue;
      let sharedSum = 0;
      for (const stepJ of graph.cells[j].loopWalls) {
        const signI = cellISigns.get(stepJ.wallId);
        if (signI !== undefined) {
          const w = wallMap.get(stepJ.wallId)!;
          sharedSum += signI * stepJ.sign * (w.lengthM / (w.shearModulusPa * w.thicknessM));
        }
      }
      delta[i][j] = sharedSum;
    }
  }

  if (mode === 'zero-twist-flex') {
    const q0Cells = solveLinearSystem(delta, rhsFlex);
    return { q0Cells, twistRateClosedRadPerM: 0 };
  }

  // Coupled (M+1) x (M+1) system:
  // sum_j delta_ij * q0_j - 2*Am_i * theta' = rhsFlex_i
  // sum_i 2*Am_i * q0_i                    = T_residual
  let baseMomentRef = 0;
  for (const sol of flexMap.values()) {
    baseMomentRef += sol.momentRefNm;
  }

  const A: number[][] = Array.from({ length: M + 1 }, () => new Array<number>(M + 1).fill(0));
  const b = new Array<number>(M + 1).fill(0);

  for (let i = 0; i < M; i++) {
    for (let j = 0; j < M; j++) {
      A[i][j] = delta[i][j];
    }
    A[i][M] = -2 * graph.cells[i].enclosedAreaM2;
    b[i] = rhsFlex[i];

    A[M][i] = 2 * graph.cells[i].enclosedAreaM2;
  }
  b[M] = appliedTorqueRefNm - baseMomentRef;

  const solVec = solveLinearSystem(A, b);
  return {
    q0Cells: solVec.slice(0, M),
    twistRateClosedRadPerM: solVec[M],
  };
}

/**
 * Evaluates wall discretization points, aggregate wall metrics, and stress summary.
 */
function discretizeWallSolution(
  w: SolverGraphWall,
  qStartFlex: number,
  qRedundantFlex: number,
  qTorsion: number,
  kx: number,
  ky: number,
  cx: number,
  cy: number,
  pointsPerSegment = 6
): ShearWallDiscretizationPoint[] {
  const pts: ShearWallDiscretizationPoint[] = [];
  let qOpenCur = qStartFlex;
  let sAccum = 0;

  for (let segIdx = 0; segIdx < w.polyline.length - 1; segIdx++) {
    const a = w.polyline[segIdx];
    const b = w.polyline[segIdx + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    if (L <= 1e-12) continue;

    const tx = dx / L;
    const ty = dy / L;
    const x0c = a.x - cx;
    const y0c = a.y - cy;
    const c1 = -(ky * y0c + kx * x0c) * w.thicknessM * L;
    const c2 = -0.5 * (ky * dy + kx * dx) * w.thicknessM * L;

    const startK = segIdx === 0 ? 0 : 1;
    for (let k = startK; k <= pointsPerSegment; k++) {
      const u = k / pointsPerSegment;
      const qOpen = qOpenCur + c1 * u + c2 * u * u;
      const qFlex = qOpen + qRedundantFlex;
      const qCombined = qFlex + qTorsion;
      const tauMPa = (qCombined / w.thicknessM) * 1e-6;
      pts.push({
        sM: sAccum + u * L,
        xM: a.x + u * dx,
        yM: a.y + u * dy,
        tx,
        ty,
        qOpenNm: qOpen,
        qRedundantFlexNm: qRedundantFlex,
        qFlexuralNm: qFlex,
        qTorsionNm: qTorsion,
        qCombinedNm: qCombined,
        tauMPa,
      });
    }

    qOpenCur = qOpenCur + c1 + c2;
    sAccum += L;
  }

  return pts;
}

/**
 * Master Phase 3 Analytical & Numerical Thin-Walled Shear Flow + Torsion Engine.
 * Works identically on Boeing 737-800 extracted wing sections AND custom benchmark sections.
 */
export function solvePhase3Section(params: {
  graph: SolverGraphModel;
  loadCase: EngineeringLoadCase;
  coordSys: {
    planeOrientation: 'streamwise' | 'normal-to-sweep';
    sweepAngleDeg: number;
    dihedralAngleDeg: number;
    twistDeg: number;
    cosSweepFactor: number;
    originDescription: string;
    xAxisDescription: string;
    yAxisDescription: string;
    stationGlobalPosM: { x: number; y: number; z: number };
  };
  eta: number;
  yM: number;
  localChordM: number;
  effectivePlaneChordM: number;
  principal: PrincipalProperties;
  configHash: string;
  effectiveLengthM: number;
  loadScaleFactor?: number;
}): Phase3SectionResult {
  const {
    graph,
    loadCase,
    coordSys,
    eta,
    yM,
    localChordM,
    effectivePlaneChordM,
    principal,
    configHash,
    effectiveLengthM,
    loadScaleFactor = 1.0,
  } = params;

  const issues: Phase3ValidationIssue[] = [...graph.issues];
  const loadErrs = validateLoadCaseInputs(loadCase);
  for (let i = 0; i < loadErrs.length; i++) {
    issues.push({
      id: `p3-load-err-${i}`,
      severity: 'error',
      code: 'INVALID_LOADS',
      message: loadErrs[i],
      componentIds: [],
    });
  }

  const sanitized = sanitizeOpenTipCycles(graph);
  const workingGraph: SolverGraphModel = {
    ...graph,
    nodes: sanitized.nodes,
    walls: sanitized.walls,
  };

  // Connectivity check
  const connectedComps = findConnectedComponents(workingGraph.nodes, workingGraph.walls);
  if (connectedComps.length > 1) {
    issues.push({
      id: 'p3-disconnected-comps',
      severity: 'error',
      code: 'INVALID_TOPOLOGY',
      message: `Structural cross-section splits into ${connectedComps.length} disconnected load-path islands. Upper/lower skins or spar webs must connect active walls.`,
      componentIds: [],
    });
  }

  const inertia = computeThinWallInertiaProperties(workingGraph);
  if (
    !Number.isFinite(inertia.detM8) ||
    inertia.detM8 <= 1e-18 ||
    inertia.ixxM4 <= 1e-14 ||
    inertia.iyyM4 <= 1e-14
  ) {
    issues.push({
      id: 'p3-singular-inertia',
      severity: 'error',
      code: 'SINGULAR_SYSTEM',
      message:
        'Cross-section thin-walled inertia determinant (Ixx*Iyy - Ixy^2) is zero or collinear; flexural shear flow cannot be resolved.',
      componentIds: [],
    });
  }

  const hasError = !graph.valid || issues.some((i) => i.severity === 'error');
  const buildFailedResult = (
    status: 'calculation-failed' | 'invalid-structural-topology'
  ): Phase3SectionResult => ({
    configHash,
    loadCaseId: loadCase.id,
    loadCaseName: loadCase.name,
    status,
    valid: false,
    topologyClass: graph.topologyClass,
    validationIssues: issues,
    eta,
    yM,
    planeMode: coordSys.planeOrientation,
    localChordM,
    effectivePlaneChordM,
    centroid: { xM: inertia.centroidXM, yM: inertia.centroidYM },
    secondMoments: {
      ixxM4: inertia.ixxM4,
      iyyM4: inertia.iyyM4,
      ixyM4: inertia.ixyM4,
    },
    principal,
    resolvedLoads: {
      referenceSystem: loadCase.referenceSystem,
      appliedPointDescription: 'N/A',
      appliedOriginXM: 0,
      appliedOriginYM: 0,
      vyN: 0,
      vzN: 0,
      appliedTorqueNm: 0,
      torqueAboutShearCenterNm: 0,
      torqueAboutCentroidNm: 0,
      mxNm: 0,
      myNm: 0,
      transformationNote: 'Calculation aborted due to validation/topology errors.',
    },
    shearCenter: {
      xScM: 0,
      yScM: 0,
      offsetFromCentroidXM: 0,
      offsetFromCentroidYM: 0,
      distanceFromCentroidM: 0,
      principalUM: 0,
      principalVM: 0,
      chordwisePct: 0,
      methodDescription: 'Unavailable due to failed calculation.',
    },
    torsion: {
      topologyClass: graph.topologyClass,
      torsionalConstantJM4: 0,
      effectiveGJNm2: 0,
      effectiveShearModulusGPa: 0,
      twistRateRadPerM: 0,
      twistRateDegPerM: 0,
      pureTorsionMaxShearFlowNm: 0,
      pureTorsionMaxStressMPa: 0,
      openBranchesJM4: 0,
      cells: [],
    },
    stressSummary: {
      maxSignedShearFlowNm: 0,
      minSignedShearFlowNm: 0,
      maxAbsShearFlowNm: 0,
      maxShearFlowLocation: { wallId: '', componentName: 'N/A', xM: 0, yM: 0 },
      maxSignedStressMPa: 0,
      minSignedStressMPa: 0,
      maxAbsStressMPa: 0,
      avgAbsStressMPa: 0,
      maxStressLocation: { wallId: '', componentName: 'N/A', xM: 0, yM: 0, valueMPa: 0 },
    },
    walls: [],
    nodes: workingGraph.nodes.map((n) => ({ id: n.id, label: n.label, xM: n.xM, yM: n.yM })),
    booms: workingGraph.booms,
    equilibrium: {
      sumFxN: 0,
      appliedVzN: 0,
      errorFxN: 0,
      relErrorFxPct: 0,
      sumFyN: 0,
      appliedVyN: 0,
      errorFyN: 0,
      relErrorFyPct: 0,
      sumMomentAboutScNm: 0,
      appliedTorqueAboutScNm: 0,
      errorMomentNm: 0,
      relErrorMomentPct: 0,
      maxCellTwistDeviationRadPerM: 0,
      passed: false,
    },
    effectiveLengthM,
    accumulatedTwistAtStationRad: 0,
    accumulatedTwistAtStationDeg: 0,
    assumptions: [],
    computedAt: new Date().toISOString(),
  });

  if (hasError) {
    const isTopoErr = issues.some((i) => i.code === 'INVALID_TOPOLOGY');
    return buildFailedResult(
      isTopoErr ? 'invalid-structural-topology' : 'calculation-failed'
    );
  }

  try {
    const wallMap = new Map(workingGraph.walls.map((w) => [w.id, w]));

    // Map (wallId -> cellSign contributions)
    const wallCellSigns = new Map<string, Array<{ cellIdx: number; sign: 1 | -1 }>>();
    workingGraph.cells.forEach((cell, cIdx) => {
      for (const step of cell.loopWalls) {
        const arr = wallCellSigns.get(step.wallId) ?? [];
        arr.push({ cellIdx: cIdx, sign: step.sign });
        wallCellSigns.set(step.wallId, arr);
      }
    });

    // =========================================================================
    // STEP 1: SHEAR CENTER LOCATION (Unit Vy=1, Unit Vz=1 with theta' = 0)
    // =========================================================================
    const unitVyFlex = solveBaseFlexuralFlow(
      workingGraph.nodes,
      workingGraph.walls,
      inertia,
      0,
      1,
      0,
      0
    );
    const unitVyCompat = solveMultiCellCompatibility(
      workingGraph,
      wallMap,
      unitVyFlex,
      'zero-twist-flex',
      0
    );

    let momentUnitVyOrigin = 0;
    for (const sol of unitVyFlex.values()) momentUnitVyOrigin += sol.momentOriginNm;
    for (let i = 0; i < workingGraph.cells.length; i++) {
      momentUnitVyOrigin += 2 * workingGraph.cells[i].enclosedAreaM2 * unitVyCompat.q0Cells[i];
    }
    const xScM = momentUnitVyOrigin; // V_y = 1 => M_0 = x_sc * 1

    const unitVzFlex = solveBaseFlexuralFlow(
      workingGraph.nodes,
      workingGraph.walls,
      inertia,
      1,
      0,
      0,
      0
    );
    const unitVzCompat = solveMultiCellCompatibility(
      workingGraph,
      wallMap,
      unitVzFlex,
      'zero-twist-flex',
      0
    );

    let momentUnitVzOrigin = 0;
    for (const sol of unitVzFlex.values()) momentUnitVzOrigin += sol.momentOriginNm;
    for (let i = 0; i < workingGraph.cells.length; i++) {
      momentUnitVzOrigin += 2 * workingGraph.cells[i].enclosedAreaM2 * unitVzCompat.q0Cells[i];
    }
    const yScM = -momentUnitVzOrigin; // V_z = 1 => M_0 = -y_sc * 1

    const offsetX = xScM - inertia.centroidXM;
    const offsetY = yScM - inertia.centroidYM;
    const distCentroid = Math.hypot(offsetX, offsetY);

    // Transform offset vector into principal axes frame (I1 at principalAngleRad)
    const cosP = Math.cos(principal.principalAngleRad);
    const sinP = Math.sin(principal.principalAngleRad);
    const principalUM = offsetX * cosP + offsetY * sinP;
    const principalVM = -offsetX * sinP + offsetY * cosP;

    const shearCenter: ShearCenterResult = {
      xScM,
      yScM,
      offsetFromCentroidXM: offsetX,
      offsetFromCentroidYM: offsetY,
      distanceFromCentroidM: distCentroid,
      principalUM,
      principalVM,
      chordwisePct: (xScM / Math.max(1e-6, effectivePlaneChordM)) * 100,
      methodDescription:
        workingGraph.cells.length === 0
          ? 'Open-section flexural moment equivalence (θ′ = 0, q₀ = 0).'
          : `Multi-cell twist compatibility (θ′ = 0 across ${workingGraph.cells.length} enclosed cell${workingGraph.cells.length > 1 ? 's' : ''}) with flexural moment equivalence about LE datum.`,
    };

    // =========================================================================
    // STEP 2: TORSIONAL CONSTANT J & EFFECTIVE STIFFNESS (GJ)_eff
    // =========================================================================
    let openGJ = 0;
    let weightedGNum = 0;
    let weightedGDen = 0;
    for (const w of workingGraph.walls) {
      weightedGNum += w.shearModulusPa * w.thicknessM * w.lengthM;
      weightedGDen += w.thicknessM * w.lengthM;
      if (!w.isClosedCellMember) {
        openGJ += (w.shearModulusPa * w.lengthM * Math.pow(w.thicknessM, 3)) / 3;
      }
    }
    const gEffPa = weightedGDen > 0 ? weightedGNum / weightedGDen : 27e9;
    const openBranchesJM4 = openGJ / gEffPa;

    let closedGJ = 0;
    let unitTorqueClosedQ0 = new Array<number>(workingGraph.cells.length).fill(0);
    if (workingGraph.cells.length > 0) {
      const zeroFlex = new Map<string, WallFlexSolution>();
      const unitTCompat = solveMultiCellCompatibility(
        workingGraph,
        wallMap,
        zeroFlex,
        'coupled-torque',
        1.0
      );
      if (Math.abs(unitTCompat.twistRateClosedRadPerM) <= 1e-18) {
        throw new Error('Zero closed-cell twist rate under unit torque (degenerate cell area).');
      }
      closedGJ = 1.0 / unitTCompat.twistRateClosedRadPerM;
      unitTorqueClosedQ0 = unitTCompat.q0Cells;
    }

    const effectiveGJNm2 = closedGJ + openGJ;
    const torsionalConstantJM4 = effectiveGJNm2 / gEffPa;

    // =========================================================================
    // STEP 3: RESOLVE EXTERNAL LOADS & SUPERPOSE FLEXURAL + TORSIONAL FLOWS
    // =========================================================================
    const resolvedLoads = resolveSectionLoads(
      loadCase,
      coordSys,
      { xM: inertia.centroidXM, yM: inertia.centroidYM },
      { xM: xScM, yM: yScM },
      loadScaleFactor
    );

    // A) Pure Flexural component acting through Shear Center (theta'_flex = 0)
    const loadFlexMap = solveBaseFlexuralFlow(
      workingGraph.nodes,
      workingGraph.walls,
      inertia,
      resolvedLoads.vzN,
      resolvedLoads.vyN,
      xScM,
      yScM
    );
    const flexCompat = solveMultiCellCompatibility(
      workingGraph,
      wallMap,
      loadFlexMap,
      'zero-twist-flex',
      0
    );

    // B) Torsional component carrying T_sc = T_app + shear eccentricity about SC
    const closedTorqueShare = effectiveGJNm2 > 0 ? closedGJ / effectiveGJNm2 : 0;
    const twistRateRadPerM =
      effectiveGJNm2 > 0 ? resolvedLoads.torqueAboutShearCenterNm / effectiveGJNm2 : 0;
    const twistRateDegPerM = (twistRateRadPerM * 180) / Math.PI;
    const torqueClosedCarriedNm = resolvedLoads.torqueAboutShearCenterNm * closedTorqueShare;
    const q0TorsionCells = unitTorqueClosedQ0.map((qUnit) => qUnit * torqueClosedCarriedNm);

    // Closed cell summaries + twist compatibility check
    const cellResults: ClosedCellShearResult[] = workingGraph.cells.map((c, idx) => {
      const q0Flex = flexCompat.q0Cells[idx] ?? 0;
      const q0Tor = q0TorsionCells[idx] ?? 0;
      const q0Tot = q0Flex + q0Tor;
      const torqueCarriedNm = 2 * c.enclosedAreaM2 * q0Tor;
      const torqueSharePct =
        Math.abs(resolvedLoads.torqueAboutShearCenterNm) > 1e-6
          ? (torqueCarriedNm / resolvedLoads.torqueAboutShearCenterNm) * 100
          : (unitTorqueClosedQ0[idx] * 2 * c.enclosedAreaM2) * 100;

      // Single-cell equivalent J = 4*Am^2 / sum(ds/t)
      let sumDsOverT = 0;
      let cellTwistInt = 0;
      for (const step of c.loopWalls) {
        const w = wallMap.get(step.wallId)!;
        sumDsOverT += w.lengthM / w.thicknessM;
        // Total wall shear flow along wall direction
        const signs = wallCellSigns.get(step.wallId) ?? [];
        const wallQ0Tot = signs.reduce(
          (acc, s) => acc + s.sign * ((flexCompat.q0Cells[s.cellIdx] ?? 0) + (q0TorsionCells[s.cellIdx] ?? 0)),
          0
        );
        const fSol = loadFlexMap.get(step.wallId)!;
        cellTwistInt +=
          step.sign *
          (fSol.twistIntegralOverGt + (wallQ0Tot * w.lengthM) / (w.shearModulusPa * w.thicknessM));
      }
      const cellTwistRate = cellTwistInt / (2 * c.enclosedAreaM2);
      const cellIndividualJM4 =
        sumDsOverT > 0 ? (4 * c.enclosedAreaM2 * c.enclosedAreaM2) / sumDsOverT : 0;

      return {
        cellId: c.id,
        name: c.name,
        enclosedAreaM2: c.enclosedAreaM2,
        perimeterM: c.perimeterM,
        wallIds: c.loopWalls.map((s) => s.wallId),
        q0FlexuralNm: q0Flex,
        qTorsionCellNm: q0Tor,
        q0TotalNm: q0Tot,
        torqueCarriedNm,
        torqueSharePct,
        cellTwistRateRadPerM: cellTwistRate,
        cellIndividualJM4,
      };
    });

    // =========================================================================
    // STEP 4: WALL RESULTS, EQUILIBRIUM VERIFICATION & STRESS SUMMARY
    // =========================================================================
    const ky = (resolvedLoads.vyN * inertia.iyyM4 - resolvedLoads.vzN * inertia.ixyM4) / inertia.detM8;
    const kx = (resolvedLoads.vzN * inertia.ixxM4 - resolvedLoads.vyN * inertia.ixyM4) / inertia.detM8;

    let sumFxN = 0;
    let sumFyN = 0;
    let sumMomentScNm = 0;

    let maxSignedQ = -Infinity;
    let minSignedQ = Infinity;
    let maxAbsQ = 0;
    let maxQLoc = { wallId: '', componentName: '', xM: 0, yM: 0 };

    let maxSignedTau = -Infinity;
    let minSignedTau = Infinity;
    let maxAbsTau = 0;
    let maxStressLoc = { wallId: '', componentName: '', xM: 0, yM: 0, valueMPa: 0 };
    let sumAbsTauLen = 0;
    let totalWallLen = 0;
    let maxPureTorQ = 0;
    let maxPureTorTau = 0;

    const wallResults: ShearWallResult[] = workingGraph.walls.map((w) => {
      const fSol = loadFlexMap.get(w.id)!;
      const signs = wallCellSigns.get(w.id) ?? [];
      const qRedFlex = signs.reduce(
        (acc, s) => acc + s.sign * (flexCompat.q0Cells[s.cellIdx] ?? 0),
        0
      );
      const qTor = signs.reduce(
        (acc, s) => acc + s.sign * (q0TorsionCells[s.cellIdx] ?? 0),
        0
      );

      // Accumulate exact global equilibrium integrals over wall
      sumFxN += fSol.fxN;
      sumFyN += fSol.fyN;
      sumMomentScNm += fSol.momentRefNm;

      const pts = discretizeWallSolution(
        w,
        fSol.qStart,
        qRedFlex,
        qTor,
        kx,
        ky,
        inertia.centroidXM,
        inertia.centroidYM,
        6
      );

      // Integrate closed-cell loop constant contribution to Fx, Fy, M_sc using 3-pt GL
      const qConstTot = qRedFlex + qTor;
      for (let i = 0; i < w.polyline.length - 1; i++) {
        const a = w.polyline[i];
        const b = w.polyline[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const L = Math.hypot(dx, dy);
        if (L <= 1e-12) continue;
        sumFxN += qConstTot * dx;
        sumFyN += qConstTot * dy;
        sumMomentScNm +=
          qConstTot * ((0.5 * (a.x + b.x) - xScM) * dy - (0.5 * (a.y + b.y) - yScM) * dx);
      }

      // If open section or mixed open branch under torsion, include Saint-Venant surface max shear stress
      // note: q_SV = 0 net across thickness, tau_max_SV = G * theta' * t
      const svMaxTauMPa =
        !w.isClosedCellMember ? Math.abs(w.shearModulusPa * twistRateRadPerM * w.thicknessM) * 1e-6 : 0;

      let sumQOpen = 0;
      let sumQFlex = 0;
      let sumQComb = 0;
      let sumAbsTau = 0;
      let wMaxSignedQ = -Infinity;
      let wMinSignedQ = Infinity;
      let wMaxAbsQ = 0;
      let wMaxSignedTau = -Infinity;
      let wMinSignedTau = Infinity;
      let wMaxAbsTau = 0;

      for (const p of pts) {
        const effTau = p.tauMPa + (p.tauMPa >= 0 ? svMaxTauMPa : -svMaxTauMPa);
        sumQOpen += p.qOpenNm;
        sumQFlex += p.qFlexuralNm;
        sumQComb += p.qCombinedNm;
        sumAbsTau += Math.abs(effTau);

        if (p.qCombinedNm > wMaxSignedQ) wMaxSignedQ = p.qCombinedNm;
        if (p.qCombinedNm < wMinSignedQ) wMinSignedQ = p.qCombinedNm;
        if (Math.abs(p.qCombinedNm) > wMaxAbsQ) wMaxAbsQ = Math.abs(p.qCombinedNm);

        if (effTau > wMaxSignedTau) wMaxSignedTau = effTau;
        if (effTau < wMinSignedTau) wMinSignedTau = effTau;
        if (Math.abs(effTau) > wMaxAbsTau) wMaxAbsTau = Math.abs(effTau);

        if (p.qCombinedNm > maxSignedQ) maxSignedQ = p.qCombinedNm;
        if (p.qCombinedNm < minSignedQ) minSignedQ = p.qCombinedNm;
        if (Math.abs(p.qCombinedNm) >= maxAbsQ) {
          maxAbsQ = Math.abs(p.qCombinedNm);
          maxQLoc = {
            wallId: w.id,
            componentName: w.componentName,
            xM: p.xM,
            yM: p.yM,
          };
        }

        if (effTau > maxSignedTau) maxSignedTau = effTau;
        if (effTau < minSignedTau) minSignedTau = effTau;
        if (Math.abs(effTau) >= maxAbsTau) {
          maxAbsTau = Math.abs(effTau);
          maxStressLoc = {
            wallId: w.id,
            componentName: w.componentName,
            xM: p.xM,
            yM: p.yM,
            valueMPa: effTau,
          };
        }
      }

      if (Math.abs(qTor) > maxPureTorQ) maxPureTorQ = Math.abs(qTor);
      const wallPureTorTau =
        w.isClosedCellMember
          ? (Math.abs(qTor) / w.thicknessM) * 1e-6
          : svMaxTauMPa;
      if (wallPureTorTau > maxPureTorTau) maxPureTorTau = wallPureTorTau;

      const nPts = Math.max(1, pts.length);
      const qCombAvg = sumQComb / nPts;
      const tauAvg = sumAbsTau / nPts;
      sumAbsTauLen += tauAvg * w.lengthM;
      totalWallLen += w.lengthM;

      const midIdx = Math.floor(pts.length / 2);
      return {
        wallId: w.id,
        componentId: w.componentId,
        componentName: w.componentName,
        componentType: w.componentType,
        materialRef: w.materialRef,
        shearModulusGPa: w.shearModulusGPa,
        startNodeId: w.startNodeId,
        endNodeId: w.endNodeId,
        thicknessM: w.thicknessM,
        lengthM: w.lengthM,
        isClosedCellMember: w.isClosedCellMember,
        cellIds: w.cellIds,
        startPoint: w.polyline[0],
        endPoint: w.polyline[w.polyline.length - 1],
        midPoint: pts[midIdx]
          ? { x: pts[midIdx].xM, y: pts[midIdx].yM }
          : w.polyline[0],
        points: pts,
        qOpenAvgNm: sumQOpen / nPts,
        qFlexuralAvgNm: sumQFlex / nPts,
        qTorsionAvgNm: qTor,
        qCombinedAvgNm: qCombAvg,
        qMaxSignedNm: Number.isFinite(wMaxSignedQ) ? wMaxSignedQ : 0,
        qMinSignedNm: Number.isFinite(wMinSignedQ) ? wMinSignedQ : 0,
        qMaxAbsNm: wMaxAbsQ,
        tauMaxAbsMPa: wMaxAbsTau,
        tauMinSignedMPa: Number.isFinite(wMinSignedTau) ? wMinSignedTau : 0,
        tauMaxSignedMPa: Number.isFinite(wMaxSignedTau) ? wMaxSignedTau : 0,
        tauAvgAbsMPa: tauAvg,
        flowDirectionSign: Math.abs(qCombAvg) < 1e-5 ? 0 : qCombAvg > 0 ? 1 : -1,
      };
    });

    // Saint-Venant pure open-section torque contribution adds openGJ * twistRate to moment equilibrium
    sumMomentScNm += openGJ * twistRateRadPerM;

    const errFx = Math.abs(sumFxN - resolvedLoads.vzN);
    const errFy = Math.abs(sumFyN - resolvedLoads.vyN);
    const errM = Math.abs(sumMomentScNm - resolvedLoads.torqueAboutShearCenterNm);
    const relFxPct =
      Math.abs(resolvedLoads.vzN) > 1e-3 ? (errFx / Math.abs(resolvedLoads.vzN)) * 100 : errFx * 100;
    const relFyPct =
      Math.abs(resolvedLoads.vyN) > 1e-3 ? (errFy / Math.abs(resolvedLoads.vyN)) * 100 : errFy * 100;
    const relMPct =
      Math.abs(resolvedLoads.torqueAboutShearCenterNm) > 1e-3
        ? (errM / Math.abs(resolvedLoads.torqueAboutShearCenterNm)) * 100
        : errM * 100;

    let maxTwistDev = 0;
    for (const c of cellResults) {
      maxTwistDev = Math.max(maxTwistDev, Math.abs(c.cellTwistRateRadPerM - twistRateRadPerM));
    }

    const eqPassed =
      errFx <= Math.max(1e-3, Math.abs(resolvedLoads.vzN) * 0.005) &&
      errFy <= Math.max(1e-3, Math.abs(resolvedLoads.vyN) * 0.005) &&
      errM <= Math.max(1e-3, Math.abs(resolvedLoads.torqueAboutShearCenterNm) * 0.005) &&
      maxTwistDev <= Math.max(1e-6, Math.abs(twistRateRadPerM) * 0.005);

    if (!eqPassed) {
      issues.push({
        id: 'p3-eq-warn',
        severity: 'warning',
        code: 'EQUILIBRIUM_MISMATCH',
        message: `Equilibrium residual exceeded 0.5%: ΔFx=${errFx.toFixed(2)} N, ΔFy=${errFy.toFixed(2)} N, ΔM=${errM.toFixed(2)} N·m.`,
        componentIds: [],
      });
    }

    const torsion: TorsionSectionResult = {
      topologyClass: workingGraph.topologyClass,
      torsionalConstantJM4,
      effectiveGJNm2,
      effectiveShearModulusGPa: gEffPa * 1e-9,
      twistRateRadPerM,
      twistRateDegPerM,
      pureTorsionMaxShearFlowNm: maxPureTorQ,
      pureTorsionMaxStressMPa: maxPureTorTau,
      openBranchesJM4,
      cells: cellResults,
    };

    const avgAbsStressMPa = totalWallLen > 0 ? sumAbsTauLen / totalWallLen : 0;

    return {
      configHash,
      loadCaseId: loadCase.id,
      loadCaseName: loadCase.name,
      status: 'updated',
      valid: true,
      topologyClass: workingGraph.topologyClass,
      validationIssues: issues,
      eta,
      yM,
      planeMode: coordSys.planeOrientation,
      localChordM,
      effectivePlaneChordM,
      centroid: { xM: inertia.centroidXM, yM: inertia.centroidYM },
      secondMoments: {
        ixxM4: inertia.ixxM4,
        iyyM4: inertia.iyyM4,
        ixyM4: inertia.ixyM4,
      },
      principal,
      resolvedLoads,
      shearCenter,
      torsion,
      stressSummary: {
        maxSignedShearFlowNm: Number.isFinite(maxSignedQ) ? maxSignedQ : 0,
        minSignedShearFlowNm: Number.isFinite(minSignedQ) ? minSignedQ : 0,
        maxAbsShearFlowNm: maxAbsQ,
        maxShearFlowLocation: maxQLoc,
        maxSignedStressMPa: Number.isFinite(maxSignedTau) ? maxSignedTau : 0,
        minSignedStressMPa: Number.isFinite(minSignedTau) ? minSignedTau : 0,
        maxAbsStressMPa: maxAbsTau,
        avgAbsStressMPa,
        maxStressLocation: maxStressLoc,
      },
      walls: wallResults,
      nodes: workingGraph.nodes.map((n) => ({ id: n.id, label: n.label, xM: n.xM, yM: n.yM })),
      booms: workingGraph.booms,
      equilibrium: {
        sumFxN,
        appliedVzN: resolvedLoads.vzN,
        errorFxN: errFx,
        relErrorFxPct: relFxPct,
        sumFyN,
        appliedVyN: resolvedLoads.vyN,
        errorFyN: errFy,
        relErrorFyPct: relFyPct,
        sumMomentAboutScNm: sumMomentScNm,
        appliedTorqueAboutScNm: resolvedLoads.torqueAboutShearCenterNm,
        errorMomentNm: errM,
        relErrorMomentPct: relMPct,
        maxCellTwistDeviationRadPerM: maxTwistDev,
        passed: eqPassed,
      },
      effectiveLengthM,
      accumulatedTwistAtStationRad: twistRateRadPerM * yM,
      accumulatedTwistAtStationDeg: ((twistRateRadPerM * yM) * 180) / Math.PI,
      assumptions: [
        'Thin-walled beam theory (q = τ · t) with asymmetric section coupling (Ixx, Iyy, Ixy).',
        'Spar caps, longitudinal stringers, and corner reinforcements carry axial bending inertia as concentrated booms at wall attachment nodes; skins & spar webs carry shear flow.',
        workingGraph.cells.length > 0
          ? `Closed-cell torsional stiffness & multi-cell shear flow solved via coupled Bredt-Batho compatibility (equal twist rate θ′ across ${workingGraph.cells.length} cell${workingGraph.cells.length > 1 ? 's' : ''}).`
          : 'Open-section Saint-Venant torsion theory (J = Σ ⅓ b·t³; q₀ = 0).',
        'No material failure criteria, allowable stress checks, buckling, or FEA performed (Phase 3 scope).',
      ],
      computedAt: new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Phase 3 numerical solver failure.';
    issues.push({
      id: 'p3-solver-exception',
      severity: 'error',
      code: 'SINGULAR_SYSTEM',
      message: msg,
      componentIds: [],
    });
    return buildFailedResult('calculation-failed');
  }
}
