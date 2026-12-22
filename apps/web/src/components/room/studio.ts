import * as THREE from "three";
import type { TalkingHead } from "@met4citizen/talkinghead";
import { DESK_TOP } from "./interviewer-body";

export type ScenePreset = "office" | "call";

/**
 * Camera, light and desk for each room. The room itself is a pre-rendered photo-style backdrop shown
 * behind the transparent canvas, so these numbers must match the camera it was rendered with.
 */
export const ROOMS: Record<ScenePreset, { backdrop: string; eye: [number, number, number]; look: [number, number, number]; fov: number }> = {
  office: { backdrop: "/rooms/office.webp", eye: [0, 1.25, 1.95], look: [0, 1.0, 0], fov: 25 },
  call: { backdrop: "/rooms/call.webp", eye: [0, 1.2, 1.3], look: [0, 1.13, 0], fov: 25 },
};

export type Studio = { setPreset: (p: ScenePreset) => void; dispose: () => void };

/** Skin, hair, eyes and cloth need different treatment from TalkingHead's defaults to read as real. */
export function prepareMaterials(root: THREE.Object3D, maxAnisotropy: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const m = mesh.material as THREE.MeshStandardMaterial;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = maxAnisotropy;
    if (m.name === "opacity") {
      // Hair strands and lashes, in two passes: a solid core that sorts correctly, then soft wisps over it.
      m.transparent = false;
      m.alphaTest = 0.6;
      m.side = THREE.DoubleSide;
      m.roughness = 0.95;
      m.envMapIntensity = 0.35;
    } else if (m.name === "glasses") {
      m.transparent = true;
      m.depthWrite = false;
      mesh.castShadow = false;
    } else if (m.name === "head") {
      addSkinScatter(m);
    }
  });
}

/**
 * Second hair pass. Added once the character is on stage: TalkingHead registers extra expressions on
 * every mesh it finds while loading, so a twin sharing the same geometry must not exist yet.
 */
function addHairWisps(root: THREE.Object3D) {
  const strands: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && (mesh.material as THREE.Material).name === "opacity") strands.push(mesh);
  });
  for (const core of strands) {
    const wisps = core.clone();
    const m = (core.material as THREE.MeshStandardMaterial).clone();
    Object.assign(m, { transparent: true, alphaTest: 0.02, depthWrite: false });
    wisps.material = m;
    wisps.morphTargetInfluences = core.morphTargetInfluences; // follow the same expressions
    wisps.castShadow = false;
    wisps.renderOrder = 1;
    core.parent!.add(wisps);
  }
}

/** Cheap subsurface look: light wraps past the shadow edge and turns warm there, as it does through skin. */
function addSkinScatter(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_physical_pars_fragment>",
      THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        "vec3 irradiance = dotNL * directLight.color;",
        `vec3 irradiance = dotNL * directLight.color;
        float rawNL = dot( geometryNormal, directLight.direction );
        vec3 wrapNL = saturate( ( vec3( rawNL ) + vec3( 0.32, 0.14, 0.08 ) ) / ( vec3( 1.0 ) + vec3( 0.32, 0.14, 0.08 ) ) );
        reflectedLight.directDiffuse += max( wrapNL - dotNL, 0.0 ) * directLight.color * BRDF_Lambert( material.diffuseColor );`,
      ),
    );
  };
}

export function buildStudio(head: TalkingHead): Studio {
  const { scene, renderer, camera } = head;
  addHairWisps(head.armature);
  const group = new THREE.Group();
  group.name = "studio";

  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.environmentIntensity = 0.45;
  head.setLighting({ lightAmbientIntensity: 0, lightDirectIntensity: 0, lightSpotIntensity: 0 });

  // Window light from the candidate's left, soft fill from the room, thin rim to lift hair off the wall.
  const key = new THREE.DirectionalLight("#fff8f0", 2.7);
  key.position.set(-1.5, 2.25, 1.9);
  key.target.position.set(0, 1.1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8, near: 0.5, far: 5 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 5;
  const fill = new THREE.DirectionalLight("#e6eeff", 0.7);
  fill.position.set(1.8, 1.4, 1.6);
  fill.target.position.set(0, 1.1, 0);
  const rim = new THREE.DirectionalLight("#ffffff", 1.1);
  rim.position.set(1.2, 2.1, -1.6);
  rim.target.position.set(0, 1.1, 0);
  group.add(key, key.target, fill, fill.target, rim, rim.target);

  const desk = buildDesk(renderer.capabilities.getMaxAnisotropy());
  group.add(desk);
  scene.add(group);

  return {
    setPreset(p) {
      const r = ROOMS[p];
      // TalkingHead eases the camera on its own clock; a fixed seat across the desk needs neither.
      head.cameraClock = 1000;
      head.controls.enabled = false;
      camera.fov = r.fov;
      camera.near = 0.1;
      camera.far = 20;
      camera.position.set(...r.eye);
      head.controls.target.set(...r.look);
      camera.lookAt(...r.look);
      camera.updateProjectionMatrix();
    },
    dispose() {
      scene.remove(group);
      key.shadow.map?.dispose();
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.dispose();
      });
    },
  };
}

function buildDesk(anisotropy: number): THREE.Group {
  const desk = new THREE.Group();
  const wood = new THREE.TextureLoader().load("/rooms/desk.webp");
  wood.colorSpace = THREE.SRGBColorSpace;
  wood.anisotropy = anisotropy;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = desk) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const depth = 0.8;
  const back = 0.14; // edge nearest the interviewer
  add(new THREE.BoxGeometry(2.2, 0.035, depth), std({ map: wood, roughness: 0.5 }), 0, DESK_TOP - 0.0175, back + depth / 2);

  // Notebook with a pen, on the interviewer's right
  const notes = new THREE.Group();
  add(new THREE.BoxGeometry(0.17, 0.012, 0.23), std({ color: "#1f2a37", roughness: 0.65 }), 0, 0.006, 0, notes);
  add(new THREE.BoxGeometry(0.16, 0.004, 0.22), std({ color: "#f4f1ea", roughness: 0.9 }), 0.002, 0.013, 0, notes);
  const pen = add(new THREE.CapsuleGeometry(0.0038, 0.125, 4, 12), std({ color: "#15171a", roughness: 0.3, metalness: 0.6 }), 0.02, 0.019, 0.01, notes);
  pen.rotation.set(Math.PI / 2, 0, 0.5);
  notes.position.set(-0.36, DESK_TOP, 0.36);
  notes.rotation.y = 0.22;
  desk.add(notes);

  // Coffee mug
  const profile = [[0, 0], [0.034, 0], [0.038, 0.005], [0.04, 0.09], [0.0385, 0.092], [0.036, 0.088], [0.034, 0.012], [0, 0.012]];
  const ceramic = std({ color: "#e9e6df", roughness: 0.28, side: THREE.DoubleSide });
  const mug = new THREE.Group();
  add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), ceramic, 0, 0, 0, mug);
  add(new THREE.CircleGeometry(0.0355, 40), std({ color: "#2a1509", roughness: 0.15 }), 0, 0.076, 0, mug).rotation.x = -Math.PI / 2;
  add(new THREE.TorusGeometry(0.024, 0.0055, 12, 32, Math.PI), ceramic, 0.038, 0.046, 0, mug).rotation.z = -Math.PI / 2;
  mug.position.set(0.37, DESK_TOP, 0.33);
  mug.rotation.y = -0.6;
  desk.add(mug);
  return desk;
}
