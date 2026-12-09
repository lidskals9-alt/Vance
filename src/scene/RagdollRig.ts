import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import {
  BASEPLATE_HALF,
  LAB_BOXES,
  SPAWN_HALF,
  SPAWN_TOP_Y,
  type AvatarHandle,
} from './models';

// Collision groups: (membership << 16) | filter
// Group 1 (0x0001): Lab Floor, Spawn, Walls, Towers
// Group 2 (0x0002): Torso & Head (collides with Environment only)
// Group 3 (0x0004): Arms & Clawed Hands (collides with Environment only)
const ENV_GROUPS = (0x0001 << 16) | 0xffff;
const TORSO_GROUPS = (0x0002 << 16) | 0x0001;
const ARM_GROUPS = (0x0004 << 16) | 0x0001;
const ENV_FILTER_GROUPS = (0xffff << 16) | 0x0001;

// Scratch math objects (zero GC in step loop)
const _q = new THREE.Quaternion();
const _vForward = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vAng = new THREE.Vector3();
const _vInvQ = new THREE.Quaternion();

export interface RagdollStateSnapshot {
  posX: number;
  posY: number;
  posZ: number;
  horizSpeed: number;
  armGrounded: boolean;
  climbing: boolean;
  onFloor: boolean;
}

type JumpPhase = 'none' | 'coil' | 'push';

export class RagdollRig {
  public world: RAPIER.World;

  private envColliders = new Map<number, { climbable: boolean }>();

  // 9 unanchored dynamic R15 upper-body parts (legs destroyed)
  public lowerTorsoBody!: RAPIER.RigidBody;
  public upperTorsoBody!: RAPIER.RigidBody;
  public headBody!: RAPIER.RigidBody;
  public leftUpperArmBody!: RAPIER.RigidBody;
  public leftLowerArmBody!: RAPIER.RigidBody;
  public leftHandBody!: RAPIER.RigidBody;
  public rightUpperArmBody!: RAPIER.RigidBody;
  public rightLowerArmBody!: RAPIER.RigidBody;
  public rightHandBody!: RAPIER.RigidBody;

  private armContactColliders: {
    left: RAPIER.Collider[];
    right: RAPIER.Collider[];
  } = { left: [], right: [] };

  // Motorized Rapier RevoluteImpulseJoints across waist, neck, and all 6 arm joints
  private waistJoint!: RAPIER.RevoluteImpulseJoint;
  private neckJoint!: RAPIER.RevoluteImpulseJoint;
  private leftShoulderJoint!: RAPIER.RevoluteImpulseJoint;
  private leftElbowJoint!: RAPIER.RevoluteImpulseJoint;
  private leftWristJoint!: RAPIER.RevoluteImpulseJoint;
  private rightShoulderJoint!: RAPIER.RevoluteImpulseJoint;
  private rightElbowJoint!: RAPIER.RevoluteImpulseJoint;
  private rightWristJoint!: RAPIER.RevoluteImpulseJoint;

  private allBodies: RAPIER.RigidBody[] = [];

  // Locomotion, crouch-push jump, and claw climbing states
  private walkPhase = 0;
  private climbPhase = 0;
  private prevStepSide = 0;
  private prevClimbSide = 0;
  private idleTime = 0;

  private wasGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;

  private jumpPhase: JumpPhase = 'none';
  private jumpTimer = 0;
  private jumpFromWall = false;
  private jumpWallNormal = new THREE.Vector3(0, 0, 1);

  private isClimbing = false;
  private climbLatchTimer = 0;
  private wallJumpCooldown = 0;
  private climbWallNormal = new THREE.Vector3(0, 0, 1);
  private mantleCooldown = 0;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -22.0, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.numSolverIterations = 12;
    this.world.numInternalPgsIterations = 4;

    this.createEnvironmentColliders();
    this.createCharacterRig(0, SPAWN_TOP_Y, 0);
  }

  private createEnvironmentColliders(): void {
    for (const box of LAB_BOXES) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(box.x, box.y, box.z),
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(box.w * 0.5, box.h * 0.5, box.d * 0.5)
          .setFriction(box.climbable ? 1.5 : 1.35)
          .setRestitution(0.02)
          .setCollisionGroups(ENV_GROUPS),
        body,
      );
      this.envColliders.set(col.handle, { climbable: box.climbable });
    }

    // SpawnLocation pad (top surface at Y = SPAWN_TOP_Y = 0.24)
    const spBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, SPAWN_TOP_Y * 0.5, 0),
    );
    const spCol = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(SPAWN_HALF, SPAWN_TOP_Y * 0.5, SPAWN_HALF)
        .setFriction(1.35)
        .setRestitution(0.02)
        .setCollisionGroups(ENV_GROUPS),
      spBody,
    );
    this.envColliders.set(spCol.handle, { climbable: false });
  }

  private makeDynamicPart(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    mass: number,
    friction: number,
    groups: number,
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinearDamping(0.26)
        .setAngularDamping(0.65)
        .setCanSleep(false)
        .setAdditionalSolverIterations(4),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setMass(mass)
        .setFriction(friction)
        .setRestitution(0.02)
        .setCollisionGroups(groups),
      body,
    );
    this.allBodies.push(body);
    return { body, collider };
  }

  private makeMotorRevolute(
    body1: RAPIER.RigidBody,
    body2: RAPIER.RigidBody,
    anchor1: { x: number; y: number; z: number },
    anchor2: { x: number; y: number; z: number },
    minLim: number,
    maxLim: number,
  ): RAPIER.RevoluteImpulseJoint {
    const joint = this.world.createImpulseJoint(
      RAPIER.JointData.revolute(anchor1, anchor2, { x: 1, y: 0, z: 0 }),
      body1,
      body2,
      true,
    ) as RAPIER.RevoluteImpulseJoint;
    joint.setContactsEnabled(false);
    joint.setLimits(minLim, maxLim);
    joint.configureMotorModel(RAPIER.MotorModel.AccelerationBased);
    return joint;
  }

  private createCharacterRig(x: number, groundY: number, z: number): void {
    const ltY = groundY + 0.26;
    const utY = groundY + 0.66;
    const hdY = groundY + 1.17;

    const uaY = groundY + 0.67;
    const laY = groundY + 0.325;
    const hndY = groundY + 0.08;

    const lt = this.makeDynamicPart(x, ltY, z, 0.38, 0.12, 0.21, 0.85, 0.05, TORSO_GROUPS);
    const ut = this.makeDynamicPart(x, utY, z, 0.4, 0.27, 0.225, 1.2, 0.05, TORSO_GROUPS);
    const hd = this.makeDynamicPart(x, hdY, z, 0.24, 0.24, 0.24, 0.4, 0.05, TORSO_GROUPS);

    const lua = this.makeDynamicPart(x - 0.56, uaY, z, 0.155, 0.18, 0.165, 0.45, 0.25, ARM_GROUPS);
    const lla = this.makeDynamicPart(x - 0.56, laY, z, 0.145, 0.165, 0.155, 0.4, 0.35, ARM_GROUPS);
    // Slightly extended forward Z on hand collider so shiny claws engage walls and ledges cleanly
    const lhn = this.makeDynamicPart(x - 0.56, hndY, z, 0.16, 0.08, 0.24, 0.4, 0.55, ARM_GROUPS);

    const rua = this.makeDynamicPart(x + 0.56, uaY, z, 0.155, 0.18, 0.165, 0.45, 0.25, ARM_GROUPS);
    const rla = this.makeDynamicPart(x + 0.56, laY, z, 0.145, 0.165, 0.155, 0.4, 0.35, ARM_GROUPS);
    const rhn = this.makeDynamicPart(x + 0.56, hndY, z, 0.16, 0.08, 0.24, 0.4, 0.55, ARM_GROUPS);

    this.lowerTorsoBody = lt.body;
    this.upperTorsoBody = ut.body;
    this.headBody = hd.body;
    this.leftUpperArmBody = lua.body;
    this.leftLowerArmBody = lla.body;
    this.leftHandBody = lhn.body;
    this.rightUpperArmBody = rua.body;
    this.rightLowerArmBody = rla.body;
    this.rightHandBody = rhn.body;

    this.armContactColliders = {
      left: [lhn.collider, lla.collider],
      right: [rhn.collider, rla.collider],
    };

    // Implicitly solved motorized Waist & Neck joints (safe at all velocities)
    this.waistJoint = this.makeMotorRevolute(
      this.lowerTorsoBody,
      this.upperTorsoBody,
      { x: 0, y: 0.125, z: 0 },
      { x: 0, y: -0.275, z: 0 },
      -0.38,
      0.38,
    );

    this.neckJoint = this.makeMotorRevolute(
      this.upperTorsoBody,
      this.headBody,
      { x: 0, y: 0.275, z: 0 },
      { x: 0, y: -0.235, z: 0 },
      -0.48,
      0.48,
    );

    // Motorized RevoluteImpulseJoints for Shoulders, Elbows, and Clawed Wrists
    this.leftShoulderJoint = this.makeMotorRevolute(
      this.upperTorsoBody,
      this.leftUpperArmBody,
      { x: -0.56, y: 0.19, z: 0 },
      { x: 0, y: 0.18, z: 0 },
      -2.75,
      1.35,
    );
    this.rightShoulderJoint = this.makeMotorRevolute(
      this.upperTorsoBody,
      this.rightUpperArmBody,
      { x: 0.56, y: 0.19, z: 0 },
      { x: 0, y: 0.18, z: 0 },
      -2.75,
      1.35,
    );

    this.leftElbowJoint = this.makeMotorRevolute(
      this.leftUpperArmBody,
      this.leftLowerArmBody,
      { x: 0, y: -0.18, z: 0 },
      { x: 0, y: 0.165, z: 0 },
      -2.25,
      0.06,
    );
    this.rightElbowJoint = this.makeMotorRevolute(
      this.rightUpperArmBody,
      this.rightLowerArmBody,
      { x: 0, y: -0.18, z: 0 },
      { x: 0, y: 0.165, z: 0 },
      -2.25,
      0.06,
    );

    this.leftWristJoint = this.makeMotorRevolute(
      this.leftLowerArmBody,
      this.leftHandBody,
      { x: 0, y: -0.165, z: 0 },
      { x: 0, y: 0.08, z: 0 },
      -1.35,
      1.35,
    );
    this.rightWristJoint = this.makeMotorRevolute(
      this.rightLowerArmBody,
      this.rightHandBody,
      { x: 0, y: -0.165, z: 0 },
      { x: 0, y: 0.08, z: 0 },
      -1.35,
      1.35,
    );
  }

  private probeArmContacts(): {
    grounded: boolean;
    wallTouching: boolean;
    wallNormalX: number;
    wallNormalZ: number;
  } {
    let grounded = false;
    let wallTouching = false;
    let wnx = 0;
    let wnz = 0;

    const inspectList = (colliders: RAPIER.Collider[]) => {
      for (let i = 0; i < colliders.length; i++) {
        const col = colliders[i];
        this.world.contactPairsWith(col, (other) => {
          const info = this.envColliders.get(other.handle);
          if (!info) return;
          this.world.contactPair(col, other, (manifold, flipped) => {
            if (manifold.numSolverContacts() === 0) return;
            const n = manifold.normal();
            // Outward surface normal pointing from environment -> arm collider
            const sign = flipped ? 1 : -1;
            const nx = n.x * sign;
            const ny = n.y * sign;
            const nz = n.z * sign;
            if (ny > 0.52) {
              grounded = true;
            } else if (Math.abs(ny) <= 0.52 && info.climbable) {
              wallTouching = true;
              wnx += nx;
              wnz += nz;
            }
          });
        });
      }
    };

    inspectList(this.armContactColliders.left);
    inspectList(this.armContactColliders.right);

    const wnLen = Math.hypot(wnx, wnz);
    if (wnLen > 0.001) {
      wnx /= wnLen;
      wnz /= wnLen;
    }

    return {
      grounded,
      wallTouching,
      wallNormalX: wnx,
      wallNormalZ: wnz,
    };
  }

  public requestJump(): void {
    this.jumpBufferTimer = 0.14;
  }

  public respawn(): void {
    const groundY = SPAWN_TOP_Y;
    const resetBody = (body: RAPIER.RigidBody, x: number, y: number, z: number) => {
      body.setTranslation({ x, y, z }, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.resetForces(false);
      body.resetTorques(false);
      body.wakeUp();
    };

    resetBody(this.lowerTorsoBody, 0, groundY + 0.26, 0);
    resetBody(this.upperTorsoBody, 0, groundY + 0.66, 0);
    resetBody(this.headBody, 0, groundY + 1.17, 0);
    resetBody(this.leftUpperArmBody, -0.56, groundY + 0.67, 0);
    resetBody(this.leftLowerArmBody, -0.56, groundY + 0.325, 0);
    resetBody(this.leftHandBody, -0.56, groundY + 0.08, 0);
    resetBody(this.rightUpperArmBody, 0.56, groundY + 0.67, 0);
    resetBody(this.rightLowerArmBody, 0.56, groundY + 0.325, 0);
    resetBody(this.rightHandBody, 0.56, groundY + 0.08, 0);

    this.jumpPhase = 'none';
    this.jumpTimer = 0;
    this.isClimbing = false;
    this.climbLatchTimer = 0;
    this.wallJumpCooldown = 0;
    this.wasGrounded = true;
    soundEngine.playSpawn();
  }

  public getGroundHeightBelow(x: number, y: number, z: number): number {
    const ray = new RAPIER.Ray({ x, y: y + 0.35, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 40, true, undefined, ENV_FILTER_GROUPS);
    if (!hit) return -Infinity;
    return y + 0.35 - hit.timeOfImpact;
  }

  public clipCameraRay(origin: THREE.Vector3, desired: THREE.Vector3, out: THREE.Vector3): void {
    const dx = desired.x - origin.x;
    const dy = desired.y - origin.y;
    const dz = desired.z - origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) {
      out.copy(desired);
      return;
    }
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dx / dist, y: dy / dist, z: dz / dist },
    );
    const hit = this.world.castRay(ray, dist, true, undefined, ENV_FILTER_GROUPS);
    if (hit && hit.timeOfImpact < dist) {
      const safeDist = Math.max(0.45, hit.timeOfImpact - 0.32);
      const t = safeDist / dist;
      out.set(origin.x + dx * t, origin.y + dy * t, origin.z + dz * t);
    } else {
      out.copy(desired);
    }
  }

  public step(
    dt: number,
    moveX: number,
    moveZ: number,
    moveMag: number,
    jumpHeld: boolean,
    firstPersonYaw: number | null,
  ): RagdollStateSnapshot {
    this.idleTime += dt;
    if (this.wallJumpCooldown > 0) this.wallJumpCooldown = Math.max(0, this.wallJumpCooldown - dt);
    if (this.mantleCooldown > 0) this.mantleCooldown = Math.max(0, this.mantleCooldown - dt);

    // 1. Inspect real Rapier arm contacts (ground vs climbable vertical wall)
    const contacts = this.probeArmContacts();
    const armGrounded = contacts.grounded;

    const utVel = this.upperTorsoBody.linvel();
    const utPos = this.upperTorsoBody.translation();

    if (armGrounded && !this.wasGrounded && utVel.y < -2.6 && this.jumpPhase !== 'push') {
      soundEngine.playLand(Math.abs(utVel.y));
    }
    this.wasGrounded = armGrounded;

    if (armGrounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 2. Determine Wall Climbing engagement using claw contact + forward claw-reach raycast
    const pushIntoCurrentWall =
      -(moveX * this.climbWallNormal.x + moveZ * this.climbWallNormal.z);

    if (this.wallJumpCooldown <= 0) {
      if (contacts.wallTouching) {
        const pushingIntoHit = -(moveX * contacts.wallNormalX + moveZ * contacts.wallNormalZ);
        if (pushingIntoHit > 0.05 || jumpHeld || this.isClimbing) {
          this.isClimbing = true;
          this.climbLatchTimer = 0.26;
          this.climbWallNormal.set(contacts.wallNormalX, 0, contacts.wallNormalZ);
        }
      } else if (this.isClimbing) {
        // Short chest-forward claw reach check so alternating climbs don't drop off wall
        const rayDirX = -this.climbWallNormal.x;
        const rayDirZ = -this.climbWallNormal.z;
        const ray = new RAPIER.Ray(
          { x: utPos.x, y: utPos.y + 0.15, z: utPos.z },
          { x: rayDirX, y: 0, z: rayDirZ },
        );
        const hit = this.world.castRayAndGetNormal(ray, 1.05, true, undefined, ENV_FILTER_GROUPS);
        if (hit && Math.abs(hit.normal.y) <= 0.5 && this.envColliders.get(hit.collider.handle)?.climbable) {
          this.climbLatchTimer = Math.max(this.climbLatchTimer, 0.18);
          this.climbWallNormal.set(hit.normal.x, 0, hit.normal.z).normalize();
        } else {
          this.climbLatchTimer = Math.max(0, this.climbLatchTimer - dt);
        }
      } else if (moveMag > 0.25) {
        // Forward claw-reach raycast when walking/jumping into any climbable Lab wall
        const ray = new RAPIER.Ray(
          { x: utPos.x, y: utPos.y + 0.1, z: utPos.z },
          { x: moveX, y: 0, z: moveZ },
        );
        const hit = this.world.castRayAndGetNormal(ray, 0.95, true, undefined, ENV_FILTER_GROUPS);
        if (hit && Math.abs(hit.normal.y) <= 0.5 && this.envColliders.get(hit.collider.handle)?.climbable) {
          const pushingInto = -(moveX * hit.normal.x + moveZ * hit.normal.z);
          if (pushingInto > 0.2) {
            this.isClimbing = true;
            this.climbLatchTimer = 0.26;
            this.climbWallNormal.set(hit.normal.x, 0, hit.normal.z).normalize();
            soundEngine.playClawGrip();
          }
        }
      }
    } else {
      this.isClimbing = false;
      this.climbLatchTimer = 0;
    }

    // Release wall explicitly if player pushes back away from the wall
    if (this.isClimbing && (pushIntoCurrentWall < -0.45 || this.climbLatchTimer <= 0)) {
      this.isClimbing = false;
      this.climbLatchTimer = 0;
    }

    // 3. Measure UpperTorso orientation & angular velocity
    const utRot = this.upperTorsoBody.rotation();
    _q.set(utRot.x, utRot.y, utRot.z, utRot.w);
    _vForward.set(0, 0, 1).applyQuaternion(_q);
    _vRight.set(1, 0, 0).applyQuaternion(_q);
    _vUp.set(0, 1, 0).applyQuaternion(_q);

    const torsoPitch = Math.atan2(-_vForward.y, _vUp.y);
    const torsoRoll = Math.atan2(_vRight.y, _vUp.y);
    const torsoYaw = Math.atan2(_vForward.x, _vForward.z);

    const utAng = this.upperTorsoBody.angvel();
    _vInvQ.copy(_q).invert();
    _vAng.set(utAng.x, utAng.y, utAng.z).applyQuaternion(_vInvQ);
    const localPitchRate = _vAng.x;

    // 4. Two-Stage Arm Bend -> Hard Push Jump State Machine
    if (jumpHeld && (this.coyoteTimer > 0 || (this.isClimbing && !armGrounded)) && this.jumpPhase === 'none') {
      this.jumpBufferTimer = 0.12;
    }

    if (this.jumpBufferTimer > 0 && this.jumpPhase === 'none') {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0 || this.isClimbing) {
        this.jumpBufferTimer = 0;
        this.jumpPhase = 'coil';
        this.jumpTimer = this.isClimbing && !armGrounded ? 0.095 : 0.125;
        this.jumpFromWall = this.isClimbing && !armGrounded;
        this.jumpWallNormal.copy(this.climbWallNormal);
        soundEngine.playArmCoil();
      }
    }

    if (this.jumpPhase === 'coil') {
      this.jumpTimer -= dt;
      // Coil torso downward onto bending elbows when on ground
      if (armGrounded) {
        this.upperTorsoBody.addForce({ x: 0, y: -26.0, z: 0 }, true);
      }
      const minCoilElapsed = this.jumpTimer <= 0.06;
      if (this.jumpTimer <= 0 || (!jumpHeld && minCoilElapsed)) {
        // SNAP TO HARD ARM PUSH-OFF!
        this.jumpPhase = 'push';
        this.jumpTimer = 0.16;
        this.coyoteTimer = 0;

        if (this.jumpFromWall) {
          this.isClimbing = false;
          this.climbLatchTimer = 0;
          this.wallJumpCooldown = 0.24;
          for (const b of this.allBodies) {
            const v = b.linvel();
            b.setLinvel(
              {
                x: this.jumpWallNormal.x * 7.6 + moveX * 1.4,
                y: Math.max(v.y, 0) + 10.6,
                z: this.jumpWallNormal.z * 7.6 + moveZ * 1.4,
              },
              true,
            );
          }
        } else {
          for (const b of this.allBodies) {
            const v = b.linvel();
            b.setLinvel(
              {
                x: v.x + moveX * 1.35,
                y: Math.max(v.y, 0) + 11.4,
                z: v.z + moveZ * 1.35,
              },
              true,
            );
          }
        }
        soundEngine.playJump();
      }
    } else if (this.jumpPhase === 'push') {
      this.jumpTimer -= dt;
      if (this.jumpTimer <= 0) {
        this.jumpPhase = 'none';
      }
    }

    // 5. Compute Rapier Revolute Motor Targets for Shoulders, Elbows, Wrists
    const balancePitchComp = THREE.MathUtils.clamp(
      -torsoPitch * 1.2 - localPitchRate * 0.1,
      -1.35,
      1.35,
    );

    let leftShoulderX = balancePitchComp - 0.18;
    let rightShoulderX = balancePitchComp - 0.18;
    let leftElbow = -0.22;
    let rightElbow = -0.22;
    let leftWrist = 0.42;
    let rightWrist = 0.42;
    let armStiff = 440;
    let armDamp = 24;

    if (this.jumpPhase === 'coil') {
      // Deeply bend elbows & cock shoulders forward before explosive push
      leftShoulderX = -1.15;
      rightShoulderX = -1.15;
      leftElbow = -1.85;
      rightElbow = -1.85;
      leftWrist = 1.15;
      rightWrist = 1.15;
      armStiff = 620;
      armDamp = 20;
    } else if (this.jumpPhase === 'push') {
      // Hard extension pushing downward & backward off the floor/wall
      leftShoulderX = 0.56;
      rightShoulderX = 0.56;
      leftElbow = 0.03;
      rightElbow = 0.03;
      leftWrist = -0.35;
      rightWrist = -0.35;
      armStiff = 860;
      armDamp = 16;
    } else if (this.isClimbing) {
      // Wall Climbing with Metal Claws!
      const wallRightX = -this.climbWallNormal.z;
      const wallRightZ = this.climbWallNormal.x;
      const sidePush = moveX * wallRightX + moveZ * wallRightZ;
      const climbUpInput = jumpHeld ? Math.max(0.85, pushIntoCurrentWall) : Math.max(0, pushIntoCurrentWall);
      const climbActivity = Math.min(1, Math.hypot(climbUpInput, sidePush));

      if (climbActivity > 0.1) {
        this.climbPhase += dt * (5.2 + climbActivity * 5.0);
        const s = Math.sin(this.climbPhase);
        const c = Math.cos(this.climbPhase);

        const climbSide = s >= 0 ? 1 : -1;
        if (climbSide !== this.prevClimbSide) {
          this.prevClimbSide = climbSide;
          soundEngine.playClawGrip();
        }

        // Alternating overhead reach -> pull down to haul body up the Lab wall
        leftShoulderX = -1.72 - s * 0.68;
        rightShoulderX = -1.72 + s * 0.68;
        leftElbow = -0.78 - c * 0.58;
        rightElbow = -0.78 + c * 0.58;
        leftWrist = 0.45 + s * 0.25;
        rightWrist = 0.45 - s * 0.25;
      } else {
        // Clinging motionless on wall with both claws dug in
        const clingSway = Math.sin(this.idleTime * 2.4) * 0.05;
        leftShoulderX = -1.62 + clingSway;
        rightShoulderX = -1.62 - clingSway;
        leftElbow = -0.82;
        rightElbow = -0.82;
        leftWrist = 0.52;
        rightWrist = 0.52;
      }
      armStiff = 500;
      armDamp = 22;
    } else if (!armGrounded) {
      // Airborne reach: arms reach forward/overhead to grab walls or brace landing
      leftShoulderX = -1.78;
      rightShoulderX = -1.78;
      leftElbow = -0.72;
      rightElbow = -0.72;
      leftWrist = 0.25;
      rightWrist = 0.25;
      armStiff = 360;
      armDamp = 20;
    } else if (moveMag > 0.06) {
      // Expressive alternating arm-crawl stride on the Lab floor
      this.walkPhase += dt * (6.8 + moveMag * 4.0);
      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);

      const leftLift = Math.max(0, s);
      const rightLift = Math.max(0, -s);

      const side = s >= 0 ? 1 : -1;
      if (side !== this.prevStepSide && moveMag > 0.2) {
        this.prevStepSide = side;
        soundEngine.playStep();
      }

      // Reach phase (leftLift > 0): swing forward & bend elbow high to clear claws over studs
      // Pull phase: keep planted arm nearly vertical so torso stays suspended cleanly off the floor
      leftShoulderX = balancePitchComp - 0.08 - c * 0.52 * moveMag;
      rightShoulderX = balancePitchComp - 0.08 + c * 0.52 * moveMag;

      leftElbow = -0.12 - leftLift * 1.15 * moveMag;
      rightElbow = -0.12 - rightLift * 1.15 * moveMag;

      leftWrist = THREE.MathUtils.clamp(-leftShoulderX - leftElbow + 0.12, -1.0, 1.1);
      rightWrist = THREE.MathUtils.clamp(-rightShoulderX - rightElbow + 0.12, -1.0, 1.1);
      armStiff = 560;
      armDamp = 22;
    } else {
      // Idle arm-brace with lively weight-shift flex so arms visibly stay active
      const breathe = Math.sin(this.idleTime * 2.5);
      leftShoulderX = balancePitchComp - 0.08 + breathe * 0.06;
      rightShoulderX = balancePitchComp - 0.08 - breathe * 0.06;
      leftElbow = -0.16 - Math.max(0, breathe) * 0.14;
      rightElbow = -0.16 - Math.max(0, -breathe) * 0.14;
      leftWrist = 0.32;
      rightWrist = 0.32;
      armStiff = 520;
      armDamp = 24;
    }

    this.leftShoulderJoint.configureMotorPosition(leftShoulderX, armStiff, armDamp);
    this.rightShoulderJoint.configureMotorPosition(rightShoulderX, armStiff, armDamp);
    this.leftElbowJoint.configureMotorPosition(leftElbow, armStiff, armDamp);
    this.rightElbowJoint.configureMotorPosition(rightElbow, armStiff, armDamp);
    this.leftWristJoint.configureMotorPosition(leftWrist, 320, 20);
    this.rightWristJoint.configureMotorPosition(rightWrist, 320, 20);

    // Implicitly solved Waist & Neck motors (look slightly up while climbing, flex on coil)
    const waistTarget = this.jumpPhase === 'coil' ? 0.25 : this.isClimbing ? -0.15 : 0.06;
    const neckTarget = this.isClimbing ? -0.32 : this.jumpPhase === 'coil' ? -0.18 : 0.0;
    this.waistJoint.configureMotorPosition(waistTarget, 220, 22);
    this.neckJoint.configureMotorPosition(neckTarget, 180, 18);

    // 6. Grounded Arm-Balance & Wall-Climb Claw Force Physics
    if (this.isClimbing && this.jumpPhase !== 'push') {
      // Face straight into the wall (-climbWallNormal)
      const wallFaceYaw = Math.atan2(-this.climbWallNormal.x, -this.climbWallNormal.z);
      let yawDiff = wallFaceYaw - torsoYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const localTorqueX = -torsoPitch * 18.0 - _vAng.x * 3.0;
      const localTorqueZ = -torsoRoll * 18.0 - _vAng.z * 3.0;
      _vAng.set(localTorqueX, 0, localTorqueZ).applyQuaternion(_q);
      this.upperTorsoBody.addTorque(
        { x: _vAng.x, y: yawDiff * 14.0 - utAng.y * 2.8, z: _vAng.z },
        true,
      );

      // Claw grip traction: support total body weight & climb up/shimmy along wall
      const wallRightX = -this.climbWallNormal.z;
      const wallRightZ = this.climbWallNormal.x;
      const sidePush = moveX * wallRightX + moveZ * wallRightZ;
      const upPush = jumpHeld ? Math.max(0.9, pushIntoCurrentWall) : Math.max(0, pushIntoCurrentWall);

      const targetVy = upPush > 0.1 ? upPush * 5.0 : 0.0;
      const targetSideSpeed = sidePush * 3.6;

      // Counter gravity (~4.95 kg * 22 = ~109 N) + climb servo drive + gentle wall suction
      const totalClimbMass = 4.95;
      const fy = totalClimbMass * 22.0 + (targetVy - utVel.y) * 26.0;
      const intoWallPull = 14.0;
      const fx = -this.climbWallNormal.x * intoWallPull + (wallRightX * targetSideSpeed - utVel.x) * 14.0;
      const fz = -this.climbWallNormal.z * intoWallPull + (wallRightZ * targetSideSpeed - utVel.z) * 14.0;

      this.upperTorsoBody.addForce({ x: fx, y: fy, z: fz }, true);

      // Ledge mantle assist when shoulders clear the top lip of a climbable Lab wall/tower
      if (upPush > 0.2 && this.mantleCooldown <= 0) {
        const chestRay = new RAPIER.Ray(
          { x: utPos.x, y: utPos.y - 0.22, z: utPos.z },
          { x: -this.climbWallNormal.x, y: 0, z: -this.climbWallNormal.z },
        );
        const headRay = new RAPIER.Ray(
          { x: utPos.x, y: utPos.y + 0.28, z: utPos.z },
          { x: -this.climbWallNormal.x, y: 0, z: -this.climbWallNormal.z },
        );
        const hitChest = this.world.castRay(chestRay, 1.2, true, undefined, ENV_FILTER_GROUPS);
        const hitHead = this.world.castRay(headRay, 1.3, true, undefined, ENV_FILTER_GROUPS);
        if (hitChest && !hitHead) {
          this.mantleCooldown = 0.55;
          this.isClimbing = false;
          this.climbLatchTimer = 0;
          for (const b of this.allBodies) {
            b.setLinvel(
              {
                x: -this.climbWallNormal.x * 5.8,
                y: 5.2,
                z: -this.climbWallNormal.z * 5.8,
              },
              true,
            );
          }
          soundEngine.playClawGrip();
        }
      }
    } else if (armGrounded) {
      // Grounded arm balance & steering
      const rightingStrength = 58.0;
      const rightingDamping = 5.2;

      let targetYaw = torsoYaw;
      if (firstPersonYaw !== null) {
        targetYaw = firstPersonYaw;
      } else if (moveMag > 0.06) {
        targetYaw = Math.atan2(moveX, moveZ);
      }

      let yawDiff = targetYaw - torsoYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const targetPitch = moveMag > 0.06 ? 0.06 * moveMag : 0.0;
      const localTorqueX = -(torsoPitch - targetPitch) * rightingStrength - _vAng.x * rightingDamping;
      const localTorqueZ = -torsoRoll * rightingStrength - _vAng.z * rightingDamping;
      _vAng.set(localTorqueX, 0, localTorqueZ).applyQuaternion(_q);

      const yawTorque =
        moveMag > 0.06 || firstPersonYaw !== null
          ? yawDiff * 16.0 - utAng.y * 2.6
          : -utAng.y * 2.0;

      this.upperTorsoBody.addTorque({ x: _vAng.x, y: yawTorque, z: _vAng.z }, true);

      if (moveMag > 0.06 && this.jumpPhase !== 'coil') {
        const targetSpeed = 5.4 * moveMag;
        const desiredVx = moveX * targetSpeed;
        const desiredVz = moveZ * targetSpeed;
        this.upperTorsoBody.addForce(
          {
            x: (desiredVx - utVel.x) * 26.0,
            y: 0,
            z: (desiredVz - utVel.z) * 26.0,
          },
          true,
        );
      }
    }

    // 7. Step Rapier physics world
    this.world.step();

    // Clear per-step external forces/torques
    for (const b of this.allBodies) {
      b.resetForces(false);
      b.resetTorques(false);
    }

    const pos = this.lowerTorsoBody.translation();
    const vel = this.lowerTorsoBody.linvel();
    const onFloor =
      Math.abs(pos.x) <= BASEPLATE_HALF + 0.6 && Math.abs(pos.z) <= BASEPLATE_HALF + 0.6;

    return {
      posX: pos.x,
      posY: pos.y,
      posZ: pos.z,
      horizSpeed: Math.hypot(vel.x, vel.z),
      armGrounded,
      climbing: this.isClimbing,
      onFloor,
    };
  }

  public syncAvatarMeshes(avatar: AvatarHandle): void {
    const syncPart = (body: RAPIER.RigidBody, obj: THREE.Group) => {
      const t = body.translation();
      const r = body.rotation();
      obj.position.set(t.x, t.y, t.z);
      obj.quaternion.set(r.x, r.y, r.z, r.w);
    };

    syncPart(this.lowerTorsoBody, avatar.lowerTorso);
    syncPart(this.upperTorsoBody, avatar.upperTorso);
    syncPart(this.headBody, avatar.head);
    syncPart(this.leftUpperArmBody, avatar.leftUpperArm);
    syncPart(this.leftLowerArmBody, avatar.leftLowerArm);
    syncPart(this.leftHandBody, avatar.leftHand);
    syncPart(this.rightUpperArmBody, avatar.rightUpperArm);
    syncPart(this.rightLowerArmBody, avatar.rightLowerArm);
    syncPart(this.rightHandBody, avatar.rightHand);
  }

  public dispose(): void {
    this.world.free();
  }
}
