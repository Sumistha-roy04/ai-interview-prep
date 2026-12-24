// Minimal typings for the parts of TalkingHead (MIT, met4citizen) that this app uses.
declare module "@met4citizen/talkinghead" {
  export type SpeakAudioInput = {
    audio: AudioBuffer;
    words?: string[];
    wtimes?: number[];
    wdurations?: number[];
  };
  export type AvatarConfig = {
    url: string;
    body?: "M" | "F";
    avatarMood?: string;
    lipsyncLang?: string;
    baseline?: Record<string, number>;
  };
  type Range = number | (number | null)[] | null;
  export type MoodTemplate = {
    baseline: Record<string, number>;
    speech: Record<string, number>;
    anims: { name: string; delay?: Range; dt?: Range[]; vs?: Record<string, unknown[]> }[];
  };
  export type PoseTemplate = { standing?: boolean; props: Record<string, { x: number; y: number; z: number }> };
  export class TalkingHead {
    constructor(node: HTMLElement, options?: Record<string, unknown>);
    audioCtx: AudioContext;
    audioSpeechGainNode: GainNode;
    lipsync: Record<string, unknown>;
    showAvatar(
      avatar: AvatarConfig,
      onprogress?: ((ev: ProgressEvent) => void) | null,
      onpreprocess?: ((gltf: { scene: import("three").Group }) => void) | null,
    ): Promise<void>;
    opt: { update: ((dt: number) => void) | null };
    armature: import("three").Object3D;
    objectHips: import("three").Object3D;
    objectHead: import("three").Object3D;
    objectLeftEye: import("three").Object3D;
    objectRightEye: import("three").Object3D;
    renderer: import("three").WebGLRenderer;
    controls: { enabled: boolean; target: import("three").Vector3 };
    cameraClock: number | null;
    mtAvatar: Record<string, { realtime: number | null; needsUpdate: boolean }>;
    animMoods: Record<string, MoodTemplate>;
    poseTemplates: Record<string, PoseTemplate>;
    poseName: string;
    poseCurrentTemplate: PoseTemplate;
    setPoseFromTemplate(template: PoseTemplate | null, ms?: number): void;
    speakAudio(r: SpeakAudioInput, opt?: Record<string, unknown>, onsubtitles?: ((s: string) => void) | null): void;
    stopSpeaking(): void;
    setMood(mood: string): void;
    lookAtCamera(ms: number): void;
    start(): void;
    stop(): void;
    isSpeaking: boolean;
    scene: import("three").Scene;
    camera: import("three").PerspectiveCamera;
    cameraEnd?: import("three").Vector3;
    setView(view: "full" | "mid" | "upper" | "head", opt?: Record<string, number>): void;
    setLighting(opt: Record<string, unknown>): void;
    playGesture(name: string, dur?: number, mirror?: boolean, ms?: number): void;
    stopGesture(ms?: number): void;
    lookAhead(ms: number): void;
    makeEyeContact(ms: number): void;
    startListening(
      analyser: AnalyserNode,
      opt?: Record<string, number>,
      onchange?: (event: "start" | "stop" | "maxactive" | "maxsilence", value?: number) => void,
    ): void;
    stopListening(): void;
    dispose(): void;
  }
}

declare module "@met4citizen/talkinghead/modules/lipsync-en.mjs" {
  export type Visemes = { words: string; visemes: string[]; times: number[]; durations: number[] };
  export class LipsyncEn {
    preProcessText(s: string): string;
    wordsToVisemes(w: string): Visemes;
  }
}
