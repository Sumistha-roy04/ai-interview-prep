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
  export class TalkingHead {
    constructor(node: HTMLElement, options?: Record<string, unknown>);
    audioCtx: AudioContext;
    lipsync: Record<string, unknown>;
    showAvatar(avatar: AvatarConfig, onprogress?: (ev: ProgressEvent) => void): Promise<void>;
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
  export class LipsyncEn {}
}
