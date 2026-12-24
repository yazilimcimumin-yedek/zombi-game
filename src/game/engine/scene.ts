import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AMMO_STATION_INTERACT_RADIUS,
  AMMO_STATIONS,
  ARENA_OBSTACLES,
  BARREL_SPAWN_POINTS,
  ERAS,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_TURRETS,
  PLAYER_BASE_SPEED,
  PLAYER_CROUCH_MULT,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULT,
  SHOP_CRATE_POS,
  SHOP_INTERACT_RADIUS,
  WEAPON_ORDER,
  WEAPONS,
} from '../config';
import { GameNetworkClient } from '../network';
import { resolveCircleObstacles } from '../rules';
import {
  BeamEvent,
  EraLevel,
  ExplosionEvent,
  GamePhase,
  HitResultEvent,
  HudSnapshot,
  LanInfo,
  PickupEvent,
  PlayerSnapshot,
  RobotState,
  RoomStateSnapshot,
  RoomSummary,
  WeaponId,
  ZombieSnapshot,
} from '../types';
import { ProceduralAudio } from './audio';
import { createMaterialLibrary, MaterialLibrary } from './materials';
import {
  ArticulatedPlayer,
  ArticulatedRobot,
  ArticulatedZombie,
  buildMineModel,
  buildPickupModel,
  buildQuarantineWorld,
  buildRobotModel,
  buildTeammateModel,
  buildTurretModel,
  buildZombieModel,
  WorldRefs,
} from './models';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { buildThirdPersonWeapon, buildWeaponViewModel, WeaponViewModel } from './weapons';

const MAX_PARTICLES = 240;
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

interface TracerSlot {
  mesh: THREE.Line;
  life: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onLanInfo: (lan: LanInfo) => void;
  onRoomsList: (rooms: RoomSummary[]) => void;
  onError: (msg: string) => void;
  onShopToast: (msg: string) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class QuarantineEngine {
  private container: HTMLElement;
  private cb: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private tex: ProceduralTextureSet;
  private mats: MaterialLibrary;
  private world: WorldRefs;
  private audio: ProceduralAudio;
  public net: GameNetworkClient;

  // Viewmodels
  private viewModelAnchor = new THREE.Group();
  private viewModels = new Map<WeaponId, WeaponViewModel>();
  private currentViewModel: WeaponViewModel | null = null;
  private muzzleLight: THREE.PointLight;

  // Dynamic actor pools
  private zombieMeshes = new Map<string, { model: ArticulatedZombie; targetX: number; targetZ: number; targetYaw: number; snap: ZombieSnapshot; animPhase: number }>();
  private teammateMeshes = new Map<string, { model: ArticulatedPlayer; targetX: number; targetY: number; targetZ: number; targetYaw: number; snap: PlayerSnapshot; animPhase: number }>();
  private turretMeshes = new Map<string, THREE.Group>();
  private robotMeshes = new Map<string, { model: ArticulatedRobot; targetX: number; targetY: number; targetZ: number; targetYaw: number; snap: RobotState; phase: number }>();
  private pickupMeshes = new Map<string, THREE.Group>();
  private mineMeshes = new Map<string, THREE.Group>();
  private airstrikeMarkers = new Map<string, THREE.Mesh>();
  private projectileMeshes = new Map<string, THREE.Mesh>();

  // Pooled particles (zero-GC)
  private particleInst: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private tracers: TracerSlot[] = [];
  private lastEraVisual: EraLevel = 1;
  private groanCooldown = 3.5;
  private ashPoints: THREE.Points;
  private mistPoints: THREE.Points;

  // Simulation state
  private phase: GamePhase = 'title';
  private solo = true;
  private roomState: RoomStateSnapshot | null = null;
  private playerId = '';
  private pingMs = 0;
  private shopOpen = false;
  private paused = false;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Local player physics
  private px = 0;
  private py = 0;
  private pz = 4.2;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private yaw = 0;
  private pitch = 0;
  private onGround = true;
  private stamina = 100;
  private distSinceStep = 0;
  private bobPhase = 0;
  private strafeTilt = 0;

  // Weapon state
  private activeWeapon: WeaponId = 'm9';
  private ownedWeapons: WeaponId[] = ['m9'];
  private magAmmo: Record<WeaponId, number> = {
    m9: 15, mp5: 30, benelli: 8, m4a1: 30, ak47: 30, awp: 5, vector: 36, mg4: 75, mgl: 6, plasma: 24, railgun: 4,
  };
  private reserveAmmo: Record<WeaponId, number> = {
    m9: 90, mp5: 180, benelli: 48, m4a1: 180, ak47: 150, awp: 30, vector: 216, mg4: 225, mgl: 24, plasma: 120, railgun: 28,
  };
  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.35;
  private ads = false;
  private adsLerp = 0;
  private recoilKickZ = 0;
  private recoilKickPitch = 0;
  private muzzleFlashTimer = 0;
  private swayX = 0;
  private swayY = 0;
  private weaponSwitchDrop = 0;

  // Juice
  private trauma = 0;
  private hitstopTimer = 0;
  private damageFlash = 0;
  private damageAngle = 0;
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'none' | 'hit' | 'headshot' | 'kill' = 'none';
  private lastBanner: string | null = null;
  private bannerTimer = 0;
  private bestWaveLocal = 1;

  // Input
  private keys = new Set<string>();
  private mouseDown = false;
  private justPressedFire = false;
  private frameId = 0;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private netMoveAccum = 0;
  private titleTime = 0;
  private disposed = false;

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.cb = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    try {
      const savedBest = Number(localStorage.getItem('kizil_best_wave') || '1');
      if (Number.isFinite(savedBest) && savedBest > 1) this.bestWaveLocal = savedBest;
    } catch {
      // ignore storage errors
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    const rect = container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    this.renderer.setSize(w, h, false);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x232f3f);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x232f3f, 0.0122);

    // Subtle twilight atmospheric sky dome (warm amber horizon haze fading into cold steel zenith)
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 64;
    skyCanvas.height = 256;
    const sCtx = skyCanvas.getContext('2d')!;
    const sg = sCtx.createLinearGradient(0, 0, 0, 256);
    sg.addColorStop(0, '#0d141d');
    sg.addColorStop(0.45, '#1f2b3a');
    sg.addColorStop(0.56, '#463734');
    sg.addColorStop(0.65, '#2b2829');
    sg.addColorStop(1, '#181c22');
    sCtx.fillStyle = sg;
    sCtx.fillRect(0, 0, 64, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(155, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.scene.add(skyDome);

    // Pale twilight moon glowing cleanly above the dark pine valley
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(6.8, 28),
      new THREE.MeshBasicMaterial({ color: 0xe6efff, fog: false, transparent: true, opacity: 0.78 })
    );
    moon.position.set(28, 38, -95);
    moon.lookAt(0, 0, 0);
    this.scene.add(moon);

    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.05, 190);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Zero-dependency PBR Studio Environment Map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced warm/cool twilight quarantine lighting rig (1 shadow caster)
    const hemi = new THREE.HemisphereLight(0x9ac2e8, 0x3f3c33, 1.22);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd7a8, 2.25);
    keyLight.position.set(22, 34, 18);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 95;
      keyLight.shadow.camera.left = -36;
      keyLight.shadow.camera.right = 36;
      keyLight.shadow.camera.top = 36;
      keyLight.shadow.camera.bottom = -36;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6db6f2, 0.92);
    rimLight.position.set(-24, 18, -26);
    this.scene.add(rimLight);

    // Warm sodium corner floodlights (unshadowed, capped at 3)
    const f1 = new THREE.PointLight(0xffb454, 18, 28, 1.6);
    f1.position.set(21, 8.2, -21);
    const f2 = new THREE.PointLight(0xffb454, 18, 28, 1.6);
    f2.position.set(-21, 8.2, 21);
    const f3 = new THREE.PointLight(0x7fb5ff, 14, 26, 1.6);
    f3.position.set(21, 8.2, 21);
    this.scene.add(f1, f2, f3);

    this.tex = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.mats = createMaterialLibrary(this.tex, this.isSoftwareGl);
    this.world = buildQuarantineWorld(this.scene, this.mats, this.tex, BARREL_SPAWN_POINTS);

    // Attach weapon viewmodel anchor to camera
    this.camera.add(this.viewModelAnchor);
    this.muzzleLight = new THREE.PointLight(0xffbb55, 0, 12, 2);
    this.muzzleLight.position.set(0.15, -0.1, -0.95);
    this.camera.add(this.muzzleLight);
    this.viewModelAnchor.visible = false;

    for (const wid of WEAPON_ORDER) {
      const vm = buildWeaponViewModel(wid, this.mats, this.tex);
      vm.group.visible = false;
      this.viewModels.set(wid, vm);
      this.viewModelAnchor.add(vm.group);
    }
    this.equipViewModel('m9');

    // Instanced zero-GC particle pool
    const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInst = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleInst.frustumCulled = false;
    this.particleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -100, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1,
        scale: 0, gravity: 9.8,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleInst.setMatrixAt(i, _mat4);
      this.particleInst.setColorAt(i, _color);
    }
    this.scene.add(this.particleInst);

    // Atmospheric drifting ash/embers
    const ashCount = 120;
    const ashPos = new Float32Array(ashCount * 3);
    for (let i = 0; i < ashCount; i++) {
      ashPos[i * 3] = (Math.random() - 0.5) * 60;
      ashPos[i * 3 + 1] = 0.5 + Math.random() * 14;
      ashPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const ashGeo = new THREE.BufferGeometry();
    ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
    const ashMat = new THREE.PointsMaterial({
      color: 0xffc88c,
      size: 0.14,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.ashPoints = new THREE.Points(ashGeo, ashMat);
    this.scene.add(this.ashPoints);

    // Subtle forest edge fireflies / mist motes framing the surrounding woodland
    const mistCount = 96;
    const mistPos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 28 + Math.random() * 28;
      mistPos[i * 3] = Math.cos(ang) * rad;
      mistPos[i * 3 + 1] = 0.6 + Math.random() * 5.2;
      mistPos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mistMat = new THREE.PointsMaterial({
      color: 0xa7f3a0,
      size: 0.2,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(mistGeo, mistMat);
    this.scene.add(this.mistPoints);

    this.audio = new ProceduralAudio();

    // Initialize WebSocket network client
    this.net = new GameNetworkClient({
      onWelcome: (pid, lan, rooms) => {
        this.playerId = pid;
        this.cb.onLanInfo(lan);
        this.cb.onRoomsList(rooms);
        this.emitHud();
      },
      onRoomsList: (rooms) => this.cb.onRoomsList(rooms),
      onPing: (ms) => {
        this.pingMs = ms;
      },
      onError: (msg) => this.cb.onError(msg),
      onConnectionChange: () => this.emitHud(),
      onRoomJoined: (state, solo) => {
        this.solo = solo;
        if (this.net.playerId) this.playerId = this.net.playerId;
        this.roomState = state;
        this.resetLocalAmmo();
        const me = state.players.find((p) => p.id === this.playerId) ?? (solo ? state.players[0] : undefined);
        if (me) {
          this.playerId = me.id;
          this.px = me.x;
          this.py = me.y;
          this.pz = me.z;
          this.vx = 0;
          this.vy = 0;
          this.vz = 0;
          this.yaw = me.yaw;
          this.pitch = 0;
          this.ownedWeapons = [...me.ownedWeapons];
          this.equipViewModel(me.weaponId);
        }
        this.phase = state.phase === 'gameover' ? 'gameover' : 'playing';
        this.paused = false;
        this.shopOpen = false;
        this.keys.clear();
        this.mouseDown = false;
        this.viewModelAnchor.visible = true;
        document.body.dataset.state = 'playing';
        this.showBanner(`DALGA ${state.wave} BAŞLADI`);
        this.emitHud();
      },
      onRoomState: (state, hits, explosions, beams, pickups) => {
        this.roomState = state;
        const me = state.players.find((p) => p.id === this.playerId);
        if (me) {
          this.ownedWeapons = [...me.ownedWeapons];
          if (!this.ownedWeapons.includes(this.activeWeapon)) {
            this.equipViewModel(me.weaponId);
          }
        }
        if (state.bestWave > this.bestWaveLocal) {
          this.bestWaveLocal = state.bestWave;
          try {
            localStorage.setItem('kizil_best_wave', String(this.bestWaveLocal));
          } catch {
            // noop
          }
        }
        if (state.phase === 'gameover' && this.phase !== 'gameover') {
          this.phase = 'gameover';
          this.shopOpen = false;
          this.exitPointerLock();
          document.body.dataset.state = 'gameover';
        } else if (this.phase === 'playing' || this.phase === 'intermission') {
          if (state.phase === 'intermission') {
            this.phase = 'intermission';
          } else if (state.phase === 'playing') {
            this.phase = 'playing';
          }
        }
        this.audio.setWaveActive(state.phase === 'playing');
        if (hits) this.processHitEvents(hits);
        if (explosions) this.processExplosions(explosions);
        if (beams) this.processBeams(beams);
        if (pickups) this.processPickups(pickups);
        this.syncEraVisuals(state.eraLevel, state.upgrades.shockBarrierLevel > 0);
        this.syncWorldEntities(state);
      },
      onWaveStart: (wave) => {
        this.audio.playWaveHorn(false);
        this.audio.setWaveActive(true);
        this.showBanner(`DALGA ${wave} BAŞLADI`);
        this.phase = 'playing';
      },
      onWaveClear: (wave, bonus) => {
        this.audio.playWaveHorn(true);
        this.audio.setWaveActive(false);
        this.showBanner(`DALGA ${wave} TEMİZLENDİ · +$${bonus}`);
      },
      onWaveBoss: (wave) => {
        this.audio.playBossSiren();
        this.showBanner(`DİKKAT: DALGA ${wave} — KIZIL ALFA BOSS!`);
        this.trauma = Math.min(1, this.trauma + 0.55);
      },
      onEraUpgraded: (eraLevel, name, buyerName) => {
        this.audio.playEraUpgrade();
        this.syncEraVisuals(eraLevel, (this.roomState?.upgrades.shockBarrierLevel ?? 0) > 0);
        this.showBanner(`ÇAĞ ${eraLevel}: ${name.toUpperCase()}`);
        this.cb.onShopToast(`${buyerName} takımı ${name} seviyesine yükseltti!`);
      },
      onAirstrikeCalled: (_x, _z, by) => {
        this.audio.playAirstrikeIncoming();
        this.showBanner(`TOPÇU HAVA DESTEĞİ — ${by.toUpperCase()}`);
      },
      onGameOver: () => {
        this.phase = 'gameover';
        this.audio.setWaveActive(false);
        this.shopOpen = false;
        this.exitPointerLock();
        document.body.dataset.state = 'gameover';
        this.emitHud();
      },
      onPlayerHurt: (pid, _dmg, fromX, fromZ) => {
        if (pid === this.playerId) {
          this.damageFlash = 0.85;
          this.trauma = Math.min(1, this.trauma + 0.42);
          this.damageAngle = Math.atan2(fromX - this.px, fromZ - this.pz) - this.yaw;
          this.audio.playHurt();
        }
      },
      onShopBought: (buyerName, itemName, price) => {
        this.cb.onShopToast(`${buyerName} aldı: ${itemName} (-$${price})`);
      },
      onShopResult: (res) => {
        if (res.ok) {
          this.audio.playShopBuy();
          if (res.weaponId) {
            if (!this.ownedWeapons.includes(res.weaponId)) {
              this.ownedWeapons.push(res.weaponId);
            }
            this.magAmmo[res.weaponId] = WEAPONS[res.weaponId].magSize;
            this.reserveAmmo[res.weaponId] = WEAPONS[res.weaponId].reserveStart;
            this.equipViewModel(res.weaponId);
          }
        } else if (res.reason) {
          this.cb.onError(res.reason);
        }
      },
      onAmmoRefill: (scope) => {
        if (scope === 'reset') {
          this.resetLocalAmmo();
        } else if (scope === 'single') {
          const w = WEAPONS[this.activeWeapon];
          this.reserveAmmo[this.activeWeapon] = Math.min(w.reserveMax, this.reserveAmmo[this.activeWeapon] + w.magSize * 2);
          this.audio.playPickup('ammo');
        } else if (scope === 'bonus') {
          for (const wid of this.ownedWeapons) {
            const w = WEAPONS[wid];
            this.reserveAmmo[wid] = Math.min(w.reserveMax, this.reserveAmmo[wid] + w.magSize);
          }
          this.audio.playPickup('ammo');
        } else {
          for (const wid of this.ownedWeapons) {
            this.magAmmo[wid] = WEAPONS[wid].magSize;
            this.reserveAmmo[wid] = WEAPONS[wid].reserveMax;
          }
          this.audio.playPickup('ammo');
        }
      },
    });
    this.net.connect();

    this.bindEvents();
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.tick();
  }

  private resetLocalAmmo(): void {
    for (const wid of WEAPON_ORDER) {
      this.magAmmo[wid] = WEAPONS[wid].magSize;
      this.reserveAmmo[wid] = WEAPONS[wid].reserveStart;
    }
    this.reloading = false;
    this.reloadTimer = 0;
  }

  private showBanner(text: string): void {
    this.lastBanner = text;
    this.bannerTimer = 3.2;
  }

  private equipViewModel(wid: WeaponId): void {
    if (this.currentViewModel) {
      this.currentViewModel.group.visible = false;
    }
    this.activeWeapon = wid;
    const vm = this.viewModels.get(wid) || null;
    this.currentViewModel = vm;
    if (vm) {
      vm.group.visible = true;
    }
    this.reloading = false;
    this.reloadTimer = 0;
    this.weaponSwitchDrop = 0.16;
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
    scale: number,
    gravity = 12,
    maxLife = 0.45
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI;
      const spd = speed * (0.45 + Math.random() * 0.75);
      slot.vx = Math.cos(theta) * Math.cos(phi) * spd;
      slot.vy = Math.abs(Math.sin(phi)) * spd + 1.2;
      slot.vz = Math.sin(theta) * Math.cos(phi) * spd;
      slot.life = maxLife * (0.6 + Math.random() * 0.5);
      slot.maxLife = slot.life;
      slot.scale = scale * (0.7 + Math.random() * 0.7);
      slot.gravity = gravity;
      slot.color.setHex(colorHex);
    }
  }

  private addTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ mesh: line, life: 0.065 });
  }

  private processHitEvents(hits: HitResultEvent[]): void {
    for (const h of hits) {
      if (h.shooterId === this.playerId && !h.isTurret) {
        this.hitmarkerTimer = h.killed ? 0.22 : 0.14;
        this.hitmarkerKind = h.killed ? (h.headshot ? 'headshot' : 'kill') : h.headshot ? 'headshot' : 'hit';
        this.audio.playHitmarker(h.headshot, h.killed);
        if (h.killed) {
          this.hitstopTimer = h.headshot ? 0.036 : 0.022;
        }
      }
      if (h.barrelId) {
        this.spawnParticles(h.x, h.y, h.z, 8, 0xffc660, 5.5, 0.85, 10, 0.35);
      } else {
        this.spawnParticles(
          h.x,
          h.y,
          h.z,
          h.headshot ? 14 : 7,
          h.headshot ? 0xff4b2b : 0x8f1515,
          h.headshot ? 6.2 : 4.1,
          h.headshot ? 1.1 : 0.8,
          14,
          0.42
        );
      }
      if (h.isTurret) {
        const turretMesh = this.turretMeshes.get(h.shooterId);
        if (turretMesh) {
          _v1.copy(turretMesh.position).add(_v2.set(0, 1.04, 0));
          _v2.set(h.x, h.y, h.z);
          this.addTracer(_v1, _v2, 0xffc65c);
        }
      }
    }
  }

  private syncEraVisuals(eraLevel: EraLevel, shockOn: boolean): void {
    this.world.shockGroup.visible = shockOn;
    if (eraLevel !== this.lastEraVisual) {
      this.lastEraVisual = eraLevel;
      const hex = ERAS[eraLevel].color;
      this.world.shopHoloMat.color.set(hex);
      this.world.shopHoloMat.emissive.set(hex);
      this.world.shopLight.color.set(hex);
    }
  }

  private processBeams(beams: BeamEvent[]): void {
    for (const b of beams) {
      _v1.set(b.x1, b.y1, b.z1);
      _v2.set(b.x2, b.y2, b.z2);
      this.addTracer(_v1, _v2, b.color);
      if (b.kind === 'drone') {
        this.audio.playRobotShot('drone');
      } else if (b.kind === 'mech') {
        this.audio.playRobotShot('mech');
      }
      if (b.kind === 'rail') {
        this.spawnParticles(b.x2, b.y2, b.z2, 14, 0x22d3ee, 7.5, 1.1, 6, 0.36);
      } else if (b.kind === 'shock') {
        this.spawnParticles(b.x2, b.y2, b.z2, 6, 0x38bdf8, 4.5, 0.7, 5, 0.25);
      }
    }
  }

  private processPickups(pickups: PickupEvent[]): void {
    for (const p of pickups) {
      if (p.playerId === this.playerId || p.byRobot) {
        this.audio.playPickup(p.kind);
      }
      const c = p.kind === 'ammo' ? 0x4ade80 : p.kind === 'cash' ? 0xfbbf24 : 0xef4444;
      this.spawnParticles(p.x, 0.6, p.z, 10, c, 4.2, 0.8, 6, 0.35);
    }
  }

  private processExplosions(explosions: ExplosionEvent[]): void {
    for (const ex of explosions) {
      if (ex.kind === 'acid') {
        this.spawnParticles(ex.x, 0.3, ex.z, 18, 0x9bff2e, 5.5, 1.4, 9, 0.55);
      } else if (ex.kind === 'plasma') {
        this.spawnParticles(ex.x, ex.y + 0.2, ex.z, 22, 0x06b6d4, 7.2, 1.4, 4, 0.42);
      } else {
        this.audio.playExplosion();
        this.trauma = Math.min(1, this.trauma + (ex.kind === 'airstrike' ? 0.75 : 0.55));
        this.spawnParticles(ex.x, ex.y + 0.3, ex.z, 34, 0xff8c24, 10.5, 2.2, 8, 0.65);
        this.spawnParticles(ex.x, ex.y + 0.6, ex.z, 18, 0x3b3d42, 6.5, 2.9, -2.5, 0.9);
      }
    }
  }

  private syncWorldEntities(state: RoomStateSnapshot): void {
    // Sync barrels visibility
    for (const b of state.barrels) {
      const bm = this.world.barrelMeshes.get(b.id);
      if (bm) bm.visible = !b.exploded;
    }

    // Sync zombies
    const seenZ = new Set<string>();
    for (const z of state.zombies) {
      seenZ.add(z.id);
      let entry = this.zombieMeshes.get(z.id);
      if (!entry) {
        const model = buildZombieModel(z.kind, this.mats, this.tex);
        model.group.position.set(z.x, z.y, z.z);
        model.group.rotation.y = z.yaw;
        this.scene.add(model.group);
        entry = { model, targetX: z.x, targetZ: z.z, targetYaw: z.yaw, snap: z, animPhase: Math.random() * 10 };
        this.zombieMeshes.set(z.id, entry);
      }
      entry.targetX = z.x;
      entry.targetZ = z.z;
      entry.targetYaw = z.yaw;
      entry.snap = z;
    }
    for (const [id, entry] of this.zombieMeshes) {
      if (!seenZ.has(id)) {
        this.scene.remove(entry.model.group);
        this.zombieMeshes.delete(id);
      }
    }

    // Sync remote teammates
    const seenP = new Set<string>();
    for (const p of state.players) {
      if (p.id === this.playerId) continue;
      seenP.add(p.id);
      let entry = this.teammateMeshes.get(p.id);
      if (!entry) {
        const model = buildTeammateModel(p.name, p.color, p.weaponId, this.mats);
        model.group.position.set(p.x, p.y, p.z);
        this.scene.add(model.group);
        entry = { model, targetX: p.x, targetY: p.y, targetZ: p.z, targetYaw: p.yaw, snap: p, animPhase: 0 };
        this.teammateMeshes.set(p.id, entry);
      }
      entry.targetX = p.x;
      entry.targetY = p.y;
      entry.targetZ = p.z;
      entry.targetYaw = p.yaw;
      entry.snap = p;
      if (entry.model.currentWeaponId !== p.weaponId) {
        entry.model.weaponMount.clear();
        entry.model.weaponMount.add(buildThirdPersonWeapon(p.weaponId, this.mats));
        entry.model.currentWeaponId = p.weaponId;
      }
    }
    for (const [id, entry] of this.teammateMeshes) {
      if (!seenP.has(id)) {
        this.scene.remove(entry.model.group);
        this.teammateMeshes.delete(id);
      }
    }

    // Sync turrets
    const seenT = new Set<string>();
    for (const t of state.turrets) {
      seenT.add(t.id);
      let mesh = this.turretMeshes.get(t.id);
      if (!mesh) {
        mesh = buildTurretModel(this.mats);
        mesh.position.set(t.x, 0, t.z);
        this.scene.add(mesh);
        this.turretMeshes.set(t.id, mesh);
      }
      const head = mesh.getObjectByName('turretHead');
      if (head) head.rotation.y = t.yaw + Math.PI;
    }
    for (const [id, mesh] of this.turretMeshes) {
      if (!seenT.has(id)) {
        this.scene.remove(mesh);
        this.turretMeshes.delete(id);
      }
    }

    // Sync companion robots
    const seenR = new Set<string>();
    for (const r of state.robots) {
      seenR.add(r.id);
      let entry = this.robotMeshes.get(r.id);
      if (!entry) {
        const model = buildRobotModel(r.kind, this.mats);
        model.group.position.set(r.x, r.y, r.z);
        this.scene.add(model.group);
        entry = { model, targetX: r.x, targetY: r.y, targetZ: r.z, targetYaw: r.yaw, snap: r, phase: Math.random() * 6 };
        this.robotMeshes.set(r.id, entry);
      }
      entry.targetX = r.x;
      entry.targetY = r.y;
      entry.targetZ = r.z;
      entry.targetYaw = r.yaw;
      entry.snap = r;
    }
    for (const [id, entry] of this.robotMeshes) {
      if (!seenR.has(id)) {
        this.scene.remove(entry.model.group);
        this.robotMeshes.delete(id);
      }
    }

    // Sync ground pickups (ammo, cash, medkits)
    const seenPk = new Set<string>();
    for (const pk of state.pickups) {
      seenPk.add(pk.id);
      let m = this.pickupMeshes.get(pk.id);
      if (!m) {
        m = buildPickupModel(pk.kind, this.mats);
        m.position.set(pk.x, 0, pk.z);
        this.scene.add(m);
        this.pickupMeshes.set(pk.id, m);
      }
    }
    for (const [id, m] of this.pickupMeshes) {
      if (!seenPk.has(id)) {
        this.scene.remove(m);
        this.pickupMeshes.delete(id);
      }
    }

    // Sync proximity mines
    const seenMn = new Set<string>();
    for (const mn of state.mines) {
      seenMn.add(mn.id);
      let m = this.mineMeshes.get(mn.id);
      if (!m) {
        m = buildMineModel(this.mats);
        m.position.set(mn.x, 0, mn.z);
        this.scene.add(m);
        this.mineMeshes.set(mn.id, m);
      }
    }
    for (const [id, m] of this.mineMeshes) {
      if (!seenMn.has(id)) {
        this.scene.remove(m);
        this.mineMeshes.delete(id);
      }
    }

    // Sync airstrike targeting flares
    const seenAs = new Set<string>();
    for (const as of state.airstrikes) {
      seenAs.add(as.id);
      let ring = this.airstrikeMarkers.get(as.id);
      if (!ring) {
        ring = new THREE.Mesh(
          new THREE.RingGeometry(4.2, 5.0, 28),
          new THREE.MeshBasicMaterial({ color: 0xff2b1f, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(as.x, 0.08, as.z);
        this.scene.add(ring);
        this.airstrikeMarkers.set(as.id, ring);
      }
    }
    for (const [id, m] of this.airstrikeMarkers) {
      if (!seenAs.has(id)) {
        this.scene.remove(m);
        this.airstrikeMarkers.delete(id);
      }
    }

    // Sync projectiles (acid globs, grenades, launcher shells, plasma bolts)
    const seenPr = new Set<string>();
    for (const pr of state.projectiles) {
      seenPr.add(pr.id);
      let m = this.projectileMeshes.get(pr.id);
      if (!m) {
        const radius = pr.kind === 'acid' ? 0.16 : pr.kind === 'plasma' ? 0.18 : 0.13;
        const mat =
          pr.kind === 'acid'
            ? new THREE.MeshBasicMaterial({ color: 0xa6ff2b })
            : pr.kind === 'plasma'
              ? new THREE.MeshBasicMaterial({ color: 0x22d3ee })
              : pr.kind === 'launcher'
                ? new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.55, roughness: 0.35 })
                : new THREE.MeshStandardMaterial({ color: 0x3b4a36, metalness: 0.4, roughness: 0.5 });
        m = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 8), mat);
        this.scene.add(m);
        this.projectileMeshes.set(pr.id, m);
      }
      m.position.set(pr.x, pr.y, pr.z);
    }
    for (const [id, m] of this.projectileMeshes) {
      if (!seenPr.has(id)) {
        this.scene.remove(m);
        this.projectileMeshes.delete(id);
      }
    }
  }

  public startSolo(name: string): void {
    this.audio.unlock();
    this.net.createRoom(name, true);
    this.requestPointerLock();
  }

  public createLanRoom(name: string): void {
    this.audio.unlock();
    this.net.createRoom(name, false);
  }

  public joinLanRoom(code: string, name: string): void {
    this.audio.unlock();
    this.net.joinRoom(code, name);
  }

  public leaveToTitle(): void {
    this.net.leaveRoom();
    this.roomState = null;
    this.phase = 'title';
    this.paused = false;
    this.shopOpen = false;
    this.viewModelAnchor.visible = false;
    this.exitPointerLock();
    document.body.dataset.state = 'title';
    this.clearDynamicEntities();
    this.emitHud();
  }

  private clearDynamicEntities(): void {
    for (const e of this.zombieMeshes.values()) this.scene.remove(e.model.group);
    this.zombieMeshes.clear();
    for (const e of this.teammateMeshes.values()) this.scene.remove(e.model.group);
    this.teammateMeshes.clear();
    for (const m of this.turretMeshes.values()) this.scene.remove(m);
    this.turretMeshes.clear();
    for (const r of this.robotMeshes.values()) this.scene.remove(r.model.group);
    this.robotMeshes.clear();
    for (const m of this.pickupMeshes.values()) this.scene.remove(m);
    this.pickupMeshes.clear();
    for (const m of this.mineMeshes.values()) this.scene.remove(m);
    this.mineMeshes.clear();
    for (const m of this.airstrikeMarkers.values()) this.scene.remove(m);
    this.airstrikeMarkers.clear();
    for (const m of this.projectileMeshes.values()) this.scene.remove(m);
    this.projectileMeshes.clear();
  }

  public togglePause(): void {
    if (this.phase === 'title' || this.phase === 'gameover') return;
    if (this.shopOpen) {
      this.setShopOpen(false);
      return;
    }
    this.paused = !this.paused;
    if (this.paused) {
      this.exitPointerLock();
      this.keys.clear();
      this.mouseDown = false;
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
      this.requestPointerLock();
    }
    this.emitHud();
  }

  public setShopOpen(open: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'intermission') return;
    this.shopOpen = open;
    if (open) {
      this.exitPointerLock();
      this.keys.clear();
      this.mouseDown = false;
    } else if (!this.paused) {
      this.requestPointerLock();
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitHud();
  }

  public buyShopItem(itemId: string): void {
    this.audio.unlock();
    this.net.buyItem(itemId);
  }

  public restartGame(): void {
    this.audio.unlock();
    this.clearDynamicEntities();
    this.net.restartGame();
    this.paused = false;
    this.shopOpen = false;
    document.body.dataset.state = 'playing';
    this.requestPointerLock();
  }

  public skipIntermission(): void {
    this.net.skipIntermission();
  }

  public requestPointerLock(): void {
    if (this.isSoftwareGl) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // ignore sandbox refusal; drag look fallback works seamlessly
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {
      // noop
    }
  }

  private tryReload(): void {
    if (this.reloading) return;
    const w = WEAPONS[this.activeWeapon];
    if (this.magAmmo[this.activeWeapon] >= w.magSize) return;
    if (this.reserveAmmo[this.activeWeapon] <= 0) return;
    const reloadMult = Math.max(0.45, 1 - (this.roomState?.upgrades.reloadLevel ?? 0) * 0.12);
    this.reloadDuration = w.reloadTime * reloadMult;
    this.reloadTimer = this.reloadDuration;
    this.reloading = true;
    this.ads = false;
    this.audio.playReload();
  }

  private tryFire(): void {
    if (this.reloading || this.fireCooldown > 0) return;
    const w = WEAPONS[this.activeWeapon];
    const me = this.roomState?.players.find((p) => p.id === this.playerId);
    if (me?.downed) return;

    if (this.magAmmo[this.activeWeapon] <= 0) {
      this.tryReload();
      return;
    }

    this.magAmmo[this.activeWeapon]--;
    this.fireCooldown = 1 / w.fireRate;
    this.recoilKickZ = Math.min(0.11, this.recoilKickZ + 0.055);
    this.recoilKickPitch += w.recoilPitch;
    this.yaw += (Math.random() - 0.5) * w.recoilYaw;
    this.pitch = Math.min(1.42, this.pitch + w.recoilPitch * 0.72);
    this.trauma = Math.min(1, this.trauma + (w.id === 'awp' || w.id === 'benelli' ? 0.34 : 0.11));
    this.muzzleFlashTimer = 0.055;
    this.muzzleLight.intensity = w.id === 'awp' ? 14 : 9;

    this.audio.playShoot(w.id);

    const isMoving = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD');
    const spread = (this.ads ? w.adsSpread : w.spread) + (isMoving ? w.moveSpread : 0);

    // Fire ray(s) from eye camera position
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;

    for (let p = 0; p < w.pellets; p++) {
      _v1.set((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2, -1).normalize();
      _v1.applyQuaternion(this.camera.quaternion);
      this.net.sendShoot({
        ox, oy, oz,
        dx: _v1.x, dy: _v1.y, dz: _v1.z,
        weaponId: w.id,
      });

      if (p === 0 || p === 3) {
        // Crisp muzzle tracer beam
        const start = this.currentViewModel
          ? this.currentViewModel.flashMesh.getWorldPosition(_v2)
          : this.camera.position.clone();
        const end = new THREE.Vector3(ox + _v1.x * 32, oy + _v1.y * 32, oz + _v1.z * 32);
        this.addTracer(start, end, 0xffd78c);
      }
    }

    if (this.magAmmo[this.activeWeapon] === 0 && this.reserveAmmo[this.activeWeapon] > 0) {
      this.tryReload();
    }
  }

  private tryThrowGrenade(): void {
    const me = this.roomState?.players.find((p) => p.id === this.playerId);
    if (!me || me.downed || me.grenades <= 0) return;
    _v1.set(0, 0.18, -1).normalize().applyQuaternion(this.camera.quaternion);
    this.net.sendGrenade(_v1.x, _v1.y, _v1.z);
    this.audio.playReload();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.audio.unlock();

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'intermission') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (e.code === 'KeyB') {
      if (this.phase === 'playing' || this.phase === 'intermission') {
        e.preventDefault();
        this.setShopOpen(!this.shopOpen);
      }
      return;
    }

    if (e.code === 'KeyE' && (this.phase === 'playing' || this.phase === 'intermission')) {
      for (const st of AMMO_STATIONS) {
        if (Math.hypot(this.px - st.x, this.pz - st.z) <= AMMO_STATION_INTERACT_RADIUS) {
          this.net.useAmmoStation(st.id);
          return;
        }
      }
      const distCrate = Math.hypot(this.px - SHOP_CRATE_POS.x, this.pz - SHOP_CRATE_POS.z);
      if (distCrate <= SHOP_INTERACT_RADIUS) {
        this.setShopOpen(!this.shopOpen);
      }
      return;
    }

    if (this.shopOpen || this.paused) return;

    this.keys.add(e.code);

    if (e.code === 'KeyR' && (this.phase === 'playing' || this.phase === 'intermission')) {
      this.tryReload();
    } else if (e.code === 'KeyF' && (this.phase === 'playing' || this.phase === 'intermission')) {
      this.tryThrowGrenade();
    } else if (e.code === 'KeyG' && (this.phase === 'playing' || this.phase === 'intermission')) {
      const me = this.roomState?.players.find((p) => p.id === this.playerId);
      if (me && !me.downed && me.mines > 0) {
        this.net.sendMine();
        this.audio.playMinePlace();
      }
    } else if (e.code === 'KeyH' && (this.phase === 'playing' || this.phase === 'intermission')) {
      const me = this.roomState?.players.find((p) => p.id === this.playerId);
      if (me && !me.downed && me.airstrikes > 0) {
        this.net.sendAirstrike();
      }
    } else if (e.code === 'Space' && this.onGround && (this.phase === 'playing' || this.phase === 'intermission')) {
      e.preventDefault();
      this.vy = JUMP_VELOCITY;
      this.onGround = false;
    } else if (e.code.startsWith('Digit')) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (idx >= 0 && idx < this.ownedWeapons.length) {
        this.equipViewModel(this.ownedWeapons[idx]);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.shopOpen || this.paused || (this.phase !== 'playing' && this.phase !== 'intermission')) return;
    const sens = this.ads ? 0.00145 : 0.0024;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - e.movementY * sens));
      this.swayX = THREE.MathUtils.clamp(this.swayX - e.movementX * 0.0005, -0.04, 0.04);
      this.swayY = THREE.MathUtils.clamp(this.swayY + e.movementY * 0.0005, -0.03, 0.03);
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - dy * sens * 1.4));
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.shopOpen || this.paused || (this.phase !== 'playing' && this.phase !== 'intermission')) return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (e.button === 2) {
      this.ads = true;
      return;
    }
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLock();
        this.isDraggingLook = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
      this.mouseDown = true;
      this.justPressedFire = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) {
      this.ads = false;
    } else if (e.button === 0) {
      this.mouseDown = false;
      this.isDraggingLook = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.shopOpen || this.paused || this.ownedWeapons.length <= 1) return;
    if (this.phase !== 'playing' && this.phase !== 'intermission') return;
    const cur = this.ownedWeapons.indexOf(this.activeWeapon);
    const next = (cur + (e.deltaY > 0 ? 1 : -1) + this.ownedWeapons.length) % this.ownedWeapons.length;
    this.equipViewModel(this.ownedWeapons[next]);
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private onBlur = () => {
    this.keys.clear();
    this.mouseDown = false;
    this.isDraggingLook = false;
    this.ads = false;
  };

  private onResize = () => {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.container);
  }

  private updateWorldAmbience(dt: number): void {
    this.titleTime += dt;
    this.world.searchlightGroup.rotation.y += dt * 0.42;
    this.world.radarDish.rotation.y += dt * 0.65;
    this.world.shopHolo.rotation.y += dt * 1.4;
    this.world.shopHolo.position.y = 1.92 + Math.sin(this.titleTime * 2.4) * 0.14;

    // Spin floating pickups & pulse mine/airstrike indicators
    for (const pm of this.pickupMeshes.values()) {
      const spin = pm.getObjectByName('pickupSpin');
      if (spin) {
        spin.rotation.y += dt * 2.4;
        spin.position.y = 0.42 + Math.sin(this.titleTime * 3.5) * 0.08;
      }
    }
    for (const mm of this.mineMeshes.values()) {
      const led = mm.getObjectByName('mineLed');
      if (led) led.visible = Math.sin(this.titleTime * 9) > -0.2;
    }
    for (const am of this.airstrikeMarkers.values()) {
      const s = 0.88 + Math.sin(this.titleTime * 10) * 0.12;
      am.scale.set(s, s, 1);
    }

    // Periodic eerie zombie groan audio from closest living zombie
    if (this.phase === 'playing' && this.zombieMeshes.size > 0) {
      this.groanCooldown -= dt;
      if (this.groanCooldown <= 0) {
        let minD = 999;
        for (const e of this.zombieMeshes.values()) {
          if (e.snap.state === 'dead') continue;
          const d = Math.hypot(e.model.group.position.x - this.px, e.model.group.position.z - this.pz);
          if (d < minD) minD = d;
        }
        if (minD < 26) {
          this.audio.playZombieGroan(minD);
        }
        this.groanCooldown = 3.2 + Math.random() * 4.5;
      }
    }

    // Gentle drift of ash/embers
    const attr = this.ashPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) - dt * 0.45;
      let x = attr.getX(i) + Math.sin(this.titleTime * 0.5 + i) * dt * 0.25;
      if (y < 0.2) y = 13.5;
      if (x > 30) x = -30;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;

    // Gentle sway of forest fireflies
    this.mistPoints.rotation.y += dt * 0.015;
    (this.mistPoints.material as THREE.PointsMaterial).opacity = 0.25 + Math.sin(this.titleTime * 1.4) * 0.09;
  }

  private updateParticlesAndTracers(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleInst.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.25;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const s = p.scale * (p.life / p.maxLife);
      _quat.identity();
      _v1.set(p.x, p.y, p.z);
      _v2.set(s, s, s);
      _mat4.compose(_v1, _quat, _v2);
      this.particleInst.setMatrixAt(i, _mat4);
      this.particleInst.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particleInst.instanceMatrix.needsUpdate = true;
      if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.LineBasicMaterial).opacity = t.life / 0.065;
      }
    }
  }

  private updateActors(dt: number): void {
    const smooth = 1 - Math.exp(-12 * dt);
    for (const entry of this.zombieMeshes.values()) {
      const z = entry.snap;
      entry.model.group.position.x = THREE.MathUtils.lerp(entry.model.group.position.x, entry.targetX, smooth);
      entry.model.group.position.z = THREE.MathUtils.lerp(entry.model.group.position.z, entry.targetZ, smooth);

      // Shortest-angle yaw lerp
      let dyaw = entry.targetYaw - entry.model.group.rotation.y;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      entry.model.group.rotation.y += dyaw * smooth;

      // Overhead HP bar billboards toward camera when damaged
      if (z.hp < z.maxHp && z.state !== 'dead') {
        entry.model.hpBarGroup.visible = true;
        entry.model.hpBarGroup.lookAt(this.camera.position);
        entry.model.hpBarFill.scale.x = Math.max(0.01, z.hp / z.maxHp);
      } else {
        entry.model.hpBarGroup.visible = false;
      }

      // Hit flash feedback
      if (z.hitFlash > 0) {
        entry.model.skinMat.emissive.setHex(0xffffff);
        entry.model.skinMat.emissiveIntensity = 0.85;
      } else if (z.state === 'windup') {
        entry.model.skinMat.emissive.setHex(0xff5500);
        entry.model.skinMat.emissiveIntensity = 0.45;
      } else {
        entry.model.skinMat.emissive.setHex(0x000000);
        entry.model.skinMat.emissiveIntensity = 0;
      }

      // Articulated animations
      if (z.state === 'dead') {
        entry.model.bodyGroup.rotation.x = THREE.MathUtils.lerp(entry.model.bodyGroup.rotation.x, -Math.PI * 0.48, 1 - Math.exp(-10 * dt));
        entry.model.bodyGroup.position.y = THREE.MathUtils.lerp(entry.model.bodyGroup.position.y, -0.35, 1 - Math.exp(-8 * dt));
      } else {
        entry.animPhase += dt * z.speed * 3.1;
        const swing = Math.sin(entry.animPhase) * (z.kind === 'runner' ? 0.88 : 0.52);
        entry.model.leftLeg.rotation.x = swing;
        entry.model.rightLeg.rotation.x = -swing;
        // Organic hunched bob, counter-rotating torso twist & erratic head tilt
        entry.model.bodyGroup.position.y = Math.abs(Math.sin(entry.animPhase)) * (z.kind === 'runner' ? 0.08 : 0.045);
        entry.model.bodyGroup.rotation.z = Math.sin(entry.animPhase) * (z.kind === 'brute' ? 0.07 : 0.05);
        entry.model.head.rotation.z = Math.sin(entry.animPhase * 0.7) * 0.12;
        entry.model.head.rotation.x = z.kind === 'runner' ? -0.18 : 0.06;
        if (z.state === 'windup') {
          entry.model.leftArm.rotation.x = -2.1;
          entry.model.rightArm.rotation.x = -2.1;
          entry.model.bodyGroup.rotation.x = -0.18;
        } else if (z.state === 'attack') {
          entry.model.leftArm.rotation.x = -0.72;
          entry.model.rightArm.rotation.x = -0.72;
          entry.model.bodyGroup.rotation.x = 0.28;
        } else {
          // Arms reach horizontally forward toward the player with natural stalking sway
          entry.model.leftArm.rotation.x = -1.06 + Math.sin(entry.animPhase * 0.5) * 0.22;
          entry.model.rightArm.rotation.x = -0.96 - Math.sin(entry.animPhase * 0.5) * 0.22;
          entry.model.bodyGroup.rotation.x = z.kind === 'runner' ? 0.34 : 0.14;
        }
      }
    }

    for (const entry of this.teammateMeshes.values()) {
      const prevX = entry.model.group.position.x;
      const prevZ = entry.model.group.position.z;
      entry.model.group.position.x = THREE.MathUtils.lerp(prevX, entry.targetX, smooth);
      entry.model.group.position.y = THREE.MathUtils.lerp(entry.model.group.position.y, entry.targetY, smooth);
      entry.model.group.position.z = THREE.MathUtils.lerp(prevZ, entry.targetZ, smooth);
      entry.model.group.rotation.y = entry.targetYaw;

      const moved = Math.hypot(entry.model.group.position.x - prevX, entry.model.group.position.z - prevZ);
      if (moved > 0.005) {
        entry.animPhase += moved * 5.5;
        entry.model.leftLeg.rotation.x = Math.sin(entry.animPhase) * 0.55;
        entry.model.rightLeg.rotation.x = -Math.sin(entry.animPhase) * 0.55;
      } else {
        entry.model.leftLeg.rotation.x *= 0.85;
        entry.model.rightLeg.rotation.x *= 0.85;
      }
      entry.model.bodyGroup.rotation.x = entry.snap.downed ? -1.35 : 0;
    }

    // Animate autonomous helper robots (hover bob, rotor spin, mech stride)
    for (const entry of this.robotMeshes.values()) {
      entry.phase += dt * 4.5;
      const r = entry.snap;
      const px = entry.model.group.position.x;
      const pz = entry.model.group.position.z;
      entry.model.group.position.x = THREE.MathUtils.lerp(px, entry.targetX, smooth);
      entry.model.group.position.z = THREE.MathUtils.lerp(pz, entry.targetZ, smooth);
      const bob = r.kind === 'drone' || r.kind === 'medic' ? Math.sin(entry.phase) * 0.1 : 0;
      entry.model.group.position.y = THREE.MathUtils.lerp(entry.model.group.position.y, entry.targetY + bob, smooth);
      let dyaw = entry.targetYaw - entry.model.group.rotation.y;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      entry.model.group.rotation.y += dyaw * smooth;
      for (const blade of entry.model.rotors) {
        blade.rotation.y += dt * 28;
      }
      if (r.kind === 'mech' && entry.model.leftLeg && entry.model.rightLeg) {
        const moved = Math.hypot(entry.model.group.position.x - px, entry.model.group.position.z - pz);
        if (moved > 0.005) {
          entry.model.leftLeg.rotation.x = Math.sin(entry.phase * 1.4) * 0.45;
          entry.model.rightLeg.rotation.x = -Math.sin(entry.phase * 1.4) * 0.45;
        } else {
          entry.model.leftLeg.rotation.x *= 0.85;
          entry.model.rightLeg.rotation.x *= 0.85;
        }
      }
    }
  }

  private updateFirstPerson(dt: number): void {
    const me = this.roomState?.players.find((p) => p.id === this.playerId);
    const crouching = !this.shopOpen && !this.paused && (this.keys.has('ControlLeft') || this.keys.has('KeyC'));
    const wantSprint = !this.shopOpen && !this.paused && this.keys.has('ShiftLeft') && !this.ads && !crouching;

    // Movement vector
    let mx = 0;
    let mz = 0;
    if (!this.shopOpen && !this.paused && !me?.downed) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    }

    const moving = mx !== 0 || mz !== 0;
    const sprinting = moving && wantSprint && this.stamina > 8;
    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 24);
    else this.stamina = Math.min(100, this.stamina + dt * 18);

    const speed = PLAYER_BASE_SPEED * (sprinting ? PLAYER_SPRINT_MULT : crouching ? PLAYER_CROUCH_MULT : this.ads ? 0.68 : 1);
    let targetVx = 0;
    let targetVz = 0;
    if (moving) {
      const len = Math.hypot(mx, mz);
      const nmx = mx / len;
      const nmz = mz / len;
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      targetVx = (nmx * cos + nmz * sin) * speed;
      targetVz = (-nmx * sin + nmz * cos) * speed;
    }

    // Silky-smooth velocity acceleration/deceleration for responsive FPS feel
    const accel = moving ? 16 : 14;
    this.vx = THREE.MathUtils.damp(this.vx, targetVx, accel, dt);
    this.vz = THREE.MathUtils.damp(this.vz, targetVz, accel, dt);
    const curSpd = Math.hypot(this.vx, this.vz);

    if (curSpd > 0.05) {
      const resolved = resolveCircleObstacles(this.px + this.vx * dt, this.pz + this.vz * dt, PLAYER_RADIUS, ARENA_OBSTACLES);
      const stepDist = Math.hypot(resolved.x - this.px, resolved.z - this.pz);
      this.px = resolved.x;
      this.pz = resolved.z;

      this.bobPhase += stepDist * (sprinting ? 1.85 : 1.55);
      this.distSinceStep += stepDist;
      if (this.distSinceStep >= (sprinting ? 1.9 : 2.35) && this.onGround) {
        this.distSinceStep = 0;
        this.audio.playFootstep(sprinting);
      }
    }

    // Subtle tactical strafe tilt
    const targetTilt = this.ads ? 0 : -mx * 0.022;
    this.strafeTilt = THREE.MathUtils.damp(this.strafeTilt, targetTilt, 10, dt);

    // Jump & gravity
    if (!this.onGround || this.vy > 0) {
      this.vy -= GRAVITY * dt;
      this.py += this.vy * dt;
      if (this.py <= 0) {
        this.py = 0;
        this.vy = 0;
        this.onGround = true;
      }
    }

    // Weapon cooldown & reload
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const w = WEAPONS[this.activeWeapon];
        const needed = w.magSize - this.magAmmo[this.activeWeapon];
        const take = Math.min(needed, this.reserveAmmo[this.activeWeapon]);
        this.magAmmo[this.activeWeapon] += take;
        this.reserveAmmo[this.activeWeapon] -= take;
        this.reloading = false;
      }
    }

    // Shooting
    const wSpec = WEAPONS[this.activeWeapon];
    if (!this.shopOpen && !this.paused && (this.justPressedFire || (this.mouseDown && wSpec.automatic))) {
      this.tryFire();
    }
    this.justPressedFire = false;

    // ADS FOV smooth damping
    this.adsLerp = THREE.MathUtils.damp(this.adsLerp, this.ads && !this.reloading ? 1 : 0, 14, dt);
    const targetFov = THREE.MathUtils.lerp(sprinting ? 78 : 72, wSpec.adsFov, this.adsLerp);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    // Camera placement + trauma shake
    const eyeH = me?.downed ? 0.65 : crouching ? 1.05 : PLAYER_EYE_HEIGHT;
    const bobY = moving && this.onGround ? Math.sin(this.bobPhase * 2) * (sprinting ? 0.055 : 0.028) : 0;
    const shake = this.trauma * this.trauma;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    this.camera.position.set(this.px, this.py + eyeH + bobY, this.pz);
    _euler.set(
      this.pitch + (Math.random() - 0.5) * shake * 0.055,
      this.yaw + (Math.random() - 0.5) * shake * 0.055,
      this.strafeTilt + (Math.random() - 0.5) * shake * 0.032,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);

    // Weapon viewmodel springs, sway, bob, reload tilt
    this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 16, dt);
    this.recoilKickPitch = THREE.MathUtils.damp(this.recoilKickPitch, 0, 14, dt);
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 10, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 10, dt);
    this.weaponSwitchDrop = THREE.MathUtils.damp(this.weaponSwitchDrop, 0, 11, dt);

    if (this.currentViewModel) {
      const vm = this.currentViewModel;
      const reloadProgress = this.reloading ? 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration) : 0;
      const reloadDip = this.reloading ? Math.sin(reloadProgress * Math.PI) * 0.19 : 0;
      const bobX = moving && this.onGround ? Math.cos(this.bobPhase) * 0.012 * (1 - this.adsLerp * 0.7) : 0;
      const bobWY = moving && this.onGround ? Math.abs(Math.sin(this.bobPhase)) * 0.016 * (1 - this.adsLerp * 0.7) : 0;

      const x = THREE.MathUtils.lerp(vm.hipOffset.x, vm.adsOffset.x, this.adsLerp) + this.swayX + bobX;
      const y = THREE.MathUtils.lerp(vm.hipOffset.y, vm.adsOffset.y, this.adsLerp) + this.swayY - bobWY - reloadDip - this.weaponSwitchDrop;
      const z = THREE.MathUtils.lerp(vm.hipOffset.z, vm.adsOffset.z, this.adsLerp) + this.recoilKickZ;
      vm.group.position.set(x, y, z);
      vm.group.rotation.set(
        this.recoilKickPitch * 1.4 - (this.reloading ? Math.sin(reloadProgress * Math.PI) * 0.48 : 0),
        0,
        this.reloading ? -Math.sin(reloadProgress * Math.PI) * 0.36 : sprinting ? -0.14 : 0
      );

      if (vm.slideOrBolt) {
        vm.slideOrBolt.position.z = this.recoilKickZ * 0.65;
      }

      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        vm.flashMesh.visible = true;
        vm.flashMesh.rotation.z = Math.random() * Math.PI * 2;
        (vm.flashMesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, this.muzzleFlashTimer / 0.04);
      } else {
        vm.flashMesh.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Send local position to LAN server at 20Hz
    this.netMoveAccum += dt;
    if (this.netMoveAccum >= 0.05) {
      this.netMoveAccum = 0;
      this.net.sendMove({
        x: this.px,
        y: this.py,
        z: this.pz,
        yaw: this.yaw,
        pitch: this.pitch,
        crouching,
        sprinting,
        weaponId: this.activeWeapon,
      });
    }
  }

  private emitHud(): void {
    const rs = this.roomState;
    const me = rs?.players.find((p) => p.id === this.playerId);
    const w = WEAPONS[this.activeWeapon];
    const distCrate = Math.hypot(this.px - SHOP_CRATE_POS.x, this.pz - SHOP_CRATE_POS.z);

    let nearDownedMate: string | null = null;
    if (rs) {
      for (const p of rs.players) {
        if (p.id === this.playerId || !p.downed) continue;
        if (Math.hypot(p.x - this.px, p.z - this.pz) <= 2.6) {
          nearDownedMate = p.name;
          break;
        }
      }
    }

    const moving = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD');
    const spreadPx = Math.round(((this.ads ? w.adsSpread : w.spread) + (moving ? w.moveSpread : 0)) * 420 + this.recoilKickPitch * 120);

    let nearAmmoStation = null;
    for (const st of AMMO_STATIONS) {
      if (Math.hypot(this.px - st.x, this.pz - st.z) <= AMMO_STATION_INTERACT_RADIUS) {
        nearAmmoStation = st;
        break;
      }
    }

    const snap: HudSnapshot = {
      phase: this.paused ? 'paused' : this.phase,
      roomCode: rs?.code ?? '',
      connected: this.net.connected,
      solo: this.solo,
      pingMs: this.pingMs,
      playerId: this.playerId,
      wave: rs?.wave ?? 1,
      eraLevel: rs?.eraLevel ?? 1,
      bossActive: Boolean(rs?.bossActive),
      zombiesLeft: (rs?.zombiesRemainingToSpawn ?? 0) + (rs?.zombiesAlive ?? 0),
      intermissionTimer: rs?.intermissionTimer ?? 0,
      teamCash: rs?.teamCash ?? 0,
      hp: Math.round(me?.hp ?? 100),
      maxHp: Math.round(me?.maxHp ?? 100),
      armor: Math.round(me?.armor ?? 0),
      maxArmor: Math.round(me?.maxArmor ?? 100),
      stamina: Math.round(this.stamina),
      weaponId: this.activeWeapon,
      ownedWeapons: this.ownedWeapons,
      magAmmo: this.magAmmo[this.activeWeapon],
      magSize: w.magSize,
      reserveAmmo: this.reserveAmmo[this.activeWeapon],
      reloading: this.reloading,
      reloadProgress: this.reloading ? Math.min(1, 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration)) : 0,
      ads: this.ads,
      spreadPx: Math.max(4, Math.min(48, spreadPx)),
      grenades: me?.grenades ?? 0,
      mines: me?.mines ?? 0,
      airstrikes: me?.airstrikes ?? 0,
      upgrades: rs?.upgrades ?? {
        damageLevel: 0,
        reloadLevel: 0,
        maxHpLevel: 0,
        regenLevel: 0,
        shockBarrierLevel: 0,
        robotPowerLevel: 0,
      },
      turretCount: rs?.turrets.length ?? 0,
      maxTurrets: MAX_TURRETS,
      robots: rs?.robots ?? [],
      pickups: rs?.pickups ?? [],
      players: rs?.players ?? [],
      purchaseLog: rs?.purchaseLog ?? [],
      killFeed: rs?.killFeed ?? [],
      kills: me?.kills ?? 0,
      headshots: me?.headshots ?? 0,
      accuracy: me && me.shotsFired > 0 ? Math.round((me.shotsHit / me.shotsFired) * 100) : 100,
      bestWave: Math.max(this.bestWaveLocal, rs?.bestWave ?? 1),
      elapsedSeconds: rs?.elapsedSeconds ?? 0,
      nearShopCrate: distCrate <= SHOP_INTERACT_RADIUS,
      nearAmmoStation,
      nearDownedMate,
      reviveProgress: me?.reviveProgress ?? 0,
      downed: Boolean(me?.downed),
      pointerLocked: this.pointerLocked,
      muted: this.audio.muted,
      damageFlash: this.damageFlash,
      damageAngle: this.damageAngle,
      hitmarkerKind: this.hitmarkerTimer > 0 ? this.hitmarkerKind : 'none',
      lastBanner: this.bannerTimer > 0 ? this.lastBanner : null,
      shopOpen: this.shopOpen,
    };

    this.cb.onHudUpdate(snap);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 85);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
    } else {
      this.updateWorldAmbience(dt);
      this.updateParticlesAndTracers(dt);

      if (this.phase === 'title' || this.phase === 'lobby') {
        // Dramatic live twilight flyover orbiting the quarantine courtyard
        const a = this.titleTime * 0.14;
        const r = 24;
        this.camera.position.set(Math.cos(a) * r, 8.8 + Math.sin(a * 0.7) * 1.8, Math.sin(a) * r);
        this.camera.lookAt(-2, 2.2, -4);
      } else if (!this.paused) {
        this.updateFirstPerson(dt);
        this.updateActors(dt);
      }
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.resizeObserver?.disconnect();
    this.net.dispose();
    this.audio.dispose();
    this.tex.dispose();
    this.mats.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
