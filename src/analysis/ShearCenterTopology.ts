import {
  EnclosedCellDescriptor,
  Point2D,
  ShearCenterTopologyFramework,
  TopologyNode,
  TopologyWallSegment,
} from '../types/analysis';
import { computeSimplePolygonMoments } from './SectionGeometry';

export interface TopologyInputStation {
  hasLeadingEdgeSkin: boolean;
  hasTrailingEdgeSkin: boolean;
  hasUpperBoxSkin: boolean;
  hasLowerBoxSkin: boolean;
  hasMidSpar: boolean;
  leadingEdgeWallPts: Point2D[];
  upperBoxWallPts: Point2D[];
  lowerBoxWallPts: Point2D[];
  upperTeWallPts: Point2D[];
  lowerTeWallPts: Point2D[];
  frontSparTop: Point2D;
  frontSparBot: Point2D;
  midSparTop?: Point2D;
  midSparBot?: Point2D;
  rearSparTop: Point2D;
  rearSparBot: Point2D;
  upperSkinThicknessM: number;
  lowerSkinThicknessM: number;
  leSkinThicknessM: number;
  teSkinThicknessM: number;
  sparWebThicknessM: number;
}

function polylineLength(pts: Point2D[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return len;
}

function splitPolylineAtX(
  pts: Point2D[],
  targetX: number,
  fallbackPt: Point2D
): { fwd: Point2D[]; aft: Point2D[]; splitPt: Point2D } {
  if (pts.length < 2) {
    return { fwd: [fallbackPt], aft: [fallbackPt], splitPt: fallbackPt };
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    if (targetX >= minX - 1e-12 && targetX <= maxX + 1e-12) {
      const dx = b.x - a.x;
      const t = Math.abs(dx) > 1e-12 ? Math.max(0, Math.min(1, (targetX - a.x) / dx)) : 0.5;
      const splitPt: Point2D = {
        x: a.x + t * dx,
        y: a.y + t * (b.y - a.y),
      };
      const fwd = [...pts.slice(0, i + 1)];
      if (Math.hypot(fwd[fwd.length - 1].x - splitPt.x, fwd[fwd.length - 1].y - splitPt.y) > 1e-9) {
        fwd.push(splitPt);
      }
      const aft = [splitPt, ...pts.slice(i + 1)];
      if (
        aft.length >= 2 &&
        Math.hypot(aft[0].x - aft[1].x, aft[0].y - aft[1].y) <= 1e-9
      ) {
        aft.splice(1, 1);
      }
      return { fwd, aft, splitPt };
    }
  }
  const fwd = [...pts.filter((p) => p.x <= targetX), fallbackPt];
  const aft = [fallbackPt, ...pts.filter((p) => p.x >= targetX)];
  return { fwd, aft, splitPt: fallbackPt };
}

/**
 * Builds the geometric wall-midline, junction node, and enclosed cell topology framework
 * required by Phase 3 (Shear Flow & Shear Center Analysis).
 * NOTE: Strictly geometric topology only — does NOT compute shear center or shear flow.
 */
export function buildShearCenterTopologyFramework(
  input: TopologyInputStation
): ShearCenterTopologyFramework {
  const nodesMap = new Map<string, TopologyNode>();
  const addNode = (id: string, label: string, pt: Point2D) => {
    if (!nodesMap.has(id)) {
      nodesMap.set(id, {
        id,
        label,
        xM: pt.x,
        yM: pt.y,
        connectedWallIds: [],
      });
    }
  };

  addNode('n-front-top', 'Front Spar Upper Junction', input.frontSparTop);
  addNode('n-front-bot', 'Front Spar Lower Junction', input.frontSparBot);
  addNode('n-rear-top', 'Rear Spar Upper Junction', input.rearSparTop);
  addNode('n-rear-bot', 'Rear Spar Lower Junction', input.rearSparBot);

  const midUpperSplit =
    input.hasMidSpar && input.midSparTop
      ? splitPolylineAtX(input.upperBoxWallPts, input.midSparTop.x, input.midSparTop)
      : null;
  const midLowerSplit =
    input.hasMidSpar && input.midSparBot
      ? splitPolylineAtX(input.lowerBoxWallPts, input.midSparBot.x, input.midSparBot)
      : null;

  if (input.hasMidSpar && midUpperSplit && midLowerSplit) {
    addNode('n-mid-top', 'Intermediate Spar Upper Junction', midUpperSplit.splitPt);
    addNode('n-mid-bot', 'Intermediate Spar Lower Junction', midLowerSplit.splitPt);
  }

  if (input.hasTrailingEdgeSkin && input.upperTeWallPts.length > 0) {
    const teTip = input.upperTeWallPts[input.upperTeWallPts.length - 1];
    addNode('n-te-tip', 'Trailing Edge Tip', teTip);
  }

  const walls: TopologyWallSegment[] = [];
  const pushWall = (
    id: string,
    componentId: string,
    startNodeId: string,
    endNodeId: string,
    thicknessM: number,
    polyline: Point2D[],
    cellIds: string[]
  ) => {
    const lengthM = polylineLength(polyline);
    if (lengthM <= 1e-9 || polyline.length < 2) return;
    walls.push({
      id,
      componentId,
      startNodeId,
      endNodeId,
      thicknessM,
      lengthM,
      isClosedCellMember: cellIds.length > 0,
      cellIds,
      polyline,
    });
    nodesMap.get(startNodeId)?.connectedWallIds.push(id);
    nodesMap.get(endNodeId)?.connectedWallIds.push(id);
  };

  const closedCells: EnclosedCellDescriptor[] = [];
  const openWallIds: string[] = [];

  // 1. Front Spar Web
  const frontCellIds = [
    ...(input.hasLeadingEdgeSkin ? ['cell-d-nose'] : []),
    ...(input.hasUpperBoxSkin && input.hasLowerBoxSkin
      ? [input.hasMidSpar ? 'cell-box-fwd' : 'cell-box-main']
      : []),
  ];
  pushWall(
    'wall-front-spar',
    'front-spar-web',
    'n-front-bot',
    'n-front-top',
    input.sparWebThicknessM,
    [input.frontSparBot, input.frontSparTop],
    frontCellIds
  );

  // 2. Leading Edge D-Nose Cell (if LE skin is active)
  if (input.hasLeadingEdgeSkin && input.leadingEdgeWallPts.length >= 3) {
    pushWall(
      'wall-le-skin',
      'leading-edge',
      'n-front-top',
      'n-front-bot',
      input.leSkinThicknessM,
      input.leadingEdgeWallPts,
      ['cell-d-nose']
    );
    const poly = [input.frontSparBot, ...input.leadingEdgeWallPts];
    const m = computeSimplePolygonMoments(poly);
    const area = Math.abs(m.areaM2);
    const perim =
      polylineLength(input.leadingEdgeWallPts) +
      polylineLength([input.frontSparBot, input.frontSparTop]);
    closedCells.push({
      id: 'cell-d-nose',
      name: 'Cell 1 — Leading-Edge D-Nose',
      wallIds: ['wall-le-skin', 'wall-front-spar'],
      boundaryPolygon: poly,
      enclosedAreaM2: area,
      perimeterM: perim,
    });
  }

  // 3. Main Wing Box Cell(s)
  if (input.hasUpperBoxSkin && input.hasLowerBoxSkin) {
    if (input.hasMidSpar && midUpperSplit && midLowerSplit) {
      const upFwd = midUpperSplit.fwd;
      const upAft = midUpperSplit.aft;
      const loFwd = midLowerSplit.fwd;
      const loAft = midLowerSplit.aft;
      const midTopPt = midUpperSplit.splitPt;
      const midBotPt = midLowerSplit.splitPt;

      pushWall(
        'wall-upper-fwd',
        'upper-skin',
        'n-front-top',
        'n-mid-top',
        input.upperSkinThicknessM,
        upFwd,
        ['cell-box-fwd']
      );
      pushWall(
        'wall-lower-fwd',
        'lower-skin',
        'n-front-bot',
        'n-mid-bot',
        input.lowerSkinThicknessM,
        loFwd,
        ['cell-box-fwd']
      );
      pushWall(
        'wall-mid-spar',
        'mid-spar-web',
        'n-mid-bot',
        'n-mid-top',
        input.sparWebThicknessM,
        [midBotPt, midTopPt],
        ['cell-box-fwd', 'cell-box-aft']
      );
      pushWall(
        'wall-upper-aft',
        'upper-skin',
        'n-mid-top',
        'n-rear-top',
        input.upperSkinThicknessM,
        upAft,
        ['cell-box-aft']
      );
      pushWall(
        'wall-lower-aft',
        'lower-skin',
        'n-mid-bot',
        'n-rear-bot',
        input.lowerSkinThicknessM,
        loAft,
        ['cell-box-aft']
      );

      const polyFwd = [...upFwd, ...[...loFwd].reverse()];
      const mFwd = computeSimplePolygonMoments(polyFwd);
      closedCells.push({
        id: 'cell-box-fwd',
        name: 'Forward Wing-Box Cell',
        wallIds: ['wall-front-spar', 'wall-upper-fwd', 'wall-mid-spar', 'wall-lower-fwd'],
        boundaryPolygon: polyFwd,
        enclosedAreaM2: Math.abs(mFwd.areaM2),
        perimeterM:
          polylineLength(upFwd) +
          polylineLength(loFwd) +
          polylineLength([input.frontSparBot, input.frontSparTop]) +
          polylineLength([midBotPt, midTopPt]),
      });

      const polyAft = [...upAft, ...[...loAft].reverse()];
      const mAft = computeSimplePolygonMoments(polyAft);
      closedCells.push({
        id: 'cell-box-aft',
        name: 'Aft Wing-Box Cell',
        wallIds: ['wall-mid-spar', 'wall-upper-aft', 'wall-rear-spar', 'wall-lower-aft'],
        boundaryPolygon: polyAft,
        enclosedAreaM2: Math.abs(mAft.areaM2),
        perimeterM:
          polylineLength(upAft) +
          polylineLength(loAft) +
          polylineLength([midBotPt, midTopPt]) +
          polylineLength([input.rearSparBot, input.rearSparTop]),
      });
    } else {
      pushWall(
        'wall-upper-box',
        'upper-skin',
        'n-front-top',
        'n-rear-top',
        input.upperSkinThicknessM,
        input.upperBoxWallPts,
        ['cell-box-main']
      );
      pushWall(
        'wall-lower-box',
        'lower-skin',
        'n-front-bot',
        'n-rear-bot',
        input.lowerSkinThicknessM,
        input.lowerBoxWallPts,
        ['cell-box-main']
      );

      const polyBox = [...input.upperBoxWallPts, ...[...input.lowerBoxWallPts].reverse()];
      const mBox = computeSimplePolygonMoments(polyBox);
      closedCells.push({
        id: 'cell-box-main',
        name: 'Main Torsion Wing-Box Cell',
        wallIds: ['wall-front-spar', 'wall-upper-box', 'wall-rear-spar', 'wall-lower-box'],
        boundaryPolygon: polyBox,
        enclosedAreaM2: Math.abs(mBox.areaM2),
        perimeterM:
          polylineLength(input.upperBoxWallPts) +
          polylineLength(input.lowerBoxWallPts) +
          polylineLength([input.frontSparBot, input.frontSparTop]) +
          polylineLength([input.rearSparBot, input.rearSparTop]),
      });
    }
  } else {
    if (input.hasUpperBoxSkin) {
      pushWall(
        'wall-upper-box',
        'upper-skin',
        'n-front-top',
        'n-rear-top',
        input.upperSkinThicknessM,
        input.upperBoxWallPts,
        []
      );
      openWallIds.push('wall-upper-box');
    }
    if (input.hasLowerBoxSkin) {
      pushWall(
        'wall-lower-box',
        'lower-skin',
        'n-front-bot',
        'n-rear-bot',
        input.lowerSkinThicknessM,
        input.lowerBoxWallPts,
        []
      );
      openWallIds.push('wall-lower-box');
    }
    openWallIds.push('wall-front-spar');
  }

  // 4. Rear Spar Web
  const rearCellIds =
    input.hasUpperBoxSkin && input.hasLowerBoxSkin
      ? [input.hasMidSpar ? 'cell-box-aft' : 'cell-box-main']
      : [];
  pushWall(
    'wall-rear-spar',
    'rear-spar-web',
    'n-rear-bot',
    'n-rear-top',
    input.sparWebThicknessM,
    [input.rearSparBot, input.rearSparTop],
    rearCellIds
  );
  if (rearCellIds.length === 0) {
    openWallIds.push('wall-rear-spar');
  }

  // 5. Trailing Edge open shroud (typically unsealed/flap-bay in structural box idealization)
  if (input.hasTrailingEdgeSkin) {
    if (input.upperTeWallPts.length >= 2) {
      pushWall(
        'wall-te-upper',
        'trailing-edge',
        'n-rear-top',
        'n-te-tip',
        input.teSkinThicknessM,
        input.upperTeWallPts,
        []
      );
      openWallIds.push('wall-te-upper');
    }
    if (input.lowerTeWallPts.length >= 2) {
      pushWall(
        'wall-te-lower',
        'trailing-edge',
        'n-rear-bot',
        'n-te-tip',
        input.teSkinThicknessM,
        input.lowerTeWallPts,
        []
      );
      openWallIds.push('wall-te-lower');
    }
  }

  const totalEnclosedAreaM2 = closedCells.reduce((acc, c) => acc + c.enclosedAreaM2, 0);

  return {
    phaseLabel: 'Phase 3 Shear-Center & Shear-Flow Geometric Framework',
    solverImplemented: false,
    nodes: Array.from(nodesMap.values()),
    walls,
    closedCells,
    openWallIds,
    totalEnclosedAreaM2,
    assumptions: [
      'Topology only: identifies wall midlines, junction nodes, open trailing-edge branches, and enclosed Bredt-Batho cell areas.',
      'Complete multi-cell shear flow (q = VQ/It + constant cell flows) and shear center coordinates belong exclusively to Phase 3.',
      'Leading-edge D-nose is modeled as an enclosed nose cell when leading-edge skin is included; trailing edge flaps/panels are treated as open structural branches.',
    ],
  };
}
