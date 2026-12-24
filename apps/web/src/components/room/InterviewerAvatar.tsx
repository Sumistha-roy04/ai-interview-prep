"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { TalkingHead } from "@met4citizen/talkinghead";
import { cn } from "@/lib/utils";
import type { InterviewerState } from "@/lib/interview/state-machine";
import { langOf, withHindi } from "@/lib/speech/hindi";
import { estimateDurationMs, estimateWordTimings } from "@/lib/speech/timing";
import { base64ToArrayBuffer, synthesize } from "@/lib/speech/voice-client";
import type { SpeechMessage } from "@/lib/voice/protocol";
import { fetchAvatar } from "./fetch-avatar";
import { InterviewerBody } from "./interviewer-body";
import { ROOMS, buildStudio, prepareMaterials, type ScenePreset, type Studio } from "./studio";

export type { ScenePreset };
export type VoiceSource = "kokoro" | "browser";

export type InterviewerAvatarHandle = {
  /** Speaks the text with lip-sync; resolves when speech finishes or is interrupted. */
  speak(text: string, onSubtitle?: (s: string) => void): Promise<VoiceSource>;
  /** Stops speech immediately (barge-in or leaving the call). */
  stop(): void;
  /** Feeds the candidate's mic into the avatar's voice-activity detector. */
  listenTo(stream: MediaStream, onVoice: (active: boolean) => void): void;
  audioContext(): AudioContext | null;
  /** The interviewer's voice, for recording the interview. */
  voiceOutput(): AudioNode | null;
  /** Live mode: queue one sentence from the voice service. Sentences play back in arrival order. */
  enqueue(speech: SpeechMessage, onSubtitle?: (s: string) => void): void;
  /** True when nothing is playing and nothing is waiting to be decoded. */
  isIdle(): boolean;
};

type Props = {
  avatarUrl: string;
  preset: ScenePreset;
  state: InterviewerState;
  /** Unsmiling and without encouraging nods, for stress interviews. */
  stern?: boolean;
  onReady?: () => void;
  onError?: (message: string) => void;
  onProgress?: (pct: number) => void;
};

export const InterviewerAvatar = forwardRef<InterviewerAvatarHandle, Props>(function InterviewerAvatar(
  { avatarUrl, preset, state, stern = false, onReady, onError, onProgress },
  ref,
) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<TalkingHead | null>(null);
  const studioRef = useRef<Studio | null>(null);
  const bodyRef = useRef<InterviewerBody | null>(null);
  const micRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nodTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRunRef = useRef(0);
  const decodeChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRef = useRef(0);
  const [engine, setEngine] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const callbacks = useRef({ onReady, onError, onProgress });
  callbacks.current = { onReady, onError, onProgress };
  const latest = useRef({ preset, state, stern });
  latest.current = { preset, state, stern };

  // Start TalkingHead once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ TalkingHead }, { LipsyncEn }] = await Promise.all([
          import("@met4citizen/talkinghead"),
          import("@met4citizen/talkinghead/modules/lipsync-en.mjs"),
        ]);
        if (cancelled || !nodeRef.current) return;
        const head = new TalkingHead(nodeRef.current, {
          ttsEndpoint: null,
          lipsyncModules: [],
          cameraView: "upper",
          cameraRotateEnable: false,
          modelFPS: 60,
          // Sharp on high-density screens without rendering 3x or 4x the pixels.
          modelPixelRatio: Math.min(1, 2 / window.devicePixelRatio),
        });
        head.lipsync["en"] = withHindi(new LipsyncEn());
        headRef.current = head;
        setEngine(true);
      } catch (e) {
        if (!cancelled) callbacks.current.onError?.(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      if (nodTimerRef.current) clearInterval(nodTimerRef.current);
      studioRef.current?.dispose();
      studioRef.current = null;
      bodyRef.current = null;
      headRef.current?.dispose();
      headRef.current = null;
      setEngine(false);
    };
  }, []);

  // Seat the chosen interviewer. Changing company swaps the character in place.
  useEffect(() => {
    const head = headRef.current;
    if (!engine || !head) return;
    let cancelled = false;
    (async () => {
      try {
        const url = await fetchAvatar(avatarUrl, (pct) => !cancelled && callbacks.current.onProgress?.(pct));
        try {
          if (cancelled) return;
          const body = new InterviewerBody(head);
          await head.showAvatar({ url, body: "F", avatarMood: "neutral", lipsyncLang: "en" }, null, (gltf) => {
            head.opt.update = null; // the previous character is about to leave the stage
            prepareMaterials(gltf.scene, head.renderer.capabilities.getMaxAnisotropy());
            body.capture(gltf.scene);
          });
          if (headRef.current !== head) return;
          // Loading a character clears the scene, so the lights and desk are rebuilt with it.
          studioRef.current?.dispose();
          studioRef.current = buildStudio(head);
          studioRef.current.setPreset(latest.current.preset);
          body.sit();
          body.setStern(latest.current.stern);
          body.setState(latest.current.state);
          bodyRef.current = body;
          head.opt.update = (dt) => body.update(dt, head.camera);
        } finally {
          URL.revokeObjectURL(url);
        }
        if (cancelled) return;
        setShown(avatarUrl);
        callbacks.current.onReady?.();
      } catch (e) {
        if (!cancelled) callbacks.current.onError?.(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [engine, avatarUrl]);

  useEffect(() => {
    studioRef.current?.setPreset(preset);
  }, [preset, shown]);

  useEffect(() => {
    bodyRef.current?.setState(state);
  }, [state, shown]);

  useEffect(() => {
    bodyRef.current?.setStern(stern);
  }, [stern, shown]);

  useImperativeHandle(
    ref,
    () => ({
      async speak(text, onSubtitle) {
        const head = headRef.current;
        if (!head) return "browser";
        const run = ++speechRunRef.current;
        if (head.audioCtx.state === "suspended") await head.audioCtx.resume();
        const tts = await synthesize(text);
        if (run !== speechRunRef.current) return tts ? "kokoro" : "browser";

        let source: VoiceSource;
        let ms: number;
        if (tts) {
          source = "kokoro";
          const audio = await head.audioCtx.decodeAudioData(base64ToArrayBuffer(tts.audio_b64));
          ms = audio.duration * 1000;
          head.speakAudio({ audio, words: tts.words, wtimes: tts.wtimes, wdurations: tts.wdurations }, {}, onSubtitle ?? null);
        } else {
          // No voice service: browser voice + lip-sync on estimated timings over a silent buffer.
          source = "browser";
          ms = estimateDurationMs(text);
          const sr = head.audioCtx.sampleRate;
          const silent = head.audioCtx.createBuffer(1, Math.ceil((ms / 1000) * sr), sr);
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          if (langOf(text)) utterance.lang = "hi-IN";
          window.speechSynthesis.speak(utterance);
          head.speakAudio({ audio: silent, ...estimateWordTimings(text, ms) }, {}, onSubtitle ?? null);
        }

        // Resolve when TalkingHead's queue drains, the speech is interrupted, or a safety timeout passes.
        const started = performance.now();
        await new Promise<void>((resolve) => {
          const tick = () => {
            const elapsed = performance.now() - started;
            const done = run !== speechRunRef.current || (elapsed > 300 && !head.isSpeaking) || elapsed > ms + 4000;
            if (done) resolve();
            else setTimeout(tick, 100);
          };
          setTimeout(tick, 100);
        });
        return source;
      },
      enqueue(speech, onSubtitle) {
        const head = headRef.current;
        if (!head) return;
        const run = speechRunRef.current;
        pendingRef.current++;
        decodeChainRef.current = decodeChainRef.current
          .then(async () => {
            const audio = await head.audioCtx.decodeAudioData(base64ToArrayBuffer(speech.audio_b64));
            if (run !== speechRunRef.current) return; // interrupted while decoding
            head.speakAudio(
              { audio, words: speech.words, wtimes: speech.wtimes, wdurations: speech.wdurations },
              {},
              onSubtitle ?? null,
            );
          })
          .catch(() => {})
          .finally(() => {
            pendingRef.current--;
          });
      },
      isIdle() {
        const head = headRef.current;
        return !head || (pendingRef.current === 0 && !head.isSpeaking);
      },
      stop() {
        speechRunRef.current++;
        headRef.current?.stopSpeaking();
        window.speechSynthesis?.cancel();
      },
      listenTo(stream, onVoice) {
        const head = headRef.current;
        if (!head) return;
        micRef.current?.disconnect();
        const src = head.audioCtx.createMediaStreamSource(stream);
        const analyser = head.audioCtx.createAnalyser();
        src.connect(analyser); // analysis only: never routed to the speakers
        micRef.current = src;
        head.startListening(
          analyser,
          { listeningSilenceThresholdMs: 1200, listeningActiveThresholdMs: 350, listeningSilenceDurationMax: 60000 },
          (event) => {
            if (event === "start") {
              onVoice(true);
              // Small "mm-hm" nods every few seconds while the candidate talks.
              nodTimerRef.current ??= setInterval(() => bodyRef.current?.nod(0.06 + Math.random() * 0.05), 2800 + Math.random() * 1800);
            } else if (event === "stop") {
              onVoice(false);
              if (nodTimerRef.current) clearInterval(nodTimerRef.current);
              nodTimerRef.current = null;
            }
          },
        );
      },
      audioContext() {
        return headRef.current?.audioCtx ?? null;
      },
      voiceOutput() {
        return headRef.current?.audioSpeechGainNode ?? null;
      },
    }),
    [],
  );

  return (
    <div
      className="absolute inset-0 bg-neutral-800 bg-cover bg-center"
      style={{ backgroundImage: `url(${ROOMS[preset].backdrop})` }}
    >
      <div
        ref={nodeRef}
        className={cn("absolute inset-0 transition-opacity duration-700", shown ? "opacity-100" : "opacity-0")}
        aria-label="AI interviewer"
        role="img"
      />
    </div>
  );
});
