import * as THREE from "three";

/**
 * Procedural interview office built around the TalkingHead avatar (which stands at the origin,
 * facing +z toward the camera). Everything is simple geometry, so the room costs ~0 MB to load;
 * CC0 Poly Haven furniture can replace pieces later without changing the API.
 */
export type RoomHandle = { group: THREE.Group; dispose: () => void };

const mat = (color: THREE.ColorRepresentation, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

function windowPane(group: THREE.Group, x: number, z: number) {
  const frame = mat("#e7e2d8");
  const sky = new THREE.MeshBasicMaterial({ color: "#cfe3f3" });
  const w = 1.3, h = 1.5, cy = 1.65;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), sky);
  glass.position.set(x, cy, z + 0.01);
  group.add(glass);
  // City silhouette far outside the glass, softened by fog.
  const skyline = new THREE.MeshBasicMaterial({ color: "#a9bfd1" });
  [0.25, 0.45, 0.32, 0.6, 0.38, 0.5].forEach((bh, i) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.2, bh), skyline);
    b.position.set(x - w / 2 + 0.12 + i * 0.21, cy - h / 2 + bh / 2, z + 0.015);
    group.add(b);
  });
  const t = 0.05;
  group.add(box(w + t * 2, t, 0.06, frame, x, cy + h / 2, z + 0.03));
  group.add(box(w + t * 2, t, 0.06, frame, x, cy - h / 2, z + 0.03));
  group.add(box(t, h, 0.06, frame, x - w / 2, cy, z + 0.03));
  group.add(box(t, h, 0.06, frame, x + w / 2, cy, z + 0.03));
  group.add(box(t * 0.6, h, 0.04, frame, x, cy, z + 0.03));
  group.add(box(w + 0.2, 0.04, 0.16, frame, x, cy - h / 2 - 0.03, z + 0.08)); // sill
}

function bookshelf(group: THREE.Group, x: number, z: number) {
  const wood = mat("#6b4f3a", { roughness: 0.7 });
  const W = 0.9, H = 2.0, D = 0.3;
  group.add(box(0.04, H, D, wood, x - W / 2, H / 2, z));
  group.add(box(0.04, H, D, wood, x + W / 2, H / 2, z));
  group.add(box(W, 0.04, D, wood, x, H, z));
  const colors = ["#7d3c3c", "#2f4f6f", "#c9a227", "#3e6b48", "#8a8a8a", "#5b3f7a", "#b5651d"];
  for (let s = 0; s < 5; s++) {
    const y = 0.05 + s * 0.42;
    group.add(box(W, 0.03, D, wood, x, y, z));
    let bx = x - W / 2 + 0.06;
    let i = s * 3;
    while (bx < x + W / 2 - 0.12) {
      const bw = 0.03 + ((i * 37) % 5) * 0.008;
      const bh = 0.22 + ((i * 53) % 7) * 0.018;
      group.add(box(bw, bh, 0.2, mat(colors[i % colors.length]), bx + bw / 2, y + 0.015 + bh / 2, z));
      bx += bw + 0.004;
      i++;
      if (i % 9 === 0) bx += 0.12; // gaps make it look lived-in
    }
  }
}

function plant(group: THREE.Group, x: number, z: number) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.36, 24), mat("#d9d4cb"));
  pot.position.set(x, 0.18, z);
  group.add(pot);
  const leaf = mat("#3f6e3a", { roughness: 0.6 });
  const leafDark = mat("#2f5a2c", { roughness: 0.6 });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 * 1.7;
    const r = 0.08 + (i % 3) * 0.06;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.06 + (i % 4) * 0.012, 10, 8), i % 2 ? leaf : leafDark);
    s.scale.set(0.5, 1.6, 0.3);
    s.rotation.z = (Math.cos(a) * 0.6);
    s.position.set(x + Math.cos(a) * r, 0.55 + (i % 6) * 0.09, z + Math.sin(a) * r * 0.6);
    group.add(s);
  }
}

function desk(group: THREE.Group, z: number, topY: number) {
  const top = mat("#8a6a4f", { roughness: 0.55 });
  const dark = mat("#2b2b2e", { roughness: 0.4, metalness: 0.3 });
  group.add(box(1.9, 0.05, 0.8, top, 0, topY, z));
  group.add(box(1.8, topY - 0.05, 0.04, mat("#6e5440", { roughness: 0.7 }), 0, (topY - 0.05) / 2, z - 0.3)); // modesty panel, set back
  // Laptop seen from behind, slightly off-centre so it doesn't hide the interviewer's hands.
  const laptop = new THREE.Group();
  laptop.add(box(0.36, 0.015, 0.25, dark, 0, 0, 0));
  const lid = box(0.36, 0.24, 0.012, dark, 0, 0.12, -0.12);
  lid.rotation.x = -0.25;
  laptop.add(lid);
  laptop.position.set(-0.42, topY + 0.03, z + 0.02);
  laptop.rotation.y = 0.35;
  group.add(laptop);
  // Notepad + mug
  group.add(box(0.2, 0.01, 0.28, mat("#f3efe6"), 0.38, topY + 0.03, z + 0.12));
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 20), mat("#2f4f6f"));
  mug.position.set(0.62, topY + 0.075, z - 0.05);
  group.add(mug);
}

export function buildOfficeRoom(scene: THREE.Scene, opts: { deskTopY: number; deskZ: number }): RoomHandle {
  const group = new THREE.Group();
  group.name = "office-room";
  const wallZ = -1.7;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat("#9c8670", { roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), mat("#d8d2c6"));
  wall.position.set(0, 2, wallZ);
  group.add(wall);
  group.add(box(10, 0.1, 0.02, mat("#efebe3"), 0, 0.05, wallZ + 0.01)); // skirting

  windowPane(group, -1.15, wallZ);
  bookshelf(group, 1.55, wallZ + 0.16);
  plant(group, -0.95, wallZ + 0.5);

  // Framed print above the shelf line, right of the interviewer's head.
  group.add(box(0.5, 0.36, 0.03, mat("#2b2b2e"), 0.55, 2.25, wallZ + 0.02));
  group.add(box(0.44, 0.3, 0.01, new THREE.MeshBasicMaterial({ color: "#b9874f" }), 0.55, 2.25, wallZ + 0.04));

  desk(group, opts.deskZ, opts.deskTopY);

  // Soft daylight from the window side.
  const daylight = new THREE.PointLight("#fff3e0", 2.2, 8, 1.6);
  daylight.position.set(-1.2, 2.2, 0.6);
  group.add(daylight);

  scene.add(group);
  return {
    group,
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
    },
  };
}
