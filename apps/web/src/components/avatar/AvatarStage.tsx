"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TalkingHead } from "@met4citizen/talkinghead";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { defaultAvatarUrl } from "@/lib/env";
import { estimateDurationMs, estimateWordTimings } from "@/lib/speech/timing";
import { base64ToArrayBuffer, synthesize } from "@/lib/speech/voice-client";

const GREETING =
  "Hi, I'm Maya, and I'll be your interviewer today. Thanks for making the time. To start, tell me a little about yourself.";

type Status = "loading" | "ready" | "speaking" | "error";
type Voice = "kokoro" | "browser" | null;

export function AvatarStage() {
  const nodeRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<TalkingHead | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [voice, setVoice] = useState<Voice>(null);
  const [subtitle, setSubtitle] = useState("");
  const [timing, setTiming] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // TalkingHead touches `window` at import time, so load it only in the browser.
        const [{ TalkingHead }, { LipsyncEn }] = await Promise.all([
          import("@met4citizen/talkinghead"),
          import("@met4citizen/talkinghead/modules/lipsync-en.mjs"),
        ]);
        if (cancelled || !nodeRef.current) return;
        const head = new TalkingHead(nodeRef.current, {
          ttsEndpoint: null,
          lipsyncModules: [], // loaded explicitly below: the library's runtime import() can't be bundled
          cameraView: "upper",
          cameraRotateEnable: false,
          cameraZoomEnable: false,
          cameraPanEnable: false,
          avatarIdleEyeContact: 0.6,
          avatarSpeakingEyeContact: 0.9,
        });
        head.lipsync["en"] = new LipsyncEn();
        await head.showAvatar(
          { url: defaultAvatarUrl, body: "F", avatarMood: "neutral", lipsyncLang: "en" },
          (ev) => ev.lengthComputable && setProgress(Math.round((ev.loaded / ev.total) * 100)),
        );
        if (cancelled) return head.stop();
        headRef.current = head;
        setStatus("ready");
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
      headRef.current?.stop();
      headRef.current = null;
    };
  }, []);

  const speak = useCallback(async (text: string) => {
    const head = headRef.current;
    if (!head) return;
    setStatus("speaking");
    setSubtitle("");
    if (head.audioCtx.state === "suspended") await head.audioCtx.resume();

    const t0 = performance.now();
    const tts = await synthesize(text);
    const onSub = (s: string) => setSubtitle((prev) => prev + s);

    if (tts) {
      setVoice("kokoro");
      const audio = await head.audioCtx.decodeAudioData(base64ToArrayBuffer(tts.audio_b64));
      setTiming(Math.round(performance.now() - t0));
      head.speakAudio({ audio, words: tts.words, wtimes: tts.wtimes, wdurations: tts.wdurations }, {}, onSub);
      setTimeout(() => setStatus("ready"), audio.duration * 1000 + 300);
      return;
    }

    // Fallback with no voice service: the browser speaks, the avatar lip-syncs to estimated timings
    // over a silent buffer of the same estimated length. Sync is approximate.
    setVoice("browser");
    const ms = estimateDurationMs(text);
    const silent = head.audioCtx.createBuffer(1, Math.ceil((ms / 1000) * head.audioCtx.sampleRate), head.audioCtx.sampleRate);
    setTiming(Math.round(performance.now() - t0));
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.0;
    utter.onend = () => setStatus("ready");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
    head.speakAudio({ audio: silent, ...estimateWordTimings(text, ms) }, {}, onSub);
    setTimeout(() => setStatus("ready"), ms + 1500);
  }, []);

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-gradient-to-b from-slate-200 via-stone-100 to-amber-50 dark:from-slate-800 dark:via-slate-900 dark:to-stone-900">
        {/* Week 1 backdrop. The full 3D office and video-call presets land in week 2. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-amber-900/30 to-transparent" />
        <div ref={nodeRef} className="absolute inset-0" />
        {status === "loading" && (
          <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
            Loading interviewer… {progress > 0 && `${progress}%`}
          </div>
        )}
        {status === "error" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-destructive">
            Couldn&apos;t load the avatar: {error}
          </div>
        )}
        {subtitle && (
          <div className="absolute inset-x-6 bottom-4 rounded-md bg-black/60 px-3 py-2 text-center text-sm text-white">
            {subtitle}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => speak(GREETING)} disabled={status !== "ready"}>
          {status === "speaking" ? "Speaking…" : "Say hello"}
        </Button>
        {voice && (
          <Badge variant="secondary">
            {voice === "kokoro" ? "Kokoro TTS (voice service)" : "Browser voice, approximate sync"}
          </Badge>
        )}
        {timing !== null && <Badge variant="outline">TTS ready in {timing} ms</Badge>}
      </div>
    </div>
  );
}
