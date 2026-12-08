import { MATERIALS_DATABASE } from '../../data/materialsDatabase';
import {
  Point2D,
  PrincipalProperties,
  SectionComponentType,
} from '../../types/analysis';
import { MaterialId } from '../../types/engineering';
import {
  EngineeringLoadCase,
  Phase3SectionResult,
  SectionTopologyClass,
} from '../../types/phase3';
import { computePrincipalAxes } from '../PrincipalAxesCalculator';
import { computeSimplePolygonMoments } from '../SectionGeometry';
import {
  SolverClosedCell,
  SolverGraphModel,
  SolverGraphNode,
  SolverGraphWall,
} from './SectionGraphBuilder';
import {
  computeThinWallInertiaProperties,
  solvePhase3Section,
} from './ShearTorsionSolver';

export interface CustomWallInput {
  id: string;
  componentName: string;
  componentType?: SectionComponentType;
  materialId?: MaterialId;
  startNodeId: string;
  endNodeId: string;
  thicknessM: number;
  polyline?: Point2D[];
  cellIds?: string[];
}

export interface CustomCellInput {
  id: string;
  name: string;
  /** Ordered CCW wall traversals around cell boundary */
  loopWalls: Array<{ wallId: string; sign: 1 | -1 }>;
}

export interface CustomSectionInput {
  nodes: Array<{ id: string; label?: string; xM: number; yM: number; boomAreaM2?: number }>;
  walls: CustomWallInput[];
  cells: CustomCellInput[];
  loadCase: EngineeringLoadCase;
  effectiveLengthM?: number;
}

function polylineLength(pts: Point2D[]): number {
  let l = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    l += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return l;
}

export function solveCustomThinWalledSection(input: CustomSectionInput): Phase3SectionResult {
  const nodes: SolverGraphNode[] = input.nodes.map((n) => ({
    id: n.id,
    label: n.label ?? n.id,
    xM: n.xM,
    yM: n.yM,
    boomAreaM2: n.boomAreaM2 ?? 0,
  }));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const walls: SolverGraphWall[] = [];
  for (const w of input.walls) {
    const s = nodeMap.get(w.startNodeId);
    const e = nodeMap.get(w.endNodeId);
    const poly = w.polyline ?? (s && e ? [{ x: s.xM, y: s.yM }, { x: e.xM, y: e.yM }] : []);
    const matId = w.materialId ?? 'al-7075-t6';
    const gGPa =
      input.loadCase.materialMode === 'uniform-override'
        ? input.loadCase.uniformShearModulusGPa
        : MATERIALS_DATABASE[matId].shearModulusGPa;
    walls.push({
      id: w.id,
      originalWallId: w.id,
      componentId: w.id,
      componentName: w.componentName,
      componentType: w.componentType ?? 'spar-web',
      materialRef: matId,
      shearModulusGPa: gGPa,
      shearModulusPa: gGPa * 1e9,
      startNodeId: w.startNodeId,
      endNodeId: w.endNodeId,
      thicknessM: w.thicknessM,
      polyline: poly,
      lengthM: polylineLength(poly),
      isClosedCellMember: (w.cellIds?.length ?? 0) > 0,
      cellIds: w.cellIds ?? [],
    });
  }

  const wallMap = new Map(walls.map((w) => [w.id, w]));
  const cells: SolverClosedCell[] = input.cells.map((c) => {
    const poly: Point2D[] = [];
    let perim = 0;
    for (const step of c.loopWalls) {
      const w = wallMap.get(step.wallId)!;
      perim += w.lengthM;
      const pts = step.sign === 1 ? w.polyline : [...w.polyline].reverse();
      for (let i = 0; i < pts.length - 1; i++) poly.push(pts[i]);
    }
    const signedArea = computeSimplePolygonMoments(poly).areaM2;
    const loop =
      signedArea < 0
        ? [...c.loopWalls].reverse().map((s) => ({ wallId: s.wallId, sign: (s.sign === 1 ? -1 : 1) as 1 | -1 }))
        : c.loopWalls;
    return {
      id: c.id,
      name: c.name,
      enclosedAreaM2: Math.abs(signedArea),
      perimeterM: perim,
      loopWalls: loop,
    };
  });

  const hasOpen = walls.some((w) => !w.isClosedCellMember);
  let topologyClass: SectionTopologyClass = 'open';
  if (cells.length === 1 && !hasOpen) topologyClass = 'single-cell';
  else if (cells.length > 1 && !hasOpen) topologyClass = 'multi-cell';
  else if (cells.length >= 1 && hasOpen) topologyClass = 'mixed-open-closed';

  const graph: SolverGraphModel = {
    valid: true,
    topologyClass,
    issues: [],
    nodes,
    walls,
    cells,
    booms: [],
    originalWallOrder: walls.map((w) => w.id),
  };

  const inertia = computeThinWallInertiaProperties(graph);
  const principal: PrincipalProperties = computePrincipalAxes(
    inertia.ixxM4,
    inertia.iyyM4,
    inertia.ixyM4
  );

  return solvePhase3Section({
    graph,
    loadCase: input.loadCase,
    coordSys: {
      planeOrientation: 'streamwise',
      sweepAngleDeg: 0,
      dihedralAngleDeg: 0,
      twistDeg: 0,
      cosSweepFactor: 1,
      originDescription: 'Custom Benchmark Origin',
      xAxisDescription: '+X horizontal',
      yAxisDescription: '+Y vertical',
      stationGlobalPosM: { x: 0, y: 0, z: 0 },
    },
    eta: 0.5,
    yM: (input.effectiveLengthM ?? 10) * 0.5,
    localChordM: 1,
    effectivePlaneChordM: 1,
    principal,
    configHash: 'benchmark',
    effectiveLengthM: input.effectiveLengthM ?? 10,
  });
}
