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
  }
}

declare module "@met4citizen/talkinghead/modules/lipsync-en.mjs" {
  export class LipsyncEn {}
}
