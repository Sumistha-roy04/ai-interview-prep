"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { Captions, CaptionsOff, Mic, MicOff, PhoneOff, Video, VideoOff, Monitor, Building2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useLocalMedia } from "@/lib/media/use-local-media";
import { initialMachine, interviewReducer, thinkingDelayMs, type InterviewerState } from "@/lib/interview/state-machine";
import { DEMO_SCRIPT, isLastLine, lineForTurn } from "@/lib/interview/demo-script";
import { formatDuration } from "@/lib/interview/format";
import { InterviewerAvatar, type InterviewerAvatarHandle, type ScenePreset, type VoiceSource } from "./InterviewerAvatar";
import { SelfView } from "./SelfView";

const STATE_LABEL: Record<InterviewerState, string> = {
  idle: "Waiting",
  speaking: "Speaking",
  listening: "Listening",
  thinking: "Thinking",
  ended: "Interview ended",
};

const STATE_DOT: Record<InterviewerState, string> = {
  idle: "bg-neutral-400",
  speaking: "bg-sky-400",
  listening: "bg-emerald-400",
  thinking: "bg-amber-400",
  ended: "bg-neutral-500",
};

export function InterviewRoom() {
  const avatarRef = useRef<InterviewerAvatarHandle>(null);
  const [machine, dispatch] = useReducer(interviewReducer, initialMachine);
  const media = useLocalMedia();
  const [preset, setPreset] = useState<ScenePreset>("office");
  const [avatarReady, setAvatarReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [caption, setCaption] = useState({ turn: 0, text: "" });
  const [voice, setVoice] = useState<VoiceSource | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  // Call timer
  useEffect(() => {
    if (!startedAt || machine.state === "ended") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [startedAt, machine.state]);

  // Speak the line for the current turn whenever the machine enters "speaking".
  useEffect(() => {
    if (machine.state !== "speaking") return;
    const line = lineForTurn(machine.turn);
    if (!line) return;
    let cancelled = false;
    const turn = machine.turn;
    avatarRef.current
      ?.speak(line.text, (s) => setCaption((c) => (c.turn === turn ? { turn, text: c.text + s } : { turn, text: s })))
      .then((source) => {
      if (cancelled) return;
      setVoice(source);
      dispatch(isLastLine(machine.turn) ? { type: "END" } : { type: "SPEECH_END" });
    });
    return () => {
      cancelled = true;
    };
  }, [machine.state, machine.turn]);

  // Barge-in: the candidate started talking over the interviewer.
  useEffect(() => {
    if (machine.interrupted) avatarRef.current?.stop();
  }, [machine.interrupted]);

  // Thinking beat, then reply.
  useEffect(() => {
    if (machine.state !== "thinking") return;
    const id = setTimeout(() => dispatch({ type: "REPLY_READY" }), thinkingDelayMs());
    return () => clearTimeout(id);
  }, [machine.state]);

  // Stop the camera and mic once the interview is over.
  const { release } = media;
  useEffect(() => {
    if (machine.state === "ended") {
      avatarRef.current?.stop();
      release();
    }
  }, [machine.state, release]);

  const join = useCallback(async () => {
    // getUserMedia and AudioContext.resume both need this click (browser autoplay rules).
    await avatarRef.current?.audioContext()?.resume();
    const stream = await media.request();
    if (stream) {
      avatarRef.current?.listenTo(stream, (active) => dispatch({ type: active ? "USER_START" : "USER_STOP" }));
    }
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    dispatch({ type: "JOIN" });
  }, [media]);

  const leave = useCallback(() => dispatch({ type: "END" }), []);

  const inCall = machine.state !== "idle";
  const elapsed = startedAt ? now - startedAt : 0;

  return (
    <div className="flex w-full flex-col gap-3">
      <div
        className={cn(
          "relative aspect-video w-full overflow-hidden rounded-xl border",
          preset === "office"
            ? "bg-[#d8d2c6]"
            : "bg-[radial-gradient(ellipse_at_center,_#4b5563_0%,_#1f2937_70%)]",
        )}
      >
        <InterviewerAvatar
          ref={avatarRef}
          preset={preset}
          state={machine.state}
          onReady={() => setAvatarReady(true)}
          onProgress={setProgress}
          onError={setLoadError}
        />

        {/* Top bar: interviewer name, state, timer */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3">
          <div className="flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-xs text-white backdrop-blur">
            <span className={cn("size-2 rounded-full", STATE_DOT[machine.state], machine.state === "speaking" && "animate-pulse")} />
            <span className="font-medium">Maya · Interviewer</span>
            <span className="text-white/70">{STATE_LABEL[machine.state]}</span>
          </div>
          {inCall && (
            <div className="rounded-full bg-black/45 px-3 py-1 font-mono text-xs text-white backdrop-blur" aria-label="Call timer">
              {formatDuration(elapsed)}
            </div>
          )}
        </div>

        {/* Self view */}
        {inCall && machine.state !== "ended" && (
          <SelfView
            stream={media.stream}
            camOn={media.camOn}
            speaking={machine.userSpeaking}
            className="absolute right-3 bottom-16 aspect-[4/3] w-36 sm:w-48"
          />
        )}

        {/* Captions */}
        {captionsOn && caption.turn === machine.turn && caption.text && machine.state === "speaking" && (
          <div className="absolute inset-x-[12%] bottom-16 rounded-md bg-black/65 px-3 py-2 text-center text-sm text-white">
            {caption.text}
          </div>
        )}

        {/* Overlays: loading, error, pre-join, ended */}
        {!avatarReady && !loadError && (
          <div className="absolute inset-0 grid place-items-center bg-black/20 text-sm text-white">
            Getting the room ready… {progress > 0 && `${progress}%`}
          </div>
        )}
        {loadError && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 p-6 text-center text-sm text-white">
            Couldn&apos;t load the interviewer: {loadError}
          </div>
        )}
        {avatarReady && machine.state === "idle" && (
          <div className="absolute inset-0 grid place-items-center bg-black/35 backdrop-blur-[2px]">
            <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl bg-background/95 p-6 text-center shadow-xl">
              <div className="text-lg font-semibold">Ready to join?</div>
              <p className="text-sm text-muted-foreground">
                Maya will ask {DEMO_SCRIPT.length - 1} questions. Answer out loud; she waits until you finish. Headphones
                work best.
              </p>
              <Button size="lg" onClick={join}>
                Join interview
              </Button>
              <p className="text-xs text-muted-foreground">Your camera stays on this device. Nothing is recorded.</p>
            </div>
          </div>
        )}
        {machine.state === "ended" && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 backdrop-blur-sm">
            <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl bg-background/95 p-6 text-center shadow-xl">
              <div className="text-lg font-semibold">Thanks for interviewing</div>
              <p className="text-sm text-muted-foreground">
                You talked for {formatDuration(elapsed)}. Scored reports arrive in week 6 of the build.
              </p>
              <Link href="/" className={buttonVariants({ variant: "outline" })}>
                Back to home
              </Link>
            </div>
          </div>
        )}

        {/* Call controls */}
        {inCall && machine.state !== "ended" && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 p-3">
            <ControlButton label={media.micOn ? "Mute" : "Unmute"} active={media.micOn} onClick={media.toggleMic}>
              {media.micOn ? <Mic /> : <MicOff />}
            </ControlButton>
            <ControlButton label={media.camOn ? "Turn camera off" : "Turn camera on"} active={media.camOn} onClick={media.toggleCam}>
              {media.camOn ? <Video /> : <VideoOff />}
            </ControlButton>
            <ControlButton label={captionsOn ? "Hide captions" : "Show captions"} active={captionsOn} onClick={() => setCaptionsOn((c) => !c)}>
              {captionsOn ? <Captions /> : <CaptionsOff />}
            </ControlButton>
            <Button variant="destructive" className="h-10 rounded-full px-5" onClick={leave}>
              <PhoneOff /> Leave
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Room:</span>
        <Button size="sm" variant={preset === "office" ? "default" : "outline"} onClick={() => setPreset("office")}>
          <Building2 /> Office
        </Button>
        <Button size="sm" variant={preset === "call" ? "default" : "outline"} onClick={() => setPreset("call")}>
          <Monitor /> Video call
        </Button>
        {voice && (
          <Badge variant="secondary" className="ml-auto">
            {voice === "kokoro" ? "Voice: Kokoro (voice service)" : "Voice: browser, approximate lip-sync"}
          </Badge>
        )}
        {media.status === "denied" && (
          <Badge variant="outline">Camera and mic blocked: Maya can&apos;t hear you, so use the Leave button to finish.</Badge>
        )}
      </div>
    </div>
  );
}

function ControlButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid size-10 place-items-center rounded-full text-white backdrop-blur transition-colors [&_svg]:size-5",
        active ? "bg-neutral-700/80 hover:bg-neutral-600/80" : "bg-red-600 hover:bg-red-500",
      )}
    >
      {children}
    </button>
  );
}
