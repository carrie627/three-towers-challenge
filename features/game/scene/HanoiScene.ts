import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { TowerIndex, Towers } from "../engine";
import {
  BASE_H,
  BASE_R,
  BASE_TOP,
  DISK_COLORS,
  DISK_HEIGHT,
  HOLE_R,
  PLATFORM_D,
  PLATFORM_H,
  PLATFORM_W,
  ROD_R,
  TOWER_SPACING,
  TOWER_X,
  diskRadius,
  liftY,
  restY,
  rodTop,
} from "./layout";

/** The slice of game state the scene needs. */
export interface SceneSnapshot {
  readonly diskCount: number;
  readonly towers: Towers;
  readonly selected: TowerIndex | null;
  readonly epoch: number;
  readonly completed: boolean;
}

export type HoverStatus = "legal" | "illegal";

type Ease = (t: number) => number;
const outCubic: Ease = (t) => 1 - (1 - t) ** 3;
const inCubic: Ease = (t) => t * t * t;
const inOutCubic: Ease = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

interface Path {
  readonly pts: readonly Vector3[];
  readonly durs: readonly number[];
  readonly eases: readonly Ease[];
  seg: number;
  t: number;
  readonly lands: boolean;
}

interface DiskView {
  readonly disk: number;
  readonly mesh: Mesh;
  readonly material: MeshPhysicalMaterial;
  readonly color: Color;
  tower: TowerIndex;
  level: number;
  lifted: boolean;
  path: Path | null;
  /** Seconds since landing, or −1 when not settling. */
  settle: number;
  /** Seconds since celebration began (negative = waiting for its turn). */
  hop: number;
  glow: number;
  glowTarget: number;
}

const GOLD = new Color("#f2c14e");
const TEAL = new Color("#4fd1b5");
const RED = new Color("#ef5b5b");

const SETTLE_TIME = 0.32;
const HOP_TIME = 0.6;
const SHAKE_TIME = 0.4;
const FLASH_TIME = 0.7;

/**
 * Imperative Three.js view of a Hanoi game.
 *
 * It owns no game rules: callers push `SceneSnapshot`s and the scene diffs
 * them into animations. Rendering is on-demand — a frame loop only runs
 * while something is moving, so an idle board costs nothing.
 */
export class HanoiScene {
  readonly canvas: HTMLCanvasElement;

  private readonly container: HTMLElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(22, 1, 0.1, 120);
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new Raycaster();
  private readonly environment: Texture;

  private readonly rodGroup = new Group();
  private readonly diskGroup = new Group();
  private readonly rings: Mesh[] = [];
  private readonly ringMaterials: MeshBasicMaterial[] = [];
  private readonly geometries = new Set<BufferGeometry>();
  private readonly materials = new Set<Material>();
  private readonly textures = new Set<Texture>();

  private views: DiskView[] = [];
  private diskCount = 0;
  private epoch = -1;
  private selected: TowerIndex | null = null;
  private completed = false;

  private dragX: number | null = null;
  private hover: { tower: TowerIndex; status: HoverStatus } | null = null;
  private shake = -1;
  private readonly flash: [number, number, number] = [0, 0, 0];

  private width = 1;
  private height = 1;
  private raf = 0;
  private last = 0;
  private disposed = false;
  private readonly speed: number;

  private readonly onContextLost = (e: Event) => e.preventDefault();
  private readonly onContextRestored = () => this.requestRender();

  constructor(container: HTMLElement) {
    this.container = container;
    this.speed = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 3
      : 1;

    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute(
      "aria-label",
      "Three towers with a stack of coloured disks",
    );
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(this.canvas);
    this.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.onContextRestored);

    // Soft, cheap image-based lighting for reflections on the glossy disks.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.45;

    this.buildLights();
    this.buildStage();
    this.scene.add(this.rodGroup, this.diskGroup);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  // ───────────────────────────── public API ─────────────────────────────

  setState(snap: SceneSnapshot): void {
    if (this.disposed) return;
    if (snap.epoch !== this.epoch || snap.diskCount !== this.diskCount) {
      this.rebuild(snap);
      this.requestRender();
      return;
    }

    const desired = new Map<
      number,
      { tower: TowerIndex; level: number; lifted: boolean }
    >();
    snap.towers.forEach((stack, t) => {
      stack.forEach((disk, level) => {
        desired.set(disk, {
          tower: t as TowerIndex,
          level,
          lifted: snap.selected === t && level === stack.length - 1,
        });
      });
    });

    for (const v of this.views) {
      const d = desired.get(v.disk);
      if (!d) continue;
      if (d.tower !== v.tower) this.startMove(v, d.tower, d.level);
      else if (d.lifted !== v.lifted) this.startLift(v, d.lifted);
      v.tower = d.tower;
      v.level = d.level;
      v.lifted = d.lifted;
      v.glowTarget = d.lifted ? 1 : 0;
    }

    if (snap.selected === null) this.dragX = null;
    if (snap.completed && !this.completed) this.celebrate(snap);
    this.selected = snap.selected;
    this.completed = snap.completed;
    this.requestRender();
  }

  /** Feedback for a refused drop: shake the lifted disk, flash the tower. */
  reject(tower: TowerIndex): void {
    this.shake = 0;
    this.flash[tower] = 1;
    this.requestRender();
  }

  setHover(tower: TowerIndex | null, status: HoverStatus = "legal"): void {
    const same =
      (this.hover === null && tower === null) ||
      (this.hover !== null &&
        tower !== null &&
        this.hover.tower === tower &&
        this.hover.status === status);
    if (same) return;
    this.hover = tower === null ? null : { tower, status };
    this.requestRender();
  }

  /** Let the lifted disk follow the pointer horizontally while dragging. */
  dragTo(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const ndc = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const plane = new Plane(new Vector3(0, 1, 0), -liftY(this.diskCount));
    const hit = this.raycaster.ray.intersectPlane(plane, new Vector3());
    if (!hit) return;
    const limit = TOWER_SPACING + 0.5;
    this.dragX = Math.max(-limit, Math.min(limit, hit.x));
    this.requestRender();
  }

  endDrag(): void {
    if (this.dragX === null) return;
    this.dragX = null;
    this.requestRender();
  }

  /** Nearest tower column to a screen x — forgiving hit-testing for fingers. */
  towerAt(clientX: number): TowerIndex {
    const rect = this.canvas.getBoundingClientRect();
    const mid = rodTop(this.diskCount) / 2;
    let best: TowerIndex = 0;
    let bestDist = Infinity;
    for (const t of [0, 1, 2] as const) {
      const p = new Vector3(TOWER_X[t], mid, 0).project(this.camera);
      const screenX = rect.left + (p.x * 0.5 + 0.5) * rect.width;
      const dist = Math.abs(clientX - screenX);
      if (dist < bestDist) {
        bestDist = dist;
        best = t;
      }
    }
    return best;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener(
      "webglcontextrestored",
      this.onContextRestored,
    );
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.environment.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ───────────────────────────── construction ───────────────────────────

  private track<T extends BufferGeometry>(g: T): T {
    this.geometries.add(g);
    return g;
  }
  private trackMat<T extends Material>(m: T): T {
    this.materials.add(m);
    return m;
  }

  private buildLights(): void {
    this.scene.add(new HemisphereLight(0xa9bcff, 0x141a2a, 0.55));

    const key = new DirectionalLight(0xfff1dc, 2.4);
    key.position.set(3.5, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const cam = key.shadow.camera;
    cam.left = -6.5;
    cam.right = 6.5;
    cam.top = 6;
    cam.bottom = -6;
    cam.near = 1;
    cam.far = 24;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    this.scene.add(key);

    const rim = new DirectionalLight(0x7aa2ff, 0.9);
    rim.position.set(-5, 4, -4);
    this.scene.add(rim);
  }

  private buildStage(): void {
    // Rounded platform.
    const r = 0.55;
    const w = PLATFORM_W - 0.06;
    const d = PLATFORM_D - 0.06;
    const shape = new Shape();
    shape.moveTo(-w / 2 + r, -d / 2);
    shape.lineTo(w / 2 - r, -d / 2);
    shape.absarc(w / 2 - r, -d / 2 + r, r, -Math.PI / 2, 0, false);
    shape.lineTo(w / 2, d / 2 - r);
    shape.absarc(w / 2 - r, d / 2 - r, r, 0, Math.PI / 2, false);
    shape.lineTo(-w / 2 + r, d / 2);
    shape.absarc(-w / 2 + r, d / 2 - r, r, Math.PI / 2, Math.PI, false);
    shape.lineTo(-w / 2, -d / 2 + r);
    shape.absarc(-w / 2 + r, -d / 2 + r, r, Math.PI, Math.PI * 1.5, false);
    const platformGeo = this.track(
      new ExtrudeGeometry(shape, {
        depth: PLATFORM_H - 0.06,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 3,
        curveSegments: 14,
      }),
    );
    platformGeo.rotateX(-Math.PI / 2);
    platformGeo.translate(0, 0.03, 0);
    const platform = new Mesh(
      platformGeo,
      this.trackMat(
        new MeshStandardMaterial({
          color: "#1b2336",
          roughness: 0.5,
          metalness: 0.2,
        }),
      ),
    );
    platform.receiveShadow = true;
    this.scene.add(platform);

    // Round tower bases.
    const baseGeo = this.track(
      new LatheGeometry(roundedProfile(0, BASE_R, BASE_H, 0.04, 0), 72),
    );
    const baseMat = this.trackMat(
      new MeshStandardMaterial({
        color: "#2c3750",
        roughness: 0.38,
        metalness: 0.35,
      }),
    );
    const ringGeo = this.track(
      new RingGeometry(BASE_R - 0.16, BASE_R - 0.03, 72).rotateX(-Math.PI / 2),
    );
    for (const t of [0, 1, 2] as const) {
      const base = new Mesh(baseGeo, baseMat);
      base.position.set(TOWER_X[t], PLATFORM_H + BASE_H / 2, 0);
      base.receiveShadow = true;
      this.scene.add(base);

      const mat = this.trackMat(
        new MeshBasicMaterial({
          color: GOLD,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const ring = new Mesh(ringGeo, mat);
      ring.position.set(TOWER_X[t], BASE_TOP + 0.004, 0);
      ring.visible = false;
      ring.renderOrder = 2;
      this.scene.add(ring);
      this.rings.push(ring);
      this.ringMaterials.push(mat);
    }

    // Soft contact shadow so the platform sits in the dark rather than floats.
    const blob = document.createElement("canvas");
    blob.width = blob.height = 128;
    const ctx = blob.getContext("2d");
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      g.addColorStop(0, "rgba(0,0,0,0.65)");
      g.addColorStop(0.55, "rgba(0,0,0,0.28)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const blobTex = new CanvasTexture(blob);
    this.textures.add(blobTex);
    const blobMesh = new Mesh(
      this.track(new PlaneGeometry(PLATFORM_W * 1.45, PLATFORM_D * 2.1)),
      this.trackMat(
        new MeshBasicMaterial({
          map: blobTex,
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    blobMesh.rotation.x = -Math.PI / 2;
    blobMesh.position.y = -0.03;
    blobMesh.renderOrder = -1;
    this.scene.add(blobMesh);
  }

  private disposeGroup(group: Group, material: boolean): void {
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof Mesh) {
        this.geometries.delete(child.geometry);
        child.geometry.dispose();
        if (material) {
          const m = child.material as Material;
          this.materials.delete(m);
          m.dispose();
        }
      }
    }
  }

  private rebuild(snap: SceneSnapshot): void {
    this.disposeGroup(this.rodGroup, false);
    this.disposeGroup(this.diskGroup, true);
    this.views = [];

    const n = snap.diskCount;
    this.diskCount = n;
    this.epoch = snap.epoch;
    this.selected = snap.selected;
    this.completed = snap.completed;
    this.dragX = null;
    this.shake = -1;
    this.flash.fill(0);

    // Rods: brushed metal with a rounded tip.
    const top = rodTop(n);
    const rodLen = top - BASE_TOP;
    const rodGeo = this.track(new CylinderGeometry(ROD_R, ROD_R, rodLen, 32));
    const tipGeo = this.track(new SphereGeometry(ROD_R, 24, 16));
    if (!this.rodMaterial) {
      this.rodMaterial = this.trackMat(
        new MeshStandardMaterial({
          color: "#c4cad6",
          metalness: 0.85,
          roughness: 0.28,
        }),
      );
    }
    for (const t of [0, 1, 2] as const) {
      const rod = new Mesh(rodGeo, this.rodMaterial);
      rod.position.set(TOWER_X[t], BASE_TOP + rodLen / 2, 0);
      rod.castShadow = true;
      rod.receiveShadow = true;
      const tip = new Mesh(tipGeo, this.rodMaterial);
      tip.position.set(TOWER_X[t], top, 0);
      tip.castShadow = true;
      this.rodGroup.add(rod, tip);
    }

    // Disks.
    snap.towers.forEach((stack, t) => {
      stack.forEach((disk, level) => {
        const r = diskRadius(disk, n);
        const geo = this.track(
          new LatheGeometry(
            roundedProfile(HOLE_R, r, DISK_HEIGHT, 0.075, 0.03),
            72,
          ),
        );
        const color = new Color(DISK_COLORS[(disk - 1) % DISK_COLORS.length]);
        const material = this.trackMat(
          new MeshPhysicalMaterial({
            color,
            roughness: 0.36,
            metalness: 0.08,
            clearcoat: 0.45,
            clearcoatRoughness: 0.25,
            emissive: color,
            emissiveIntensity: 0,
          }),
        );
        const mesh = new Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const lifted = snap.selected === t && level === stack.length - 1;
        mesh.position.set(
          TOWER_X[t as TowerIndex],
          lifted ? liftY(n) : restY(level),
          0,
        );
        this.diskGroup.add(mesh);
        this.views.push({
          disk,
          mesh,
          material,
          color,
          tower: t as TowerIndex,
          level,
          lifted,
          path: null,
          settle: -1,
          hop: Number.NEGATIVE_INFINITY,
          glow: lifted ? 1 : 0,
          glowTarget: lifted ? 1 : 0,
        });
      });
    });

    this.fitCamera();
  }

  private rodMaterial: MeshStandardMaterial | null = null;

  // ───────────────────────────── camera ─────────────────────────────────

  private resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(this.container.clientWidth));
    const h = Math.max(1, Math.floor(this.container.clientHeight));
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.fitCamera();
    this.requestRender();
  }

  /** Frame the platform + tallest lifted disk for the current aspect ratio. */
  private fitCamera(): void {
    const n = Math.max(this.diskCount, 1);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);

    const top = liftY(n) + DISK_HEIGHT / 2 + 0.2;
    const bottom = -0.1;
    const sceneH = top - bottom;
    const sceneW = PLATFORM_W + 0.4;

    // Wide boards are viewed nearly side-on; tall (portrait) ones from higher
    // up, so the platform uses the extra vertical room.
    const tall = Math.min(1, Math.max(0, (1.5 - aspect) / 0.7));
    const elevation = ((15 + 17 * tall) * Math.PI) / 180;
    const dir = new Vector3(0, Math.sin(elevation), Math.cos(elevation));
    const distH = sceneH / 2 / tanHalf;
    const distW = sceneW / 2 / (tanHalf * aspect);
    const dist = Math.max(distH, distW) + PLATFORM_D * 0.45;

    const target = new Vector3(0, (top + bottom) / 2 - 0.05, 0);
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  // ───────────────────────────── animation ──────────────────────────────

  private startLift(v: DiskView, lifted: boolean): void {
    const x = v.mesh.position.x;
    const toY = lifted ? liftY(this.diskCount) : restY(v.level);
    v.path = {
      pts: [v.mesh.position.clone(), new Vector3(x, toY, 0)],
      durs: [lifted ? 0.2 : 0.18],
      eases: [lifted ? outCubic : inCubic],
      seg: 0,
      t: 0,
      lands: !lifted,
    };
    v.settle = -1;
  }

  private startMove(v: DiskView, tower: TowerIndex, level: number): void {
    const cur = v.mesh.position.clone();
    const travel = liftY(this.diskCount);
    const destX = TOWER_X[tower];
    const pts: Vector3[] = [cur];
    const durs: number[] = [];
    const eases: Ease[] = [];
    if (cur.y < travel - 0.01) {
      pts.push(new Vector3(cur.x, travel, 0));
      durs.push(0.12 + 0.14 * ((travel - cur.y) / (travel - restY(0))));
      eases.push(outCubic);
    }
    pts.push(new Vector3(destX, travel, 0));
    durs.push(0.3 + 0.07 * (Math.abs(destX - cur.x) / TOWER_SPACING));
    eases.push(inOutCubic);
    pts.push(new Vector3(destX, restY(level), 0));
    durs.push(0.24);
    eases.push(inCubic);
    v.path = { pts, durs, eases, seg: 0, t: 0, lands: true };
    v.settle = -1;
  }

  private celebrate(snap: SceneSnapshot): void {
    const goal = snap.towers[2];
    // Top disk first, so the wave ripples down the stack after the landing.
    for (let i = goal.length - 1, order = 0; i >= 0; i--, order++) {
      const v = this.views.find((x) => x.disk === goal[i]);
      if (v) v.hop = -(0.75 + order * 0.07);
    }
  }

  private requestRender(): void {
    if (this.disposed || this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    const busy = this.update(dt);
    this.renderer.render(this.scene, this.camera);
    if (busy) this.raf = requestAnimationFrame(this.tick);
  };

  /** Advance animations. Returns true while another frame is needed. */
  private update(dt: number): boolean {
    let busy = false;
    const sdt = dt * this.speed;

    let shakeOffset = 0;
    if (this.shake >= 0) {
      this.shake += sdt;
      const u = this.shake / SHAKE_TIME;
      if (u >= 1) this.shake = -1;
      else {
        shakeOffset = Math.sin(u * Math.PI * 6) * 0.1 * (1 - u);
        busy = true;
      }
    }

    for (const v of this.views) {
      const pos = v.mesh.position;
      const baseY = v.lifted ? liftY(this.diskCount) : restY(v.level);
      const baseX = TOWER_X[v.tower];

      if (v.path) {
        busy = true;
        const p = v.path;
        let remaining = sdt;
        let done = false;
        while (remaining > 0) {
          const left = p.durs[p.seg] - p.t;
          if (remaining >= left) {
            remaining -= left;
            p.seg++;
            p.t = 0;
            if (p.seg >= p.durs.length) {
              done = true;
              break;
            }
          } else {
            p.t += remaining;
            remaining = 0;
          }
        }
        if (done) {
          pos.set(baseX, baseY, 0);
          v.path = null;
          if (p.lands) v.settle = 0;
        } else {
          const k = p.eases[p.seg](p.t / p.durs[p.seg]);
          pos.lerpVectors(p.pts[p.seg], p.pts[p.seg + 1], k);
        }
      } else {
        // Horizontal: follow the pointer while dragging, otherwise rest.
        let targetX = baseX;
        if (v.lifted) {
          if (this.dragX !== null) targetX = this.dragX;
          targetX += shakeOffset;
        }
        const dx = targetX - pos.x;
        if (Math.abs(dx) > 0.001) {
          pos.x += dx * (1 - Math.exp(-sdt * 18));
          busy = true;
        } else pos.x = targetX;

        // Vertical: landing squash and celebration hop override resting.
        let yOffset = 0;
        let sy = 1;
        if (v.settle >= 0) {
          v.settle += sdt;
          const u = v.settle / SETTLE_TIME;
          if (u >= 1) v.settle = -1;
          else {
            sy = 1 - 0.09 * Math.sin(u * Math.PI) * (1 - u * 0.6);
            yOffset -= ((1 - sy) * DISK_HEIGHT) / 2;
            busy = true;
          }
        }
        if (v.hop > Number.NEGATIVE_INFINITY) {
          v.hop += sdt;
          if (v.hop >= 0) {
            const u = v.hop / HOP_TIME;
            if (u >= 1) v.hop = Number.NEGATIVE_INFINITY;
            else yOffset += Math.sin(u * Math.PI) * 0.42;
          }
          busy = true;
        }
        pos.y = baseY + yOffset;
        v.mesh.scale.set(1 + (1 - sy) * 0.35, sy, 1 + (1 - sy) * 0.35);
      }

      const dg = v.glowTarget - v.glow;
      if (Math.abs(dg) > 0.004) {
        v.glow += dg * (1 - Math.exp(-sdt * 14));
        busy = true;
      } else v.glow = v.glowTarget;
      v.material.emissiveIntensity = v.glow * 0.38;
    }

    // Tower rings: selection, hover legality, rejection flash.
    for (let i = 0; i < 3; i++) {
      let color: Color = GOLD;
      let opacity = 0;
      if (this.selected === i) opacity = 0.55;
      if (this.hover && this.hover.tower === i && this.selected !== i) {
        color = this.hover.status === "legal" ? TEAL : RED;
        opacity = 0.5;
      }
      if (this.flash[i] > 0) {
        this.flash[i] = Math.max(0, this.flash[i] - sdt / FLASH_TIME);
        color = RED;
        opacity = Math.max(opacity, this.flash[i] * 0.9);
        busy = true;
      }
      this.ringMaterials[i].color.copy(color);
      this.ringMaterials[i].opacity = opacity;
      this.rings[i].visible = opacity > 0.01;
    }

    return busy;
  }
}

/**
 * Closed (x, y) profile of a rounded-edge cylinder / annulus for a Lathe.
 * `inner` = 0 gives a solid disc. Wound so normals face outward.
 */
function roundedProfile(
  inner: number,
  outer: number,
  height: number,
  bevel: number,
  innerBevel: number,
): Vector2[] {
  const hh = height / 2;
  const b = Math.min(bevel, hh * 0.95, outer - inner - 0.01);
  const ib = inner > 0 ? Math.min(innerBevel, hh * 0.5) : 0;
  const steps = 6;
  const pts: Vector2[] = [];

  // Bottom face, from the hole outwards.
  pts.push(new Vector2(inner + ib, -hh));
  pts.push(new Vector2(outer - b, -hh));
  // Bottom-outer corner.
  for (let k = 1; k <= steps; k++) {
    const a = -Math.PI / 2 + (k / steps) * (Math.PI / 2);
    pts.push(new Vector2(outer - b + b * Math.cos(a), -hh + b + b * Math.sin(a)));
  }
  // Top-outer corner.
  for (let k = 1; k <= steps; k++) {
    const a = (k / steps) * (Math.PI / 2);
    pts.push(new Vector2(outer - b + b * Math.cos(a), hh - b + b * Math.sin(a)));
  }
  // Top face back to the hole.
  pts.push(new Vector2(inner + ib, hh));
  if (inner > 0) {
    // Top-inner corner, then down the hole wall, then bottom-inner corner.
    for (let k = 1; k <= 3; k++) {
      const a = Math.PI / 2 + (k / 3) * (Math.PI / 2);
      pts.push(new Vector2(inner + ib + ib * Math.cos(a), hh - ib + ib * Math.sin(a)));
    }
    for (let k = 1; k <= 3; k++) {
      const a = Math.PI + (k / 3) * (Math.PI / 2);
      pts.push(new Vector2(inner + ib + ib * Math.cos(a), -hh + ib + ib * Math.sin(a)));
    }
  } else {
    pts.push(new Vector2(0, hh));
    pts.push(new Vector2(0, -hh));
  }
  return pts;
}
