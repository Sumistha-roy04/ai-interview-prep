import * as THREE from "three";

/** Frame-rate independent easing toward a target. */
export function approach(value: number, target: number, rate: number, dt: number): number {
  return target + (value - target) * Math.exp(-rate * dt);
}

/** Smooth, non-repeating wander in [-1, 1] for idle motion. */
export function wander(t: number): number {
  return (Math.sin(t * 2.1) + Math.sin(t * 3.37 + 1.3) + Math.sin(t * 5.03 + 4.1) * 0.5) / 2.5;
}

/**
 * Two-bone IK: where the elbow goes so that the wrist reaches `target`.
 * An unreachable target is pulled in along the shoulder line, so the arm never stretches.
 */
export function solveElbow(
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  upper: number,
  fore: number,
  pole: THREE.Vector3,
): { elbow: THREE.Vector3; wrist: THREE.Vector3 } {
  const dir = new THREE.Vector3().subVectors(target, shoulder);
  const reach = THREE.MathUtils.clamp(dir.length(), Math.abs(upper - fore) + 1e-3, (upper + fore) * 0.995);
  dir.normalize();
  const along = (upper * upper - fore * fore + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return {
    elbow: shoulder.clone().addScaledVector(dir, along).addScaledVector(side, off),
    wrist: shoulder.clone().addScaledVector(dir, reach),
  };
}
