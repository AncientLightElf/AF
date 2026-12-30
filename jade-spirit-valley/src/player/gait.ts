import { AnimationMixer, Vector3, type AnimationClip, type Object3D } from 'three';

const FOOT = /foot|paw|hoof|toe|ankle/i;
/** Ground speed at which the feet of an in-place clip stay planted: how fast the lowest foot is swept back. */
export function gait(root: Object3D, clip: AnimationClip): number {
  const feet: Object3D[] = [], mixer = new AnimationMixer(root), now = new Vector3(), steps = 24;
  root.traverse((o) => { if (FOOT.test(o.name)) feet.push(o); });
  if (!feet.length) return 0;
  mixer.clipAction(clip).play();
  const path = Array.from({ length: steps + 1 }, (_, i) => { mixer.setTime((i / steps) * clip.duration * 0.999); root.updateMatrixWorld(true); return feet.map((f) => f.getWorldPosition(now).clone()); });
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  const speeds: number[] = [];
  feet.forEach((_, f) => {
    const heights = path.map((p) => p[f].y), low = Math.min(...heights), high = Math.max(...heights);
    for (let i = 1; i <= steps; i++) if (heights[i] < low + (high - low) * 0.25 && path[i][f].z < path[i - 1][f].z) speeds.push(((path[i - 1][f].z - path[i][f].z) * steps) / clip.duration);
  });
  return speeds.length ? speeds.sort((a, b) => a - b)[speeds.length >> 1] : 0;
}
