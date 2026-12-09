import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/soundEngine';
import {
  AVATAR_THEMES,
  type AvatarThemeId,
  type BaseplateStyle,
  type CameraPreset,
  type GamePhase,
  type WorldTelemetry,
} from '../types/game';
import {
  SPAWN_TOP_Y,
  STUD_SIZE,
  createAvatarModel,
  createBaseplateGroup,
  createSkyEnvironment,
  createSpawnLocationGroup,
} from './models';
import { RagdollRig } from './RagdollRig';

// Module-scope scratch math helpers (zero GC inside animation loop)
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

const FIXED_DT = 1 / 60;
const FALL_DESTROY_Y = -28;

export interface EngineCallbacks {
  onTelemetry?: (t: WorldTelemetry) => void;
  onContextLost?: (lost: boolean) => void;
}

export class BaseplateEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private baseplate: ReturnType<typeof createBaseplateGroup>;
  private spawnPad: ReturnType<typeof createSpawnLocationGroup>;
  private avatar: ReturnType<typeof createAvatarModel>;
  private sky: ReturnType<typeof createSkyEnvironment>;
  private sunLight: THREE.DirectionalLight;

  private ragdoll: RagdollRig | null = null;
  private physicsAccum = 0;

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;

  // Game & customization state
  private phase: GamePhase = 'title';
  private callbacks: EngineCallbacks;

  // Input state
  private stickX = 0;
  private stickY = 0;
  private heldKeys = new Set<string>();
  private jumpHeld = false;

  // Tracked torso position for camera & shadow
  private pos = new THREE.Vector3(0, SPAWN_TOP_Y + 0.26, 0);
  private lastHorizSpeed = 0;
  private lastArmGrounded = true;
  private lastClimbing = false;

  // Camera state
  private camYaw = 0.45;
  private camPitch = 0.34;
  private camDist = 9.5;
  private targetYaw = 0.45;
  private targetPitch = 0.34;
  private targetDist = 9.5;
  private titleOrbitAngle = 0.65;
  private lastTelemetryTime = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd5ebff);
    this.scene.fog = new THREE.FogExp2(0xd5ebff, 0.0036);

    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.15, 620);

    // Procedural Studio IBL Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 3-Point Outdoor Daylight Rig
    const hemi = new THREE.HemisphereLight(0x8ecaff, 0x4e5866, 0.85);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
    this.sunLight.position.set(22, 38, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0xbfdfff, 0.45);
    rimLight.position.set(-24, 18, -22);
    this.scene.add(rimLight);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);

    this.sky = createSkyEnvironment();
    this.scene.add(this.sky.group);

    this.baseplate = createBaseplateGroup('modern', maxAniso);
    this.scene.add(this.baseplate.group);

    this.spawnPad = createSpawnLocationGroup(maxAniso);
    this.scene.add(this.spawnPad.group);

    this.avatar = createAvatarModel(AVATAR_THEMES.noob, maxAniso);
    this.setInitialVisualPose();
    this.scene.add(this.avatar.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Initialize Rapier WASM physics engine cleanly without bundler plugin issues
    void RAPIER.init()
      .then(() => {
        if (this.disposed) return;
        this.ragdoll = new RagdollRig();
        this.ragdoll.syncAvatarMeshes(this.avatar);
      })
      .catch((err) => {
        console.error('Rapier initialization failed:', err);
      });

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  private setInitialVisualPose(): void {
    const g = SPAWN_TOP_Y;
    this.avatar.lowerTorso.position.set(0, g + 0.26, 0);
    this.avatar.upperTorso.position.set(0, g + 0.66, 0);
    this.avatar.head.position.set(0, g + 1.17, 0);
    this.avatar.leftUpperArm.position.set(-0.56, g + 0.67, 0);
    this.avatar.leftLowerArm.position.set(-0.56, g + 0.325, 0);
    this.avatar.leftHand.position.set(-0.56, g + 0.08, 0);
    this.avatar.rightUpperArm.position.set(0.56, g + 0.67, 0);
    this.avatar.rightLowerArm.position.set(0.56, g + 0.325, 0);
    this.avatar.rightHand.position.set(0.56, g + 0.08, 0);
    this.avatar.shadowMesh.position.set(0, g + 0.015, 0);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextLost?.(false);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase !== 'playing') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (!this.heldKeys.has(e.code)) {
      this.heldKeys.add(e.code);
      if (e.code === 'Space') {
        soundEngine.unlock();
        this.ragdoll?.requestJump();
        this.jumpHeld = true;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
    if (e.code === 'Space') {
      this.jumpHeld = false;
    }
  };

  private handleWindowBlur = (): void => {
    this.heldKeys.clear();
    this.stickX = 0;
    this.stickY = 0;
    this.jumpHeld = false;
  };

  public setPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    if (phase === 'playing' && prev === 'title') {
      this.targetYaw = 0.0;
      this.targetPitch = 0.32;
      soundEngine.playSpawn();
    }
    if (phase !== 'playing') {
      this.heldKeys.clear();
      this.stickX = 0;
      this.stickY = 0;
      this.jumpHeld = false;
    }
  }

  public setStickInput(x: number, y: number): void {
    this.stickX = x;
    this.stickY = y;
  }

  public setJumpInput(pressed: boolean): void {
    if (pressed && !this.jumpHeld) {
      soundEngine.unlock();
      this.ragdoll?.requestJump();
    }
    this.jumpHeld = pressed;
  }

  public orbitCamera(deltaX: number, deltaY: number): void {
    this.targetYaw -= deltaX * 0.0062;
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch + deltaY * 0.0052,
      -0.25,
      1.32,
    );
  }

  public zoomCamera(delta: number): void {
    this.targetDist = THREE.MathUtils.clamp(this.targetDist + delta, 0.4, 24);
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'close') this.targetDist = 5.5;
    else if (preset === 'standard') this.targetDist = 9.5;
    else this.targetDist = 15.5;
  }

  public setBaseplateStyle(style: BaseplateStyle): void {
    this.baseplate.setStyle(style);
  }

  public setAvatarTheme(themeId: AvatarThemeId): void {
    this.avatar.setTheme(AVATAR_THEMES[themeId]);
  }

  public respawn(): void {
    this.ragdoll?.respawn();
    if (this.ragdoll) {
      this.ragdoll.syncAvatarMeshes(this.avatar);
    }
  }

  private stepSimulation(dt: number): void {
    this.sky.update(dt * 0.8);

    // Combine touch thumbstick + keyboard input
    let inputX = this.stickX;
    let inputY = this.stickY;

    if (this.phase === 'playing') {
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inputY -= 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inputY += 1;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inputX -= 1;
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inputX += 1;
    } else {
      inputX = 0;
      inputY = 0;
    }

    const inputLen = Math.hypot(inputX, inputY);
    if (inputLen > 1) {
      inputX /= inputLen;
      inputY /= inputLen;
    }

    // Camera-relative movement direction
    _camForward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    _camRight.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();
    _moveDir
      .set(0, 0, 0)
      .addScaledVector(_camForward, -inputY)
      .addScaledVector(_camRight, inputX);

    const moveMag = Math.min(1, _moveDir.length());
    if (moveMag > 0.01) {
      _moveDir.normalize();
    }

    const isFirstPerson = this.phase !== 'title' && this.camDist < 1.1;
    const fpYaw = isFirstPerson ? this.camYaw + Math.PI : null;

    // Step Rapier physics at fixed 60Hz substeps
    if (this.ragdoll) {
      this.physicsAccum = Math.min(this.physicsAccum + dt, FIXED_DT * 4);
      while (this.physicsAccum >= FIXED_DT) {
        this.physicsAccum -= FIXED_DT;
        const snap = this.ragdoll.step(
          FIXED_DT,
          _moveDir.x,
          _moveDir.z,
          moveMag,
          this.phase === 'playing' && this.jumpHeld,
          fpYaw,
        );
        this.pos.set(snap.posX, snap.posY, snap.posZ);
        this.lastHorizSpeed = snap.horizSpeed;
        this.lastArmGrounded = snap.armGrounded;
        this.lastClimbing = snap.climbing;

        if (this.pos.y < FALL_DESTROY_Y) {
          soundEngine.playFallRespawn();
          this.ragdoll.respawn();
        }
      }
      this.ragdoll.syncAvatarMeshes(this.avatar);
    }

    // Contact shadow raycast onto any Lab floor, platform, tower roof, or arch beam below
    const groundBelow = this.ragdoll
      ? this.ragdoll.getGroundHeightBelow(this.pos.x, this.pos.y, this.pos.z)
      : SPAWN_TOP_Y;

    if (Number.isFinite(groundBelow) && !isFirstPerson) {
      const alt = Math.max(0, this.pos.y - groundBelow);
      this.avatar.shadowMesh.visible = true;
      this.avatar.shadowMesh.position.set(this.pos.x, groundBelow + 0.015, this.pos.z);
      const scale = Math.max(0.42, 1.0 - alt * 0.075);
      this.avatar.shadowMesh.scale.set(scale, scale, 1);
      (this.avatar.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.1,
        0.52 - alt * 0.065,
      );
    } else {
      this.avatar.shadowMesh.visible = false;
    }

    // Quantized sun shadow tracking around player inside the Lab
    if (!this.isSoftwareGl) {
      const qx = Math.round(this.pos.x * 2) * 0.5;
      const qz = Math.round(this.pos.z * 2) * 0.5;
      this.sunLight.position.set(qx + 22, 38, qz + 18);
      this.sunLight.target.position.set(qx, 0, qz);
      this.sunLight.target.updateMatrixWorld();
    }

    // Camera choreography (with Rapier wall-occlusion ray clipping inside the Lab)
    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.18;
      const radius = 5.4;
      _lookTarget.set(this.pos.x, this.pos.y + 0.55, this.pos.z);
      _desiredCamPos.set(
        Math.sin(this.titleOrbitAngle) * radius,
        2.6,
        Math.cos(this.titleOrbitAngle) * radius,
      );
      if (this.ragdoll) {
        this.ragdoll.clipCameraRay(_lookTarget, _desiredCamPos, _desiredCamPos);
      }
      this.camera.position.lerp(_desiredCamPos, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(_lookTarget);
      this.avatar.setFirstPerson(false);
    } else {
      this.camYaw = THREE.MathUtils.damp(this.camYaw, this.targetYaw, 16, dt);
      this.camPitch = THREE.MathUtils.damp(this.camPitch, this.targetPitch, 16, dt);
      this.camDist = THREE.MathUtils.damp(this.camDist, this.targetDist, 14, dt);

      const fpNow = this.camDist < 1.1;
      this.avatar.setFirstPerson(fpNow);

      const headPos = this.avatar.head.position;
      if (fpNow) {
        _desiredCamPos.set(headPos.x, headPos.y + 0.06, headPos.z);
        _lookTarget.set(
          _desiredCamPos.x - Math.sin(this.camYaw) * Math.cos(this.camPitch),
          _desiredCamPos.y - Math.sin(this.camPitch),
          _desiredCamPos.z - Math.cos(this.camYaw) * Math.cos(this.camPitch),
        );
        this.camera.position.copy(_desiredCamPos);
        this.camera.lookAt(_lookTarget);
      } else {
        const horizDist = Math.cos(this.camPitch) * this.camDist;
        const vertOffset = Math.sin(this.camPitch) * this.camDist;
        _lookTarget.set(this.pos.x, this.pos.y + 0.55, this.pos.z);
        _desiredCamPos.set(
          _lookTarget.x + Math.sin(this.camYaw) * horizDist,
          Math.max(0.45, _lookTarget.y + vertOffset),
          _lookTarget.z + Math.cos(this.camYaw) * horizDist,
        );
        if (this.ragdoll) {
          this.ragdoll.clipCameraRay(_lookTarget, _desiredCamPos, _desiredCamPos);
        }
        this.camera.position.copy(_desiredCamPos);
        this.camera.lookAt(_lookTarget);
      }
    }

    // Throttled telemetry update (~10Hz)
    const now = performance.now();
    if (this.callbacks.onTelemetry && now - this.lastTelemetryTime > 100) {
      this.lastTelemetryTime = now;
      this.callbacks.onTelemetry({
        studsX: Math.round(this.pos.x / STUD_SIZE),
        studsY: Math.round(this.pos.y / STUD_SIZE),
        studsZ: Math.round(this.pos.z / STUD_SIZE),
        grounded: this.lastArmGrounded,
        climbing: this.lastClimbing,
        speed: Math.round(this.lastHorizSpeed / STUD_SIZE),
        falling: !Number.isFinite(groundBelow),
      });
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.ragdoll?.dispose();
    this.ragdoll = null;

    this.baseplate.dispose();
    this.spawnPad.dispose();
    this.avatar.dispose();
    this.sky.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
