// Finds the face and shoulders in webcam frames with MediaPipe. A module worker, so the 3D room keeps its frame rate.
// Frames arrive as bitmaps and are closed after use; only a few numbers per frame go back to the page.
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from "/mediapipe/vision_bundle.mjs";
import ModuleFactory from "/mediapipe/wasm/vision_wasm_module_internal.js";

// MediaPipe reports usage metrics to Google. The page promises that nothing about the camera leaves this computer, so
// this worker may only talk to its own site.
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href);
  return url.origin === self.location.origin ? realFetch(input, init) : Promise.reject(new TypeError("blocked"));
};

const SHAPES = [
  "eyeBlinkLeft", "eyeBlinkRight", "eyeLookInLeft", "eyeLookOutLeft", "eyeLookInRight", "eyeLookOutRight",
  "eyeLookUpLeft", "eyeLookUpRight", "eyeLookDownLeft", "eyeLookDownRight", "mouthSmileLeft", "mouthSmileRight",
];

async function load() {
  const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm", true);
  // Each model takes the loader off the global scope, and a module only puts it there once, so it is put back between them.
  self.ModuleFactory = ModuleFactory;
  const face = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/body/face_landmarker.task", delegate: "CPU" },
    runningMode: "VIDEO",
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  self.ModuleFactory = ModuleFactory;
  const pose = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/body/pose_landmarker_lite.task", delegate: "CPU" },
    runningMode: "VIDEO",
  });
  return { face, pose };
}

const ready = load();
ready.then(
  () => postMessage({ type: "ready" }),
  (e) => postMessage({ type: "failed", message: String(e) }),
);

onmessage = async ({ data }) => {
  const { frame, at } = data;
  try {
    const { face, pose } = await ready;
    const f = face.detectForVideo(frame, at);
    const p = pose.detectForVideo(frame, at);
    const matrix = f.facialTransformationMatrixes?.[0]?.data;
    const all = Object.fromEntries((f.faceBlendshapes?.[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
    const body = p.landmarks?.[0];
    const point = (i) => ({ x: body[i].x, y: body[i].y, seen: body[i].visibility ?? 0 });
    postMessage({
      type: "sample",
      at,
      aspect: frame.width / frame.height,
      face: matrix ? { matrix: Array.from(matrix), shapes: Object.fromEntries(SHAPES.map((s) => [s, all[s] ?? 0])) } : null,
      pose: body ? { nose: point(0), left: point(11), right: point(12) } : null,
    });
  } catch (e) {
    postMessage({ type: "failed", message: String(e) });
  } finally {
    frame.close();
  }
};
