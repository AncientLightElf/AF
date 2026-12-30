import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { time } from '../render/surface.ts';

interface Chain { stiffness: number; gravity: number; drag: number; wind: number; radius: number; limit: number }
interface Joint { bone: Object3D; axis: Vector3; length: number; rest: Quaternion; now: Vector3; before: Vector3; pull: number; set: Chain }
interface Capsule { a: Object3D; b: Object3D; r: number }

/** Cloth and hair by the first letters of the bone name. */
const CHAINS: Record<string, Chain> = {
  skirt: { stiffness: 46, gravity: 7, drag: 0.13, wind: 1.1, radius: 0.012, limit: 0.62 },
  hair: { stiffness: 40, gravity: 8, drag: 0.14, wind: 0.9, radius: 0.015, limit: 0.42 },
  drape: { stiffness: 9, gravity: 9, drag: 0.12, wind: 1, radius: 0, limit: 1.7 },
  lock: { stiffness: 60, gravity: 6, drag: 0.1, wind: 2, radius: 0.008, limit: 0.6 },
  sleeve: { stiffness: 70, gravity: 6, drag: 0.12, wind: 1.4, radius: 0, limit: 0.5 },
  fox: { stiffness: 58, gravity: 1, drag: 0.09, wind: 2.6, radius: 0.03, limit: 0.34 },
};
const NAME = /^(skirt|hair|drape|lock|sleeve|fox)\w*_\d$/, STEP = 1 / 60;
const at = new Vector3(), dir = new Vector3(), next = new Vector3(), goal = new Vector3(), a = new Vector3(), b = new Vector3(), v = new Vector3(), scale = new Vector3();
const parentQ = new Quaternion(), restQ = new Quaternion(), turn = new Quaternion(), local = new Matrix4();

/** Verlet chains for robes, hair and tails, kept off the body by capsules. Runs after the animation mixer. */
export class Springs {
  private joints: Joint[] = [];
  private capsules: Capsule[] = [];
  private rest = 0;
  private fresh = true;
  private wind = new Vector3();

  static owns(bone: string): boolean { return NAME.test(bone); }

  constructor(model: Object3D) {
    model.updateMatrixWorld(true);
    const bones: Object3D[] = [];
    model.traverse((o) => { if (NAME.test(o.name)) bones.push(o); });
    for (const bone of bones) {
      const set = CHAINS[NAME.exec(bone.name)![1]], child = bone.children.find((c) => bones.includes(c)), axis = (child ?? bone).position.clone(), length = axis.length();
      if (length < 1e-4) continue;
      this.joints.push({ bone, axis: axis.divideScalar(length), length, rest: bone.quaternion.clone(), now: new Vector3(), before: new Vector3(), pull: set.stiffness * (1 - Number(bone.name.slice(-1)) * 0.2), set });
    }
    const capsule = (from: string, to: string, r: number) => {
      const p = model.getObjectByName(from), q = model.getObjectByName(to);
      if (p && q) this.capsules.push({ a: p, b: q, r });
    };
    for (const s of ['L', 'R']) { capsule(`thigh${s}`, `shin${s}`, 0.095); capsule(`shin${s}`, `foot${s}`, 0.068); }
    capsule('spine', 'neck', 0.125);
  }

  /** Starts from the animated pose again, after a jump in position. */
  reset(): void { this.fresh = true; }

  update(dt: number, velocity: Vector3): void {
    if (!this.joints.length) return;
    const t = time.value, gust = 0.55 + 0.45 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
    this.wind.set(1.5 * gust, 0.1 * Math.sin(t * 2.1), 0.8 * gust).addScaledVector(velocity, -0.12);
    this.rest = Math.min(this.rest + dt, STEP * 3);
    let steps = 0;
    for (; this.rest >= STEP; this.rest -= STEP) steps++;
    for (let i = 0; i < Math.max(1, steps); i++) this.solve(steps > 0);
  }

  private solve(moving: boolean): void {
    for (const j of this.joints) {
      const { bone, set } = j, parent = bone.parent!.matrixWorld;
      parent.decompose(v, parentQ, scale);
      const length = j.length * scale.x;
      at.copy(bone.position).applyMatrix4(parent);
      restQ.copy(parentQ).multiply(j.rest);
      dir.copy(j.axis).applyQuaternion(restQ);
      goal.copy(at).addScaledVector(dir, length);
      if (this.fresh || j.now.distanceToSquared(at) > length * length * 16) { j.now.copy(goal); j.before.copy(goal); }
      next.copy(j.now);
      if (moving) {
        next.sub(j.before).multiplyScalar(1 - set.drag).add(j.now);
        j.before.copy(j.now);
        next.x += (this.wind.x * set.wind + (goal.x - j.now.x) * j.pull) * STEP * STEP;
        next.y += (this.wind.y * set.wind - set.gravity + (goal.y - j.now.y) * j.pull) * STEP * STEP;
        next.z += (this.wind.z * set.wind + (goal.z - j.now.z) * j.pull) * STEP * STEP;
      }
      next.sub(at).setLength(length).add(at);
      for (const c of this.capsules) {
        a.setFromMatrixPosition(c.a.matrixWorld);
        b.setFromMatrixPosition(c.b.matrixWorld).sub(a);
        a.addScaledVector(b, Math.min(1, Math.max(0, v.copy(next).sub(a).dot(b) / Math.max(b.lengthSq(), 1e-6))));
        const d = v.copy(next).sub(a).length(), reach = c.r + set.radius;
        if (d < reach && d > 1e-5) { next.addScaledVector(v, (reach - d) / d); next.sub(at).setLength(length).add(at); }
      }
      // Each segment stays inside a cone around its animated direction.
      const along = v.copy(next).sub(at).divideScalar(length).dot(dir);
      if (along < Math.cos(set.limit)) {
        const side = v.addScaledVector(dir, -along).length();
        if (side > 1e-5) next.copy(at).addScaledVector(dir, Math.cos(set.limit) * length).addScaledVector(v, (Math.sin(set.limit) / side) * length);
      }
      if (moving) j.now.copy(next);
      dir.copy(next).sub(at).normalize().applyQuaternion(restQ.invert());
      bone.quaternion.copy(j.rest).multiply(turn.setFromUnitVectors(j.axis, dir));
      bone.updateMatrix();
      bone.matrixWorld.multiplyMatrices(parent, local.copy(bone.matrix));
    }
    this.fresh = false;
  }
}
