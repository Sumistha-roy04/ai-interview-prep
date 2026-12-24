import * as THREE from "three";
import type { MoodTemplate, TalkingHead } from "@met4citizen/talkinghead";
import type { InterviewerState } from "@/lib/interview/state-machine";
import { approach, solveElbow, wander } from "./body-math";

/**
 * Seated body language for the interviewer, layered on top of TalkingHead.
 *
 * TalkingHead drives lip-sync, blinking and breathing. Its stock poses are for a standing presenter,
 * so this class takes over the rest each frame: sitting at the desk, forearms resting on it, hand
 * gestures while talking, nods while listening, and eyes that hold contact and glance away.
 */

/** Height of the desk surface in metres; the room's desk is built to match. */
export const DESK_TOP = 0.74;
const HIPS = new THREE.Vector3(0, 0.54, -0.04);
const FORWARD = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;

type Side = "Left" | "Right";
type HandPose = { wrist: [number, number, number]; fingers: [number, number, number]; palm: [number, number, number]; curl: number };
type HandState = { pos: THREE.Vector3; vel: THREE.Vector3; quat: THREE.Quaternion; curl: number };

// Written for the right hand (character's right, -x); the left hand mirrors x.
const REST: Record<Side, HandPose> = {
  Right: { wrist: [-0.115, DESK_TOP + 0.036, 0.29], fingers: [0.9, -0.06, 0.42], palm: [0.05, -1, -0.05], curl: 0.3 },
  Left: { wrist: [-0.105, DESK_TOP + 0.068, 0.3], fingers: [0.92, -0.2, 0.3], palm: [-0.1, -1, 0], curl: 0.38 },
};
const GESTURES: { right?: HandPose; left?: HandPose }[] = [
  // Open palm: "tell me about…"
  { right: { wrist: [-0.2, 0.9, 0.31], fingers: [0.15, 0.3, 0.95], palm: [0.55, 0.75, -0.2], curl: 0.16 } },
  // Both hands framing an idea
  {
    right: { wrist: [-0.17, 0.91, 0.3], fingers: [0.2, 0.35, 0.9], palm: [0.95, 0.1, -0.2], curl: 0.2 },
    left: { wrist: [-0.17, 0.92, 0.3], fingers: [0.2, 0.35, 0.9], palm: [0.95, 0.1, -0.2], curl: 0.2 },
  },
  // Small beat with one hand
  { right: { wrist: [-0.15, 0.84, 0.32], fingers: [0.45, 0.15, 0.85], palm: [0.6, -0.55, 0], curl: 0.3 } },
  { left: { wrist: [-0.18, 0.88, 0.31], fingers: [0.2, 0.3, 0.92], palm: [0.6, 0.65, -0.2], curl: 0.18 } },
];

const breathing = { name: "breathing", delay: 1500, dt: [1400, 500, 1300], vs: { chestInhale: [0.35, 0.35, 0] } };
const seated = { name: "pose", delay: [20000, 30000], vs: { pose: ["seated"] } };
const contact = { name: "eyes", dt: [[4000, 8000]], vs: { eyeContact: [1, 1] } };
const sway = {
  name: "head",
  dt: [[1500, 4000]],
  vs: { bodyRotateX: [[-0.02, 0.05]], bodyRotateY: [[-0.07, 0.07]], bodyRotateZ: [[-0.04, 0.04]] },
};
const blink = {
  name: "blink",
  delay: [1200, 6000, 1, 2],
  dt: [60, [60, 110], 130],
  vs: { eyeBlinkLeft: [1, 1, 0], eyeBlinkRight: [1, 1, 0] },
};
const face = (brow: number): MoodTemplate["anims"][number] => ({
  name: "misc",
  delay: [600, 5000],
  dt: [[200, 600], [1000, 4000, 2]],
  vs: { browInnerUp: [[0, brow, 2]], browOuterUpLeft: [[0, brow, 2]], browOuterUpRight: [[0, brow, 2]] },
});
const mouth = { name: "mouth", delay: [2000, 6000], dt: [[200, 600], [500, 3000]], vs: { mouthPressLeft: [[0, 0.2]], mouthPressRight: [[0, 0.2]] } };
const speech = { deltaRate: 0, deltaPitch: 0, deltaVolume: 0 };
const mood = (baseline: Record<string, number>, brow: number): MoodTemplate => ({
  baseline,
  speech,
  anims: [breathing, seated, sway, contact, blink, mouth, face(brow)],
});

const MOODS: Record<string, MoodTemplate> = {
  "interview-neutral": mood({ mouthSmile: 0.45, cheekSquintLeft: 0.1, cheekSquintRight: 0.1 }, 0.2),
  "interview-speaking": mood({ mouthSmile: 0.35, browInnerUp: 0.06 }, 0.35),
  "interview-listening": mood({ mouthSmile: 0.55, cheekSquintLeft: 0.2, cheekSquintRight: 0.2, browInnerUp: 0.08, eyeSquintLeft: 0.1, eyeSquintRight: 0.1 }, 0.25),
  "interview-thinking": mood({ mouthPressLeft: 0.2, mouthPressRight: 0.2, browDownLeft: 0.15, browDownRight: 0.15 }, 0.05),
};
/** Stress interviews: the same poses without the smile. */
const STERN: Record<string, MoodTemplate> = {
  "stern-neutral": mood({ mouthPressLeft: 0.1, mouthPressRight: 0.1, browDownLeft: 0.12, browDownRight: 0.12 }, 0.05),
  "stern-speaking": mood({ browDownLeft: 0.18, browDownRight: 0.18 }, 0.12),
  "stern-listening": mood({ mouthPressLeft: 0.18, mouthPressRight: 0.18, browDownLeft: 0.2, browDownRight: 0.2, eyeSquintLeft: 0.18, eyeSquintRight: 0.18 }, 0.05),
};
const MOOD_FOR: Record<InterviewerState, string> = {
  idle: "interview-neutral",
  speaking: "interview-speaking",
  listening: "interview-listening",
  thinking: "interview-thinking",
  ended: "interview-neutral",
};

type Arm = { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; l1: number; l2: number };

export class InterviewerBody {
  private rest = new Map<string, THREE.Quaternion>();
  private arms!: Record<Side, Arm>;
  private hands!: Record<Side, HandState>;
  private state: InterviewerState = "idle";
  private stern = false;
  private clock = 0;
  private gesture: (typeof GESTURES)[number] | null = null;
  private gestureUntil = 0;
  private nextGesture = 0;
  private nodStart = -10;
  private nodSize = 0;
  private lean = 0;
  private tilt = 0;
  private gaze = new THREE.Vector2();
  private gazeTarget = new THREE.Vector2();
  private nextGaze = 0;
  private saccade = new THREE.Vector2();
  private nextSaccade = 0;

  constructor(private head: TalkingHead) {
    Object.assign(head.animMoods, MOODS, STERN);
  }

  /** Run on the freshly loaded model, before any pose is applied: the rest pose defines the bone axes. */
  capture(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const at = (n: string) => {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`Avatar is missing the ${n} bone`);
      return o;
    };
    this.rest.clear();
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.rest.set(o.name, o.getWorldQuaternion(new THREE.Quaternion()));
    });
    const p = (n: string) => at(n).getWorldPosition(new THREE.Vector3());
    const arm = (s: Side): Arm => ({
      upper: at(`${s}Arm`),
      fore: at(`${s}ForeArm`),
      hand: at(`${s}Hand`),
      l1: p(`${s}Arm`).distanceTo(p(`${s}ForeArm`)),
      l2: p(`${s}ForeArm`).distanceTo(p(`${s}Hand`)),
    });
    this.arms = { Left: arm("Left"), Right: arm("Right") };
    const hand = (s: Side): HandState => ({ ...handTarget(s, REST[s]), vel: new THREE.Vector3() });
    this.hands = { Left: hand("Left"), Right: hand("Right") };
    const props = this.seatedProps(p);
    // TalkingHead expects a pose to name every bone it animates; the rest keep their rest rotation.
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) props[`${o.name}.rotation`] ??= { x: o.rotation.x, y: o.rotation.y, z: o.rotation.z };
    });
    this.head.poseTemplates["seated"] = { props };
  }

  /** Run once the model is on stage. */
  sit() {
    this.head.poseName = "seated";
    this.head.setPoseFromTemplate(this.head.poseTemplates["seated"], 1);
  }

  setState(state: InterviewerState) {
    this.state = state;
    const name = MOOD_FOR[state];
    const stern = name.replace("interview-", "stern-");
    this.head.setMood(this.stern && stern in STERN ? stern : name);
    this.nextGaze = 0;
    if (state === "speaking") this.nextGesture = this.clock + 0.5;
  }

  setStern(stern: boolean) {
    if (stern === this.stern) return;
    this.stern = stern;
    this.setState(this.state);
  }

  /** A small "mm-hm" nod. A stern interviewer gives nothing away. */
  nod(size = 0.09) {
    if (this.stern) return;
    this.nodStart = this.clock;
    this.nodSize = size;
  }

  /** Called by TalkingHead every frame, after its own pose and before the face is updated. */
  update(dtMs: number, camera: THREE.Object3D) {
    if (!this.arms) return;
    const dt = Math.min(dtMs / 1000, 0.1);
    this.clock += dt;
    const { head } = this;

    head.objectHips.position.copy(HIPS);
    const speaking = head.isSpeaking;
    this.lean = approach(this.lean, { listening: 0.05, speaking: 0.03, thinking: -0.035, idle: 0, ended: 0 }[this.state], 1.2, dt);
    const spine = head.armature.getObjectByName("Spine")!;
    spine.quaternion.premultiply(_q1.setFromAxisAngle(X, this.lean));
    head.armature.updateMatrixWorld(true);

    this.updateHead(dt, camera);
    this.updateHands(dt, speaking);
  }

  private updateHead(dt: number, camera: THREE.Object3D) {
    const { head, clock } = this;
    const bone = head.objectHead;
    const eyes = head.objectLeftEye.getWorldPosition(_v1).add(head.objectRightEye.getWorldPosition(_v2)).multiplyScalar(0.5);
    const cam = camera.getWorldPosition(_v3);

    // Where the interviewer is looking, as yaw/pitch away from the candidate (radians, +yaw = their left).
    if (clock > this.nextGaze) {
      const away = Math.random();
      if (this.state === "thinking") {
        this.gazeTarget.set((Math.random() < 0.5 ? -1 : 1) * (10 + 8 * Math.random()) * DEG, (away < 0.5 ? -9 : 14) * DEG);
        this.nextGaze = clock + 0.9 + Math.random() * 1.2;
      } else if (away < (this.state === "speaking" ? 0.3 : 0.14)) {
        this.gazeTarget.set((Math.random() - 0.5) * 24 * DEG, (Math.random() * 14 - 2) * DEG);
        this.nextGaze = clock + 0.5 + Math.random() * 0.8;
      } else {
        this.gazeTarget.set(0, 0);
        this.nextGaze = clock + 2 + Math.random() * 3.5;
      }
    }
    if (clock > this.nextSaccade) {
      this.saccade.set((Math.random() - 0.5) * 1.6 * DEG, (Math.random() - 0.5) * 1.2 * DEG);
      this.nextSaccade = clock + 0.25 + Math.random() * 0.9;
    }
    // Eyes jump, heads follow.
    this.gaze.x = approach(this.gaze.x, this.gazeTarget.x, 22, dt);
    this.gaze.y = approach(this.gaze.y, this.gazeTarget.y, 22, dt);

    const to = _v4.subVectors(cam, eyes);
    const camYaw = Math.atan2(to.x, to.z);
    const camPitch = -Math.atan2(to.y, Math.hypot(to.x, to.z));

    const t = clock - this.nodStart;
    const nod = t < 0.95 ? this.nodSize * Math.sin((t / 0.95) * Math.PI * 2 - 0.4) * Math.sin((t / 0.95) * Math.PI) : 0;
    this.tilt = approach(this.tilt, this.state === "listening" ? 0.055 : this.state === "thinking" ? -0.04 : 0, 1.5, dt);
    const n = wander;
    const yaw = camYaw + this.gazeTarget.x * 0.3 + n(clock * 0.31) * 0.035;
    const pitch = camPitch + this.gazeTarget.y * 0.3 + nod + 0.02 + n(clock * 0.27 + 40) * 0.025;
    const roll = this.tilt + n(clock * 0.23 + 80) * 0.025;

    const target = _q1.setFromEuler(_e.set(pitch, yaw, roll, "YXZ")).multiply(this.rest.get("Head")!);
    const current = bone.getWorldQuaternion(_q2);
    // Keep part of TalkingHead's motion (speech emphasis, sway) and steer the rest to the candidate.
    this.headQ ??= current.clone();
    this.headQ.slerp(target, 1 - Math.exp(-5 * dt));
    const final = _q3.copy(current).slerp(this.headQ, 0.8);
    setWorldQuaternion(bone, final);
    bone.updateMatrixWorld(true);

    // Eyes make up the difference between where the head points and where the gaze goes.
    const facing = _q4.copy(final).multiply(_q2.copy(this.rest.get("Head")!).invert());
    const dir = _v5
      .copy(FORWARD)
      .applyEuler(_e.set(camPitch + this.gaze.y + this.saccade.y, camYaw + this.gaze.x + this.saccade.x, 0, "YXZ"))
      .applyQuaternion(facing.invert());
    const eyeYaw = Math.atan2(dir.x, dir.z) / (32 * DEG);
    const eyePitch = Math.asin(-dir.y) / (26 * DEG);
    const set = (k: string, v: number) => {
      const m = head.mtAvatar[k];
      if (m) Object.assign(m, { realtime: THREE.MathUtils.clamp(v, 0, 0.9), needsUpdate: true });
    };
    set("eyeLookOutLeft", eyeYaw);
    set("eyeLookInRight", eyeYaw);
    set("eyeLookInLeft", -eyeYaw);
    set("eyeLookOutRight", -eyeYaw);
    set("eyeLookDownLeft", eyePitch);
    set("eyeLookDownRight", eyePitch);
    set("eyeLookUpLeft", -eyePitch);
    set("eyeLookUpRight", -eyePitch);
    set("eyesLookDown", 0);
    set("eyesLookUp", 0);
  }
  private headQ: THREE.Quaternion | null = null;

  private updateHands(dt: number, speaking: boolean) {
    const { clock } = this;
    if (this.gesture && (clock > this.gestureUntil || !speaking)) {
      this.gesture = null;
      this.nextGesture = clock + 1 + Math.random() * 3;
    }
    if (!this.gesture && speaking && clock > this.nextGesture) {
      this.gesture = GESTURES[Math.floor(Math.random() * GESTURES.length)];
      this.gestureUntil = clock + 1.1 + Math.random() * 1.6;
    }
    for (const side of ["Right", "Left"] as const) {
      const g = side === "Right" ? this.gesture?.right : this.gesture?.left;
      const target = handTarget(side, g ?? REST[side]);
      const h = this.hands[side];
      if (g) {
        target.pos.y += wander(clock * 1.7 + (side === "Left" ? 9 : 0)) * 0.018;
        target.pos.z += wander(clock * 1.3 + 30) * 0.015;
      }
      // Critically damped spring: hands ease in and out instead of snapping.
      const w = g ? 7.5 : 5.5;
      const a = _v1.subVectors(target.pos, h.pos).multiplyScalar(w * w).addScaledVector(h.vel, -2 * w);
      h.vel.addScaledVector(a, dt);
      h.pos.addScaledVector(h.vel, dt);
      const k = 1 - Math.exp(-(w * 0.6) * dt);
      h.quat.slerp(target.quat, k);
      h.curl += (target.curl - h.curl) * k;
      this.placeArm(side, h);
    }
  }

  private placeArm(side: Side, h: HandState) {
    const { upper, fore, hand, l1, l2 } = this.arms[side];
    const out = side === "Left" ? 1 : -1;
    const s = upper.getWorldPosition(_v1);
    const { elbow, wrist } = solveElbow(s, h.pos, l1, l2, _v2.set(out * 0.55, -1, -0.35));
    const u = _v3.subVectors(elbow, s).normalize();
    const f = _v4.subVectors(wrist, elbow).normalize();
    // Mixamo arms hinge about local z; bending moves the forearm toward -x (left) or +x (right).
    const x = _v5.copy(f).addScaledVector(u, -f.dot(u)).normalize().multiplyScalar(-out);
    const z = _v6.crossVectors(x, u).normalize();
    const qUpper = basis(x, u, z, _q1);
    const qFore = basis(_v7.crossVectors(f, z).normalize(), f, z, _q2);
    // Turn the forearm part of the way with the hand so the wrist does not take the whole twist.
    const local = _q3.copy(qFore).invert().multiply(h.quat);
    const twist = 2 * Math.atan2(local.y, local.w);
    qFore.multiply(_q4.setFromAxisAngle(Y, 0.6 * Math.atan2(Math.sin(twist), Math.cos(twist))));
    setWorldQuaternion(upper, qUpper);
    upper.updateMatrixWorld(true);
    setWorldQuaternion(fore, qFore);
    fore.updateMatrixWorld(true);
    setWorldQuaternion(hand, h.quat);
    FINGERS.forEach((finger, i) => {
      for (let j = 1; j <= 3; j++) {
        const b = this.head.armature.getObjectByName(`${side}Hand${finger}${j}`);
        const spread = j === 1 ? (1.5 - i) * 0.05 * -out : 0;
        b?.quaternion.setFromEuler(_e.set(h.curl * [0.75, 1.25, 0.8][j - 1] * (1 + i * 0.1), 0, spread, "XYZ"));
      }
    });
    hand.updateMatrixWorld(true);
  }

  /** Torso and legs for sitting; arms are placed per frame. Angles are local Euler rotations. */
  private seatedProps(p: (n: string) => THREE.Vector3) {
    const props: Record<string, { x: number; y: number; z: number }> = {
      "Hips.position": { x: HIPS.x, y: HIPS.y, z: HIPS.z },
    };
    const world = new Map<string, THREE.Quaternion>();
    const put = (name: string, parent: string | null, q: THREE.Quaternion) => {
      world.set(name, q);
      const local = parent ? world.get(parent)!.clone().invert().multiply(q) : q;
      const e = new THREE.Euler().setFromQuaternion(local);
      props[`${name}.rotation`] = { x: e.x, y: e.y, z: e.z };
    };
    const rest = (n: string) => this.rest.get(n)!.clone();
    const pitched = (n: string, a: number) => rest(n).premultiply(new THREE.Quaternion().setFromAxisAngle(X, a));
    put("Hips", null, pitched("Hips", -0.04));
    put("Spine", "Hips", pitched("Spine", 0));
    put("Spine1", "Spine", pitched("Spine1", 0.05));
    put("Spine2", "Spine1", pitched("Spine2", 0.07));
    put("Neck", "Spine2", pitched("Neck", 0.05));
    put("Head", "Neck", pitched("Head", 0));
    for (const s of ["Left", "Right"] as const) {
      const out = s === "Left" ? 1 : -1;
      put(`${s}Shoulder`, "Spine2", pitched(`${s}Shoulder`, 0.07));
      const aim = (n: string, child: string, dir: THREE.Vector3) =>
        rest(n).premultiply(new THREE.Quaternion().setFromUnitVectors(p(child).sub(p(n)).normalize(), dir.normalize()));
      put(`${s}UpLeg`, "Hips", aim(`${s}UpLeg`, `${s}Leg`, new THREE.Vector3(out * 0.12, -0.08, 1)));
      put(`${s}Leg`, `${s}UpLeg`, aim(`${s}Leg`, `${s}Foot`, new THREE.Vector3(0, -1, 0.05)));
      put(`${s}Foot`, `${s}Leg`, rest(`${s}Foot`));
    }
    return props;
  }
}

const FINGERS = ["Index", "Middle", "Ring", "Pinky"];
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3(), _v7 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _q5 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

function basis(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion) {
  return out.setFromRotationMatrix(_m.makeBasis(x, y, z));
}

function setWorldQuaternion(o: THREE.Object3D, world: THREE.Quaternion) {
  o.quaternion.copy(o.parent!.getWorldQuaternion(_q5).invert().multiply(world));
}

/** Mixamo hands: y runs along the fingers and z comes out of the palm. */
function handTarget(side: Side, h: HandPose) {
  const m = side === "Left" ? -1 : 1;
  const y = new THREE.Vector3(m * h.fingers[0], h.fingers[1], h.fingers[2]).normalize();
  const z = new THREE.Vector3(m * h.palm[0], h.palm[1], h.palm[2]);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return {
    pos: new THREE.Vector3(m * h.wrist[0], h.wrist[1], h.wrist[2]),
    quat: basis(x, y, z, new THREE.Quaternion()),
    curl: h.curl,
  };
}
