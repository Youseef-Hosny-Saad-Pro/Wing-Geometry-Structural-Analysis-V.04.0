import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MATERIALS_DATABASE } from '../data/materialsDatabase';
import {
  evaluateSupercriticalAirfoil,
  getWingStationFrame,
} from '../geometry/airfoilGenerator';
import {
  computeDirtyGeometryGroups,
  computeStringerChordPositions,
} from '../geometry/wingGeometryEngine';
import {
  AircraftWingSpec,
  CameraPreset,
  DirtyGroupKey,
  IndividualExplodeOffsets,
  RenderingMode,
  RibDesignParams,
  SkinStringerParams,
  SparDesignParams,
  StructuralComponentMetadata,
  WingGeometryModel,
  WingGeometryParams,
} from '../types/engineering';
import { Phase3Twist3DOverlayState } from '../types/phase3';

export interface WingSceneState {
  aircraft: AircraftWingSpec;
  geometry: WingGeometryParams;
  spar: SparDesignParams;
  rib: RibDesignParams;
  skinStringer: SkinStringerParams;
  model: WingGeometryModel;
  renderingMode: RenderingMode;
  explodedAmount: number; // 0 to 1
  explodeOffsets: IndividualExplodeOffsets;
  showDimensions: boolean;
  selectedStationEta: number; // 0 to 1
  sectionPlaneMode?: 'streamwise' | 'normal-to-sweep';
  selectedComponentIds: string[];
  cameraMode: 'perspective' | 'orthographic';
  phase3TwistState?: Phase3Twist3DOverlayState;
}

export interface WingSceneCallbacks {
  onSelectComponent: (componentId: string | null, additive: boolean) => void;
  onSelectSpanEta: (eta: number) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createMetallicMicroTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(105,105,105,0.4)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(155,155,155,0.22)';
  for (let x = 0; x < 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let i = 0; i < 450; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, y, 16, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

export class WingSceneManager {
  private container: HTMLElement;
  private callbacks: WingSceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  // Hierarchical groups for dependency-aware rebuilds & GLB export
  private rootGroup = new THREE.Group();
  private wingGroup = new THREE.Group();
  private domainGroups: Record<DirtyGroupKey, THREE.Group> = {
    skins: new THREE.Group(),
    spars: new THREE.Group(),
    ribs: new THREE.Group(),
    stringers: new THREE.Group(),
    winglet: new THREE.Group(),
    fuselage: new THREE.Group(),
  };
  private stationMarkerGroup = new THREE.Group();
  private annotationsGroup = new THREE.Group();

  private componentObjects = new Map<string, THREE.Object3D[]>();
  private interactableMeshes: THREE.Mesh[] = [];
  private edgeLines: THREE.LineSegments[] = [];

  private bumpTex: THREE.CanvasTexture;
  private groupResources: Record<
    DirtyGroupKey,
    { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] }
  > = {
    skins: { geometries: [], materials: [] },
    spars: { geometries: [], materials: [] },
    ribs: { geometries: [], materials: [] },
    stringers: { geometries: [], materials: [] },
    winglet: { geometries: [], materials: [] },
    fuselage: { geometries: [], materials: [] },
  };
  private overlayGeometries: THREE.BufferGeometry[] = [];
  private overlayMaterials: THREE.Material[] = [];

  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;
  private lastState: WingSceneState | null = null;
  private lastBuiltConfig: {
    aircraftId: string;
    geometry: WingGeometryParams;
    spar: SparDesignParams;
    rib: RibDesignParams;
    skinStringer: SkinStringerParams;
  } | null = null;

  private currentExplode = 0;
  private targetExplode = 0;
  private cameraAnimating = false;
  private desiredCamPos = new THREE.Vector3();
  private desiredCamTarget = new THREE.Vector3();
  private resizeObserver: ResizeObserver;
  private lastWidth = 0;
  private lastHeight = 0;
  private pointerDownPos = new THREE.Vector2();

  constructor(container: HTMLElement, callbacks: WingSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c121e');
    this.scene.fog = new THREE.Fog('#0c121e', 85, 240);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = width / height;
    this.perspCamera = new THREE.PerspectiveCamera(42, aspect, 0.1, 450);
    this.perspCamera.position.set(17, 10, 23);

    const frustum = 20;
    this.orthoCamera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      450
    );
    this.orthoCamera.position.copy(this.perspCamera.position);
    this.activeCamera = this.perspCamera;

    this.controls = new OrbitControls(this.activeCamera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 160;
    this.controls.target.set(8.5, 0.8, 2.5);
    this.controls.update();

    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => {
      this.cameraAnimating = false;
    });

    // Studio 3-point CAD lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.85);
    keyLight.position.set(24, 36, 26);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 120;
    const d = 34;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    rimLight.position.set(-20, 12, -26);
    this.scene.add(rimLight);

    const grid = new THREE.GridHelper(120, 48, 0x26354d, 0x162032);
    grid.position.set(14, -5.5, 3);
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.52;
    this.scene.add(grid);

    const shadowGeo = new THREE.CircleGeometry(18, 48);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05080f,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(10, -5.48, 2.5);
    this.scene.add(shadowDisc);

    this.bumpTex = createMetallicMicroTexture();
    this.bumpTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.wingGroup.name = 'AircraftWingAssembly';
    (Object.keys(this.domainGroups) as DirtyGroupKey[]).forEach((k) => {
      this.domainGroups[k].name = `wing_${k}`;
      this.wingGroup.add(this.domainGroups[k]);
    });

    this.rootGroup.add(this.wingGroup);
    this.rootGroup.add(this.stationMarkerGroup);
    this.rootGroup.add(this.annotationsGroup);
    this.scene.add(this.rootGroup);

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.activeCamera);
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const visibleMeshes = this.interactableMeshes.filter((m) => {
      let cur: THREE.Object3D | null = m;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });

    const hits = this.raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const compId: string | null = hit.object.userData.componentId ?? null;
      this.callbacks.onSelectComponent(compId, e.shiftKey || e.ctrlKey || e.metaKey);
      if (this.lastState) {
        const semiSpan = this.lastState.geometry.wingspanM / 2;
        const eta = Math.max(0, Math.min(1, hit.point.x / Math.max(1e-6, semiSpan)));
        this.callbacks.onSelectSpanEta(eta);
      }
    } else if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      this.callbacks.onSelectComponent(null, false);
    }
  };

  public handleResize() {
    if (this.disposed) return;
    const width = Math.max(200, this.container.clientWidth);
    const height = Math.max(200, this.container.clientHeight);
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;
    const aspect = width / height;

    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const frustum = this.lastState ? this.lastState.geometry.wingspanM * 0.58 : 20;
    this.orthoCamera.left = (-frustum * aspect) / 2;
    this.orthoCamera.right = (frustum * aspect) / 2;
    this.orthoCamera.top = frustum / 2;
    this.orthoCamera.bottom = -frustum / 2;
    this.orthoCamera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.requestRender();
  }

  public setCameraPreset(preset: CameraPreset) {
    if (!this.lastState) return;
    const semiSpan = this.lastState.geometry.wingspanM / 2;
    const midX = semiSpan * 0.48;
    const midZ =
      this.lastState.geometry.rootChordM * 0.42 +
      Math.tan(THREE.MathUtils.degToRad(this.lastState.geometry.sweepDeg)) * midX * 0.5;

    switch (preset) {
      case 'iso':
      case 'reset':
        this.desiredCamPos.set(semiSpan * 1.12, semiSpan * 0.54, semiSpan * 1.52);
        this.desiredCamTarget.set(semiSpan * 0.5, 0.55, midZ);
        break;
      case 'fit': {
        const box = new THREE.Box3().setFromObject(this.wingGroup);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 4);
        this.desiredCamTarget.copy(center);
        this.desiredCamPos.set(center.x + maxDim * 0.58, center.y + maxDim * 0.42, center.z + maxDim * 0.85);
        break;
      }
      case 'top':
        this.desiredCamPos.set(midX, semiSpan * 1.55, midZ + 0.01);
        this.desiredCamTarget.set(midX, 0, midZ);
        break;
      case 'bottom':
        this.desiredCamPos.set(midX, -semiSpan * 1.45, midZ + 0.01);
        this.desiredCamTarget.set(midX, 0, midZ);
        break;
      case 'front':
        this.desiredCamPos.set(midX, 1.5, -semiSpan * 1.38);
        this.desiredCamTarget.set(midX, 0.7, midZ);
        break;
      case 'rear':
        this.desiredCamPos.set(midX, 1.8, midZ + semiSpan * 1.38);
        this.desiredCamTarget.set(midX, 0.7, midZ);
        break;
      case 'side':
        this.desiredCamPos.set(semiSpan * 1.58, 2.2, midZ);
        this.desiredCamTarget.set(midX, 0.6, midZ);
        break;
    }

    if (this.isSoftwareGl) {
      this.activeCamera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredCamTarget);
      this.controls.update();
      this.requestRender();
    } else {
      this.cameraAnimating = true;
      this.requestRender();
    }
  }

  public captureSnapshotDataUrl(): string {
    this.renderer.render(this.scene, this.activeCamera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public async exportToGLB(selectedComponentId?: string | null): Promise<ArrayBuffer> {
    const exporter = new GLTFExporter();
    let exportTarget: THREE.Object3D = this.wingGroup;

    if (selectedComponentId) {
      const objs = this.componentObjects.get(selectedComponentId);
      if (objs && objs.length > 0) {
        const cloneRoot = new THREE.Group();
        cloneRoot.name = selectedComponentId;
        objs.forEach((o) => cloneRoot.add(o.clone()));
        exportTarget = cloneRoot;
      }
    }

    return new Promise((resolve, reject) => {
      exporter.parse(
        exportTarget,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const jsonStr = JSON.stringify(result);
            resolve(new TextEncoder().encode(jsonStr).buffer);
          }
        },
        (err) => reject(err),
        { binary: true }
      );
    });
  }

  private clearDomainGroup(key: DirtyGroupKey) {
    const res = this.groupResources[key];
    for (const g of res.geometries) g.dispose();
    for (const m of res.materials) m.dispose();
    res.geometries = [];
    res.materials = [];

    const grp = this.domainGroups[key];
    const removedSet = new Set<THREE.Object3D>();
    grp.traverse((c) => removedSet.add(c));

    this.interactableMeshes = this.interactableMeshes.filter((m) => !removedSet.has(m));
    this.edgeLines = this.edgeLines.filter((l) => !removedSet.has(l));
    this.componentObjects.forEach((arr, compId) => {
      const filtered = arr.filter((o) => !removedSet.has(o));
      if (filtered.length === 0) this.componentObjects.delete(compId);
      else this.componentObjects.set(compId, filtered);
    });

    while (grp.children.length > 0) grp.remove(grp.children[0]);
  }

  private clearOverlays() {
    for (const g of this.overlayGeometries) g.dispose();
    for (const m of this.overlayMaterials) m.dispose();
    this.overlayGeometries = [];
    this.overlayMaterials = [];
    while (this.stationMarkerGroup.children.length > 0) {
      this.stationMarkerGroup.remove(this.stationMarkerGroup.children[0]);
    }
    while (this.annotationsGroup.children.length > 0) {
      this.annotationsGroup.remove(this.annotationsGroup.children[0]);
    }
  }

  private registerObject(componentId: string, obj: THREE.Object3D, explodeGroup: string | null) {
    obj.userData.componentId = componentId;
    if (explodeGroup) obj.userData.explodeGroup = explodeGroup;
    const list = this.componentObjects.get(componentId) ?? [];
    list.push(obj);
    this.componentObjects.set(componentId, list);
    if (obj instanceof THREE.Mesh) {
      this.interactableMeshes.push(obj);
    }
  }

  private addEdgeOverlay(
    mesh: THREE.Mesh,
    groupKey: DirtyGroupKey,
    thresholdAngle = 22
  ) {
    const edgeGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.72,
    });
    this.groupResources[groupKey].geometries.push(edgeGeo);
    this.groupResources[groupKey].materials.push(edgeMat);
    const lines = new THREE.LineSegments(edgeGeo, edgeMat);
    lines.userData.isEdgeOverlay = true;
    mesh.add(lines);
    this.edgeLines.push(lines);
  }

  /**
   * Dependency-aware selective geometry update. Only dirty structural assemblies are rebuilt.
   */
  public updateState(state: WingSceneState, resetCamera = false) {
    const prevCameraMode = this.lastState?.cameraMode;
    this.lastState = state;
    this.targetExplode = state.explodedAmount;

    if (prevCameraMode !== state.cameraMode) {
      const prevPos = this.activeCamera.position.clone();
      const prevTarget = this.controls.target.clone();
      this.activeCamera =
        state.cameraMode === 'orthographic' ? this.orthoCamera : this.perspCamera;
      this.activeCamera.position.copy(prevPos);
      this.controls.object = this.activeCamera;
      this.controls.target.copy(prevTarget);
      this.handleResize();
    }

    const nextConfig = {
      aircraftId: state.aircraft.id,
      geometry: state.geometry,
      spar: state.spar,
      rib: state.rib,
      skinStringer: state.skinStringer,
    };

    const dirty = computeDirtyGeometryGroups(this.lastBuiltConfig, nextConfig);
    this.lastBuiltConfig = nextConfig;

    dirty.forEach((groupKey) => {
      this.clearDomainGroup(groupKey);
      this.buildDirtyGroup(groupKey, state);
    });

    this.applyComponentAttributesAndVisibility(state);
    this.applyExplodedOffsets(
      this.isSoftwareGl ? state.explodedAmount : this.currentExplode,
      state.explodeOffsets
    );
    this.applyTwistDeformation(state);
    this.rebuildStationAndAnnotations(state);

    if (resetCamera) {
      const semiSpan = state.geometry.wingspanM / 2;
      const midX = semiSpan * 0.5;
      const midZ =
        state.geometry.rootChordM * 0.44 +
        Math.tan(THREE.MathUtils.degToRad(state.geometry.sweepDeg)) * midX * 0.5;
      this.activeCamera.position.set(semiSpan * 1.12, semiSpan * 0.54, semiSpan * 1.52);
      this.controls.target.set(midX, 0.55, midZ);
      this.controls.update();
    }

    this.requestRender();
  }

  public updateStationMarkerOnly(state: WingSceneState) {
    this.lastState = state;
    this.rebuildStationAndAnnotations(state);
    if (state.renderingMode === 'cross-section') {
      this.applyComponentAttributesAndVisibility(state);
    }
    this.requestRender();
  }

  public updateTwistOverlayOnly(state: WingSceneState) {
    this.lastState = state;
    this.applyTwistDeformation(state);
    this.rebuildStationAndAnnotations(state);
    this.requestRender();
  }

  private buildDirtyGroup(key: DirtyGroupKey, state: WingSceneState) {
    const { aircraft, geometry, spar, rib, skinStringer, model } = state;
    const semiSpan = geometry.wingspanM / 2;
    const spanSegs = 40;
    const chordSegs = 28;
    const xcFront = Math.min(spar.frontSparChordFrac, spar.rearSparChordFrac);
    const xcRear = Math.max(spar.frontSparChordFrac, spar.rearSparChordFrac);

    if (key === 'skins') {
      const grp = this.domainGroups.skins;
      const buildPatch = (
        side: 'upper' | 'lower' | 'both',
        xc0: number,
        xc1: number,
        yStartFrac: number,
        yEndFrac: number,
        baseHex: string,
        roughness: number,
        metalness: number,
        componentId: string,
        explodeGroup: string
      ) => {
        const nSpan = Math.max(6, Math.round(spanSegs * (yEndFrac - yStartFrac)));
        const nChord = Math.max(6, Math.round(chordSegs * (xc1 - xc0)));
        const positions: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];

        const buildShell = (isUpper: boolean, baseOffset: number) => {
          for (let i = 0; i <= nSpan; i++) {
            const eta = yStartFrac + (yEndFrac - yStartFrac) * (i / nSpan);
            const yM = eta * semiSpan;
            const frame = getWingStationFrame(yM, semiSpan, geometry);
            const tc = frame.thicknessToChord;

            for (let j = 0; j <= nChord; j++) {
              const xc = xc0 + (xc1 - xc0) * (j / nChord);
              const af = evaluateSupercriticalAirfoil(xc, tc);
              const yLocal = (isUpper ? af.yUpper : af.yLower) * frame.chordM;
              const zLocal = (xc - 0.25) * frame.chordM;

              const cosT = Math.cos(frame.twistRad);
              const sinT = Math.sin(frame.twistRad);
              const zRot = zLocal * cosT - yLocal * sinT;
              const yRot = zLocal * sinT + yLocal * cosT;

              positions.push(
                frame.xSpan,
                frame.yVertical + yRot,
                frame.zLeadingEdge + 0.25 * frame.chordM + zRot
              );
              uvs.push(eta, xc);
            }
          }
          const stride = nChord + 1;
          for (let i = 0; i < nSpan; i++) {
            for (let j = 0; j < nChord; j++) {
              const a = baseOffset + i * stride + j;
              const b = a + 1;
              const c = a + stride;
              const d = c + 1;
              if (isUpper) indices.push(a, b, d, a, d, c);
              else indices.push(a, d, b, a, c, d);
            }
          }
        };

        if (side === 'upper' || side === 'both') buildShell(true, 0);
        if (side === 'lower' || side === 'both') buildShell(false, positions.length / 3);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(baseHex),
          roughness,
          metalness,
          bumpMap: this.bumpTex,
          bumpScale: 0.008,
          side: THREE.DoubleSide,
        });

        this.groupResources.skins.geometries.push(geo);
        this.groupResources.skins.materials.push(mat);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = componentId;
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = !this.isSoftwareGl;
        this.registerObject(componentId, mesh, explodeGroup);
        this.addEdgeOverlay(mesh, 'skins', 26);
        grp.add(mesh);
      };

      const upColor = MATERIALS_DATABASE[skinStringer.upperSkinMaterialId].colorHex;
      const loColor = MATERIALS_DATABASE[skinStringer.lowerSkinMaterialId].colorHex;

      buildPatch('upper', xcFront, xcRear, 0, 1, upColor, 0.4, 0.65, 'upper-skin', 'upper-skin');
      buildPatch('lower', xcFront, xcRear, 0, 1, loColor, 0.44, 0.65, 'lower-skin', 'lower-skin');
      buildPatch('both', 0.0, xcFront, 0, 1, '#cbd5e1', 0.34, 0.75, 'leading-edge', 'leading-edge');
      buildPatch('both', xcRear, 1.0, 0, 0.67, '#94a3b8', 0.5, 0.55, 'trailing-edge', 'trailing-edge');
      buildPatch('both', xcRear, 1.0, 0.67, 1.0, '#64748b', 0.48, 0.58, 'trailing-edge', 'trailing-edge');
      return;
    }

    if (key === 'spars') {
      const grp = this.domainGroups.spars;
      const sparColor = MATERIALS_DATABASE[spar.materialId].colorHex;
      const upCapColor = MATERIALS_DATABASE[spar.upperCapMaterialId].colorHex;
      const loCapColor = MATERIALS_DATABASE[spar.lowerCapMaterialId].colorHex;

      const buildSparAssembly = (
        chordFrac: number,
        sparId: string,
        spanMaxFrac: number,
        explodeKey: 'front-spar' | 'rear-spar' | 'mid-spar'
      ) => {
        const nS = Math.max(8, Math.round(spanSegs * spanMaxFrac));
        const sparSubGroup = new THREE.Group();
        sparSubGroup.name = sparId;

        const buildLoftedStrip = (
          componentId: string,
          colorHex: string,
          explodeGroup: string,
          stripType: 'web' | 'web-secondary' | 'top-cap' | 'bot-cap'
        ) => {
          const positions: number[] = [];
          const indices: number[] = [];

          for (let i = 0; i <= nS; i++) {
            const eta = (i / nS) * spanMaxFrac;
            const yM = eta * semiSpan;
            const frame = getWingStationFrame(yM, semiSpan, geometry);
            const af = evaluateSupercriticalAirfoil(chordFrac, frame.thicknessToChord);

            const hBox = (af.yUpper - af.yLower) * frame.chordM * spar.webHeightScale;
            const yMid = 0.5 * (af.yUpper + af.yLower) * frame.chordM;
            const zCenter = frame.zLeadingEdge + chordFrac * frame.chordM;

            const capScale = 1 - (1 - spar.capSpanwiseTaperRatio) * eta;
            const capWTop = Math.max(0.06, (spar.upperCapWidthMm / 1000) * 1.35 * capScale);
            const capWBot = Math.max(0.06, (spar.lowerCapWidthMm / 1000) * 1.35 * capScale);
            const webOffset =
              spar.profile === 'c-channel'
                ? -capWTop * 0.45
                : spar.profile === 'box-beam'
                ? stripType === 'web-secondary'
                  ? capWTop * 0.42
                  : -capWTop * 0.42
                : spar.profile === 'hat-section'
                ? stripType === 'web-secondary'
                  ? capWTop * 0.34
                  : -capWTop * 0.34
                : 0;

            if (stripType === 'web' || stripType === 'web-secondary') {
              const slant =
                spar.profile === 'hat-section'
                  ? stripType === 'web-secondary'
                    ? 0.025
                    : -0.025
                  : 0;
              positions.push(frame.xSpan, frame.yVertical + yMid - hBox / 2, zCenter + webOffset + slant);
              positions.push(frame.xSpan, frame.yVertical + yMid + hBox / 2, zCenter + webOffset - slant);
            } else if (stripType === 'top-cap') {
              const yTop = frame.yVertical + yMid + hBox / 2;
              positions.push(frame.xSpan, yTop, zCenter - capWTop / 2);
              positions.push(frame.xSpan, yTop, zCenter + capWTop / 2);
            } else {
              const yBot = frame.yVertical + yMid - hBox / 2;
              positions.push(frame.xSpan, yBot, zCenter - capWBot / 2);
              positions.push(frame.xSpan, yBot, zCenter + capWBot / 2);
            }
          }

          for (let i = 0; i < nS; i++) {
            const a = i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            indices.push(a, b, d, a, d, c);
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(colorHex),
            roughness: 0.34,
            metalness: 0.78,
            side: THREE.DoubleSide,
          });
          this.groupResources.spars.geometries.push(geo);
          this.groupResources.spars.materials.push(mat);

          const mesh = new THREE.Mesh(geo, mat);
          mesh.name = componentId;
          this.registerObject(componentId, mesh, explodeGroup);
          this.addEdgeOverlay(mesh, 'spars', 20);
          sparSubGroup.add(mesh);
        };

        buildLoftedStrip(`${sparId}-web`, sparColor, explodeKey, 'web');
        if (spar.profile === 'box-beam' || spar.profile === 'hat-section' || spar.profile === 'built-up') {
          buildLoftedStrip(`${sparId}-web`, sparColor, explodeKey, 'web-secondary');
        }
        buildLoftedStrip(`${sparId}-upper-cap`, upCapColor, 'spar-caps', 'top-cap');
        buildLoftedStrip(`${sparId}-lower-cap`, loCapColor, 'spar-caps', 'bot-cap');

        // Optional local structural intersection reinforcement gussets at ribs
        if (spar.includeReinforcementGussets) {
          const gussetMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color('#fbbf24'),
            roughness: 0.35,
            metalness: 0.75,
          });
          this.groupResources.spars.materials.push(gussetMat);

          model.ribs.forEach((r, idx) => {
            if (r.eta > spanMaxFrac || idx % 2 === 1) return;
            const frame = getWingStationFrame(r.yM, semiSpan, geometry);
            const af = evaluateSupercriticalAirfoil(chordFrac, frame.thicknessToChord);
            const hBox = (af.yUpper - af.yLower) * frame.chordM * spar.webHeightScale;
            const yMid = 0.5 * (af.yUpper + af.yLower) * frame.chordM;
            const zCenter = frame.zLeadingEdge + chordFrac * frame.chordM;

            const gH = Math.max(0.04, hBox * 0.72);
            const gGeo = new THREE.BoxGeometry(0.055, gH, 0.065);
            this.groupResources.spars.geometries.push(gGeo);
            const gMesh = new THREE.Mesh(gGeo, gussetMat);
            gMesh.position.set(frame.xSpan, frame.yVertical + yMid, zCenter);
            gMesh.name = `${sparId}-gusset-${idx + 1}`;
            this.registerObject(`${sparId}-web`, gMesh, explodeKey);
            sparSubGroup.add(gMesh);
          });
        }

        grp.add(sparSubGroup);
      };

      buildSparAssembly(xcFront, 'front-spar', 0.99, 'front-spar');
      buildSparAssembly(xcRear, 'rear-spar', 0.99, 'rear-spar');
      if (spar.sparCount === 3) {
        buildSparAssembly(
          spar.intermediateSparChordFrac,
          'mid-spar',
          spar.intermediateSparSpanEndEta,
          'mid-spar'
        );
      }
      return;
    }

    if (key === 'ribs') {
      const grp = this.domainGroups.ribs;
      const ribColor = MATERIALS_DATABASE[rib.materialId].colorHex;

      model.ribs.forEach((r) => {
        const frame = getWingStationFrame(r.yM, semiSpan, geometry);
        const tc = frame.thicknessToChord;

        const ribShape = new THREE.Shape();
        const steps = 12;
        for (let k = 0; k <= steps; k++) {
          const xc = xcFront + (xcRear - xcFront) * (k / steps);
          const af = evaluateSupercriticalAirfoil(xc, tc);
          const z = (xc - xcFront) * frame.chordM;
          const y = af.yUpper * frame.chordM * rib.ribHeightScale;
          if (k === 0) ribShape.moveTo(z, y);
          else ribShape.lineTo(z, y);
        }
        for (let k = steps; k >= 0; k--) {
          const xc = xcFront + (xcRear - xcFront) * (k / steps);
          const af = evaluateSupercriticalAirfoil(xc, tc);
          const z = (xc - xcFront) * frame.chordM;
          const y = af.yLower * frame.chordM * rib.ribHeightScale;
          ribShape.lineTo(z, y);
        }
        ribShape.closePath();

        if (rib.ribProfile === 'lightened-truss' && r.cutoutCount > 0 && r.cutoutDiameterM > 0.04) {
          const holeR = r.cutoutDiameterM / 2;
          const nHoles = Math.max(1, Math.min(5, r.cutoutCount));
          for (let h = 0; h < nHoles; h++) {
            const hFrac = (h + 1) / (nHoles + 1);
            const hole = new THREE.Path();
            hole.absarc(r.wingBoxWidthM * hFrac, 0, holeR, 0, Math.PI * 2, true);
            ribShape.holes.push(hole);
          }
        }

        const ribDepth = Math.max(0.016, (rib.ribThicknessMm / 1000) * 3.5);
        const ribGeo = new THREE.ExtrudeGeometry(ribShape, {
          depth: ribDepth,
          bevelEnabled: false,
        });
        const ribMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(ribColor),
          roughness: 0.45,
          metalness: 0.65,
        });
        this.groupResources.ribs.geometries.push(ribGeo);
        this.groupResources.ribs.materials.push(ribMat);

        const ribMesh = new THREE.Mesh(ribGeo, ribMat);
        ribMesh.name = r.id;
        ribMesh.rotation.y = -Math.PI / 2;
        ribMesh.position.set(
          frame.xSpan + ribDepth / 2,
          frame.yVertical,
          frame.zLeadingEdge + xcFront * frame.chordM
        );
        this.registerObject(r.id, ribMesh, 'ribs');
        this.addEdgeOverlay(ribMesh, 'ribs', 25);
        grp.add(ribMesh);
      });
      return;
    }

    if (key === 'stringers') {
      const grp = this.domainGroups.stringers;
      const nPerSurf = Math.max(1, Math.floor(skinStringer.stringerCount / 2));
      const strXcs = computeStringerChordPositions(
        xcFront,
        xcRear,
        nPerSurf,
        skinStringer.stringerSpacingFrac
      );

      // Visual scaled profile dimensions based on stringerHeightMm & thicknessMm
      const baseHeightM = Math.max(0.022, (skinStringer.stringerHeightMm / 1000) * 0.72);
      const baseWidthM =
        skinStringer.stringerProfile === 'hat-section'
          ? baseHeightM * 1.15
          : skinStringer.stringerProfile === 'blade'
          ? Math.max(0.014, (skinStringer.stringerThicknessMm / 1000) * 3.2)
          : baseHeightM * 0.68;

      const buildStringerRibbon = (
        sId: string,
        xc: number,
        isTop: boolean,
        colorHex: string
      ) => {
        const nSpan = 18;
        const positions: number[] = [];
        const indices: number[] = [];

        for (let i = 0; i <= nSpan; i++) {
          const eta =
            skinStringer.stringerStartEta +
            (skinStringer.stringerEndEta - skinStringer.stringerStartEta) * (i / nSpan);
          const yM = eta * semiSpan;
          const frame = getWingStationFrame(yM, semiSpan, geometry);
          const af = evaluateSupercriticalAirfoil(xc, frame.thicknessToChord);

          const ySurf = (isTop ? af.yUpper : af.yLower) * frame.chordM;
          const inwardDir = isTop ? -1 : 1;
          const yOuter = frame.yVertical + ySurf + inwardDir * 0.008;
          const yInner = yOuter + inwardDir * baseHeightM;
          const zCenter = frame.zLeadingEdge + xc * frame.chordM;

          // 3-vertex cross section extruded along span: flange-left, web, flange-right
          positions.push(
            frame.xSpan, yOuter, zCenter - baseWidthM * 0.5,
            frame.xSpan, yInner, zCenter,
            frame.xSpan, yOuter, zCenter + baseWidthM * 0.5
          );
        }

        for (let i = 0; i < nSpan; i++) {
          const b = i * 3;
          const n = (i + 1) * 3;
          indices.push(b, b + 1, n + 1, b, n + 1, n);
          indices.push(b + 1, b + 2, n + 2, b + 1, n + 2, n + 1);
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(colorHex),
          roughness: 0.35,
          metalness: 0.78,
          side: THREE.DoubleSide,
        });
        this.groupResources.stringers.geometries.push(geo);
        this.groupResources.stringers.materials.push(mat);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = sId;
        this.registerObject(sId, mesh, 'stringers');
        grp.add(mesh);
      };

      for (const surface of ['upper', 'lower'] as const) {
        strXcs.forEach((xc, idx) => {
          const sId = `${surface}-stringer-${String(idx + 1).padStart(2, '0')}`;
          const compMeta = model.components[sId];
          buildStringerRibbon(
            sId,
            xc,
            surface === 'upper',
            compMeta?.colorHex ?? skinStringer.stringerColorHex
          );
        });
      }
      return;
    }

    if (key === 'winglet') {
      const grp = this.domainGroups.winglet;
      const tipFrame = getWingStationFrame(semiSpan, semiSpan, geometry);
      const tipMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#0ea5e9'),
        roughness: 0.28,
        metalness: 0.45,
      });
      this.groupResources.winglet.materials.push(tipMat);

      const h = Math.max(0.5, geometry.wingletHeightM);
      const shape = new THREE.Shape();
      if (aircraft.wingtipType === 'raked-wingtip') {
        shape.moveTo(0, 0);
        shape.lineTo(geometry.tipChordM, 0);
        shape.lineTo(geometry.tipChordM * 1.65, h * 0.55);
        shape.lineTo(geometry.tipChordM * 1.15, h * 0.58);
        shape.closePath();
      } else {
        const sweepBack = Math.tan(THREE.MathUtils.degToRad(geometry.wingletSweepDeg)) * h * 0.45;
        shape.moveTo(0, 0);
        shape.lineTo(geometry.tipChordM * 0.92, 0);
        shape.lineTo(geometry.tipChordM * 0.65 + sweepBack, h);
        shape.lineTo(sweepBack, h);
        shape.closePath();
      }

      const wGeo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.05, geometry.tipChordM * 0.06),
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      this.groupResources.winglet.geometries.push(wGeo);

      const wMesh = new THREE.Mesh(wGeo, tipMat);
      wMesh.name = 'winglet';
      wMesh.rotation.y = -Math.PI / 2;
      wMesh.rotation.z = THREE.MathUtils.degToRad(-geometry.wingletCantDeg);
      wMesh.position.set(tipFrame.xSpan, tipFrame.yVertical, tipFrame.zLeadingEdge);
      this.registerObject('winglet', wMesh, 'winglet');
      this.addEdgeOverlay(wMesh, 'winglet', 25);
      grp.add(wMesh);

      if (aircraft.wingtipType === 'wingtip-fence' || aircraft.wingtipType === 'split-scimitar') {
        const lowerStrake = wMesh.clone();
        lowerStrake.scale.set(0.65, -0.45, 0.8);
        this.registerObject('winglet', lowerStrake, 'winglet');
        grp.add(lowerStrake);
      }
      return;
    }

    if (key === 'fuselage') {
      const grp = this.domainGroups.fuselage;
      const fR = geometry.fuselageHalfWidthM;
      const fuseGeo = new THREE.CylinderGeometry(
        fR,
        fR,
        geometry.rootChordM * 1.85,
        28,
        1,
        false,
        0,
        Math.PI
      );
      const fuseMat = new THREE.MeshPhysicalMaterial({
        color: 0x64748b,
        roughness: 0.45,
        metalness: 0.3,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      this.groupResources.fuselage.geometries.push(fuseGeo);
      this.groupResources.fuselage.materials.push(fuseMat);

      const fuseMesh = new THREE.Mesh(fuseGeo, fuseMat);
      fuseMesh.name = 'fuselage-root';
      fuseMesh.rotation.x = Math.PI / 2;
      fuseMesh.position.set(0, 0.35, geometry.rootChordM * 0.45);
      this.registerObject('fuselage-root', fuseMesh, null);
      grp.add(fuseMesh);

      const lugMat = new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        roughness: 0.3,
        metalness: 0.85,
      });
      this.groupResources.fuselage.materials.push(lugMat);
      for (const xc of [xcFront, xcRear]) {
        const lugGeo = new THREE.BoxGeometry(
          0.42,
          geometry.rootChordM * geometry.thicknessToChordRoot * 0.72,
          0.32
        );
        this.groupResources.fuselage.geometries.push(lugGeo);
        const lug = new THREE.Mesh(lugGeo, lugMat);
        lug.position.set(0.1, 0, xc * geometry.rootChordM);
        this.registerObject('fuselage-root', lug, null);
        grp.add(lug);
      }
    }
  }

  /**
   * Resolves effective visibility, opacity, color, wireframe & edge overlay state
   * for every hierarchical CAD component & rendering mode.
   */
  private applyComponentAttributesAndVisibility(state: WingSceneState) {
    const mode = state.renderingMode;
    const isWireframe = mode === 'wireframe';
    const showEdges = mode === 'solid-edges';
    const selectedSet = new Set(state.selectedComponentIds);

    // Helper: check if any ancestor or self is selected
    const isSelectedOrChildOfSelected = (id: string): boolean => {
      if (selectedSet.has(id)) return true;
      let cur = state.model.components[id]?.parentId ?? null;
      while (cur) {
        if (selectedSet.has(cur)) return true;
        cur = state.model.components[cur]?.parentId ?? null;
      }
      return false;
    };

    // Helper: check hierarchical visibility (if parent group hidden, children hidden)
    const isHierarchicallyVisible = (id: string): boolean => {
      let cur: string | null = id;
      while (cur) {
        const meta: StructuralComponentMetadata | undefined = state.model.components[cur];
        if (meta && !meta.visible) return false;
        cur = meta?.parentId ?? null;
      }
      return true;
    };

    this.edgeLines.forEach((l) => {
      l.visible = showEdges;
    });

    this.componentObjects.forEach((objs, compId) => {
      const meta = state.model.components[compId];
      let visible = isHierarchicallyVisible(compId);
      let opacity = meta ? meta.opacity : 1.0;

      const isExternalAero =
        compId === 'upper-skin' ||
        compId === 'lower-skin' ||
        compId === 'leading-edge' ||
        compId === 'trailing-edge';
      const isInternalStruct = !isExternalAero && compId !== 'winglet' && compId !== 'fuselage-root';

      if (mode === 'external' && isInternalStruct) {
        visible = false;
      } else if (mode === 'internal' && isExternalAero) {
        visible = false;
      } else if (mode === 'transparent-external') {
        if (isExternalAero) opacity = Math.min(opacity, 0.22);
        if (compId === 'fuselage-root') opacity = Math.min(opacity, 0.2);
      } else if (mode === 'cross-section') {
        if (isExternalAero) opacity = Math.min(opacity, 0.24);
      }

      const isHighlighted = isSelectedOrChildOfSelected(compId);
      if (selectedSet.size > 0 && !isHighlighted) {
        // Check if parent assembly 'aircraft-wing' or 'wing-box' only is selected -> don't dim everything
        const onlyTopSelected =
          selectedSet.size === 1 &&
          (selectedSet.has('aircraft-wing') || selectedSet.has('wing-box'));
        if (!onlyTopSelected && compId !== 'fuselage-root') {
          opacity = Math.min(opacity, 0.22);
        }
      }

      const targetColor = meta?.colorHex ?? '#94a3b8';

      objs.forEach((obj) => {
        obj.visible = visible;
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material;
          mat.wireframe = isWireframe;
          mat.color.set(targetColor);

          if (isHighlighted && !selectedSet.has('aircraft-wing')) {
            mat.emissive.setHex(0x0ea5e9);
            mat.emissiveIntensity = 0.35;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }

          if (opacity < 0.99 || compId === 'fuselage-root') {
            mat.transparent = true;
            mat.opacity = opacity;
            mat.depthWrite = opacity > 0.65;
          } else {
            mat.transparent = false;
            mat.opacity = 1.0;
            mat.depthWrite = true;
          }
        }
      });
    });
  }

  private applyExplodedOffsets(amount: number, individual: IndividualExplodeOffsets) {
    const baseVector: Record<string, [number, number, number]> = {
      'upper-skin': [0, 3.4, 0],
      'lower-skin': [0, -3.4, 0],
      'leading-edge': [0, 0, -2.9],
      'trailing-edge': [0, 0, 2.9],
      'front-spar': [0, 0, -1.2],
      'rear-spar': [0, 0, 1.2],
      'mid-spar': [0, 0.7, 0],
      'spar-caps': [0, 0, 0],
      ribs: [0, 0, 0],
      stringers: [0, 1.6, 0],
      winglet: [2.8, 0.6, 0],
    };

    this.componentObjects.forEach((objs, compId) => {
      objs.forEach((obj) => {
        const expKey = obj.userData.explodeGroup as keyof IndividualExplodeOffsets | undefined;
        if (!expKey) return;
        const mult = (individual[expKey] ?? 1.0) * amount;
        if (expKey === 'spar-caps') {
          const isTop = compId.includes('upper-cap');
          obj.position.set(0, (isTop ? 1.55 : -1.55) * mult, 0);
        } else if (expKey === 'ribs') {
          // Ribs stay centered on Z and fan slightly in X if user adjusts rib explode slider
          const ribIdx = parseInt(compId.replace('rib-', ''), 10) || 1;
          const base = obj.userData.basePos as THREE.Vector3 | undefined;
          if (!base) {
            obj.userData.basePos = obj.position.clone();
          }
          const orig = obj.userData.basePos as THREE.Vector3;
          obj.position.set(orig.x + (ribIdx - 12) * 0.08 * mult, orig.y, orig.z);
        } else {
          const vec = baseVector[expKey] ?? [0, 0, 0];
          if (expKey === 'winglet') {
            if (!obj.userData.basePos) obj.userData.basePos = obj.position.clone();
            const orig = obj.userData.basePos as THREE.Vector3;
            obj.position.set(
              orig.x + vec[0] * mult,
              orig.y + vec[1] * mult,
              orig.z + vec[2] * mult
            );
          } else {
            obj.position.set(vec[0] * mult, vec[1] * mult, vec[2] * mult);
          }
        }
        obj.userData.explodedBasePos = obj.position.clone();
      });
    });
  }

  private rebuildStationAndAnnotations(state: WingSceneState) {
    this.clearOverlays();

    const semiSpan = state.geometry.wingspanM / 2;
    const eta = state.selectedStationEta;
    const yM = eta * semiSpan;
    const frame = getWingStationFrame(yM, semiSpan, state.geometry);

    const planeH = Math.max(1.3, frame.thicknessM * 2.35);
    const planeW = frame.chordM * 1.25;
    const sliceGeo = new THREE.PlaneGeometry(planeW, planeH);
    const sliceMat = new THREE.MeshBasicMaterial({
      color: state.renderingMode === 'cross-section' ? 0x22d3ee : 0x38bdf8,
      transparent: true,
      opacity: state.renderingMode === 'cross-section' ? 0.32 : 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const edgeGeo = new THREE.EdgesGeometry(sliceGeo);
    const edgeMat = new THREE.LineBasicMaterial({
      color: state.renderingMode === 'cross-section' ? 0x22d3ee : 0x38bdf8,
    });
    this.overlayGeometries.push(sliceGeo, edgeGeo);
    this.overlayMaterials.push(sliceMat, edgeMat);

    const sliceMesh = new THREE.Mesh(sliceGeo, sliceMat);
    const sweepTiltRad =
      state.sectionPlaneMode === 'normal-to-sweep'
        ? (state.geometry.sweepDeg * Math.PI) / 180
        : 0;
    sliceMesh.rotation.y = Math.PI / 2 - sweepTiltRad;
    sliceMesh.position.set(
      frame.xSpan,
      frame.yVertical,
      frame.zLeadingEdge + frame.chordM * 0.5
    );
    const outline = new THREE.LineSegments(edgeGeo, edgeMat);
    outline.rotation.copy(sliceMesh.rotation);
    outline.position.copy(sliceMesh.position);
    this.stationMarkerGroup.add(sliceMesh, outline);

    if (state.showDimensions) {
      const dimMat = new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.72,
      });
      this.overlayMaterials.push(dimMat);
      const yDim = -1.6;
      const zSpanLine = state.geometry.rootChordM + 2.2;
      const spanPts = [
        new THREE.Vector3(0, yDim, zSpanLine),
        new THREE.Vector3(semiSpan, yDim, zSpanLine),
        new THREE.Vector3(0, yDim - 0.35, zSpanLine),
        new THREE.Vector3(0, yDim + 0.35, zSpanLine),
        new THREE.Vector3(semiSpan, yDim - 0.35, zSpanLine),
        new THREE.Vector3(semiSpan, yDim + 0.35, zSpanLine),
      ];
      const spanGeo = new THREE.BufferGeometry().setFromPoints(spanPts);
      this.overlayGeometries.push(spanGeo);
      this.annotationsGroup.add(new THREE.LineSegments(spanGeo, dimMat));
    }

    // Phase 3: Undeformed wireframe envelope + Spanwise Shear Center locus line
    const tw = state.phase3TwistState;
    if (tw && tw.enabled && tw.stationTwistDeg.length >= 2) {
      if (tw.showUndeformedReference) {
        const refPts: THREE.Vector3[] = [];
        const nSpanRef = 16;
        for (let i = 0; i < nSpanRef; i++) {
          const eta0 = i / nSpanRef;
          const eta1 = (i + 1) / nSpanRef;
          const f0 = getWingStationFrame(eta0 * semiSpan, semiSpan, state.geometry);
          const f1 = getWingStationFrame(eta1 * semiSpan, semiSpan, state.geometry);
          // Leading edge & trailing edge undeformed chord envelope
          refPts.push(
            new THREE.Vector3(f0.xSpan, f0.yVertical, f0.zLeadingEdge),
            new THREE.Vector3(f1.xSpan, f1.yVertical, f1.zLeadingEdge),
            new THREE.Vector3(f0.xSpan, f0.yVertical, f0.zLeadingEdge + f0.chordM),
            new THREE.Vector3(f1.xSpan, f1.yVertical, f1.zLeadingEdge + f1.chordM)
          );
          if (i % 3 === 0) {
            refPts.push(
              new THREE.Vector3(f0.xSpan, f0.yVertical, f0.zLeadingEdge),
              new THREE.Vector3(f0.xSpan, f0.yVertical, f0.zLeadingEdge + f0.chordM)
            );
          }
        }
        const fTip = getWingStationFrame(semiSpan, semiSpan, state.geometry);
        refPts.push(
          new THREE.Vector3(fTip.xSpan, fTip.yVertical, fTip.zLeadingEdge),
          new THREE.Vector3(fTip.xSpan, fTip.yVertical, fTip.zLeadingEdge + fTip.chordM)
        );
        const refGeo = new THREE.BufferGeometry().setFromPoints(refPts);
        const refMat = new THREE.LineBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.55,
        });
        this.overlayGeometries.push(refGeo);
        this.overlayMaterials.push(refMat);
        this.annotationsGroup.add(new THREE.LineSegments(refGeo, refMat));
      }

      // Spanwise Shear Center locus curve
      const scPts: THREE.Vector3[] = [];
      for (const st of tw.stationTwistDeg) {
        const f = getWingStationFrame(st.eta * semiSpan, semiSpan, state.geometry);
        scPts.push(new THREE.Vector3(f.xSpan, f.yVertical + 0.02, f.zLeadingEdge + st.xScM));
      }
      if (scPts.length >= 2) {
        const scGeo = new THREE.BufferGeometry().setFromPoints(scPts);
        const scMat = new THREE.LineBasicMaterial({
          color: 0x22d3ee,
        });
        this.overlayGeometries.push(scGeo);
        this.overlayMaterials.push(scMat);
        this.annotationsGroup.add(new THREE.Line(scGeo, scMat));
      }
    }
  }

  private sampleTwistAndScAtSpan(
    xSpan: number,
    semiSpan: number,
    tw: Phase3Twist3DOverlayState
  ): { twistRad: number; xScM: number } {
    const stations = tw.stationTwistDeg;
    if (stations.length === 0) return { twistRad: 0, xScM: 0 };
    const eta = Math.max(0, Math.min(1, xSpan / Math.max(0.5, semiSpan)));
    let deg = stations[stations.length - 1].twistDeg;
    let xScM = stations[stations.length - 1].xScM;
    if (eta <= stations[0].eta) {
      deg = stations[0].twistDeg;
      xScM = stations[0].xScM;
    } else {
      for (let i = 0; i < stations.length - 1; i++) {
        const a = stations[i];
        const b = stations[i + 1];
        if (eta >= a.eta && eta <= b.eta) {
          const span = Math.max(1e-9, b.eta - a.eta);
          const u = (eta - a.eta) / span;
          deg = a.twistDeg + u * (b.twistDeg - a.twistDeg);
          xScM = a.xScM + u * (b.xScM - a.xScM);
          break;
        }
      }
    }
    const rawRad = (deg * Math.PI) / 180;
    const scaled = rawRad * tw.amplificationScale * tw.animationPhase;
    // Clamp max visual twist to 42 deg so extreme scaling stays structurally coherent
    const maxVis = (42 * Math.PI) / 180;
    return {
      twistRad: Math.max(-maxVis, Math.min(maxVis, scaled)),
      xScM,
    };
  }

  private applyTwistDeformation(state: WingSceneState) {
    const tw = state.phase3TwistState;
    const semiSpan = state.geometry.wingspanM / 2;
    const active = Boolean(tw && tw.enabled && tw.stationTwistDeg.length >= 2);
    const twistAxis = new THREE.Vector3(-1, 0, 0);
    const deformKeys: DirtyGroupKey[] = ['skins', 'spars', 'ribs', 'stringers', 'winglet'];

    for (const key of deformKeys) {
      this.domainGroups[key].traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isRigidPart = key === 'ribs' || key === 'winglet' || obj.name.includes('-gusset-');
          if (isRigidPart) {
            if (!obj.userData.baseTwistQuat) {
              obj.userData.baseTwistQuat = obj.quaternion.clone();
            }
            if (!obj.userData.explodedBasePos) {
              obj.userData.explodedBasePos = obj.position.clone();
            }
            const basePos = obj.userData.explodedBasePos as THREE.Vector3;
            const baseQuat = obj.userData.baseTwistQuat as THREE.Quaternion;

            if (!active || !tw) {
              obj.position.copy(basePos);
              obj.quaternion.copy(baseQuat);
            } else {
              const { twistRad, xScM } = this.sampleTwistAndScAtSpan(basePos.x, semiSpan, tw);
              const f = getWingStationFrame(
                Math.max(0, Math.min(semiSpan, basePos.x)),
                semiSpan,
                state.geometry
              );
              const pivotY = f.yVertical;
              const pivotZ = f.zLeadingEdge + xScM;
              const dy = basePos.y - pivotY;
              const dz = basePos.z - pivotZ;
              const c = Math.cos(twistRad);
              const s = Math.sin(twistRad);
              obj.position.set(
                basePos.x,
                pivotY + (dz * s + dy * c),
                pivotZ + (dz * c - dy * s)
              );
              const qRot = new THREE.Quaternion().setFromAxisAngle(twistAxis, twistRad);
              obj.quaternion.copy(qRot).multiply(baseQuat);
            }
            return;
          }

          // Continuous spanwise lofted BufferGeometry (skins, spar webs/caps, stringers)
          const posAttr = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
          if (!posAttr) return;
          if (!obj.geometry.userData.undeformedPos) {
            obj.geometry.userData.undeformedPos = new Float32Array(posAttr.array as Float32Array);
          }
          const orig = obj.geometry.userData.undeformedPos as Float32Array;
          const arr = posAttr.array as Float32Array;

          if (!active || !tw) {
            if (obj.geometry.userData.wasTwisted) {
              arr.set(orig);
              posAttr.needsUpdate = true;
              obj.geometry.computeVertexNormals();
              obj.geometry.userData.wasTwisted = false;
            }
          } else {
            for (let i = 0; i < arr.length; i += 3) {
              const vx = orig[i];
              const vy = orig[i + 1];
              const vz = orig[i + 2];
              const { twistRad, xScM } = this.sampleTwistAndScAtSpan(vx, semiSpan, tw);
              const f = getWingStationFrame(
                Math.max(0, Math.min(semiSpan, vx)),
                semiSpan,
                state.geometry
              );
              const pivotY = f.yVertical;
              const pivotZ = f.zLeadingEdge + xScM;
              const dy = vy - pivotY;
              const dz = vz - pivotZ;
              const c = Math.cos(twistRad);
              const s = Math.sin(twistRad);
              arr[i] = vx;
              arr[i + 1] = pivotY + (dz * s + dy * c);
              arr[i + 2] = pivotZ + (dz * c - dy * s);
            }
            posAttr.needsUpdate = true;
            obj.geometry.computeVertexNormals();
            obj.geometry.userData.wasTwisted = true;
          }
        } else if (obj instanceof THREE.LineSegments && obj.userData.isEdgeOverlay) {
          const parentIsRigid = key === 'ribs' || key === 'winglet';
          if (parentIsRigid) return; // inherits rigid parent transform
          const posAttr = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
          if (!posAttr) return;
          if (!obj.geometry.userData.undeformedPos) {
            obj.geometry.userData.undeformedPos = new Float32Array(posAttr.array as Float32Array);
          }
          const orig = obj.geometry.userData.undeformedPos as Float32Array;
          const arr = posAttr.array as Float32Array;
          if (!active || !tw) {
            if (obj.geometry.userData.wasTwisted) {
              arr.set(orig);
              posAttr.needsUpdate = true;
              obj.geometry.userData.wasTwisted = false;
            }
          } else {
            for (let i = 0; i < arr.length; i += 3) {
              const vx = orig[i];
              const vy = orig[i + 1];
              const vz = orig[i + 2];
              const { twistRad, xScM } = this.sampleTwistAndScAtSpan(vx, semiSpan, tw);
              const f = getWingStationFrame(
                Math.max(0, Math.min(semiSpan, vx)),
                semiSpan,
                state.geometry
              );
              const pivotY = f.yVertical;
              const pivotZ = f.zLeadingEdge + xScM;
              const dy = vy - pivotY;
              const dz = vz - pivotZ;
              const c = Math.cos(twistRad);
              const s = Math.sin(twistRad);
              arr[i] = vx;
              arr[i + 1] = pivotY + (dz * s + dy * c);
              arr[i + 2] = pivotZ + (dz * c - dy * s);
            }
            posAttr.needsUpdate = true;
            obj.geometry.userData.wasTwisted = true;
          }
        }
      });
    }
  }

  private requestRender() {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      this.renderDirty = false;
      if (this.disposed) return;

      let needsFollowUp = false;
      if (!this.isSoftwareGl) {
        if (Math.abs(this.currentExplode - this.targetExplode) > 0.002 && this.lastState) {
          this.currentExplode = THREE.MathUtils.damp(this.currentExplode, this.targetExplode, 9, 0.016);
          this.applyExplodedOffsets(this.currentExplode, this.lastState.explodeOffsets);
          needsFollowUp = true;
        }
        if (this.cameraAnimating) {
          this.activeCamera.position.lerp(this.desiredCamPos, 0.14);
          this.controls.target.lerp(this.desiredCamTarget, 0.14);
          if (
            this.activeCamera.position.distanceTo(this.desiredCamPos) < 0.05 &&
            this.controls.target.distanceTo(this.desiredCamTarget) < 0.05
          ) {
            this.activeCamera.position.copy(this.desiredCamPos);
            this.controls.target.copy(this.desiredCamTarget);
            this.cameraAnimating = false;
          } else {
            needsFollowUp = true;
          }
        }
      } else if (this.lastState) {
        this.currentExplode = this.targetExplode;
      }

      this.controls.update();
      this.renderer.render(this.scene, this.activeCamera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || needsFollowUp) this.requestRender();
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.controls.dispose();
    (Object.keys(this.groupResources) as DirtyGroupKey[]).forEach((k) => this.clearDomainGroup(k));
    this.clearOverlays();
    this.bumpTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
