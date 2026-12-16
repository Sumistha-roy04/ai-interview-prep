"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { Captions, CaptionsOff, Mic, MicOff, PhoneOff, Video, VideoOff, Monitor, Building2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useLocalMedia } from "@/lib/media/use-local-media";
import { initialMachine, interviewReducer, thinkingDelayMs, type InterviewerState } from "@/lib/interview/state-machine";
import { isLastLine, lineForTurn } from "@/lib/interview/demo-script";
import { formatDuration } from "@/lib/interview/format";
import { InterviewerAvatar, type InterviewerAvatarHandle, type ScenePreset, type VoiceSource } from "./InterviewerAvatar";
import { SelfView } from "./SelfView";
import { LiveSession } from "@/lib/voice/live-session";
import { medianLatencyMs, type ServerMessage, type TurnMetrics } from "@/lib/voice/protocol";

type Mode = "live" | "scripted";
type TranscriptLine = { who: "Maya" | "You"; text: string };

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
  const [mode, setMode] = useState<Mode | null>(null);
  const [joining, setJoining] = useState(false);
  const [localVoice, setLocalVoice] = useState(false);
  const [userCaption, setUserCaption] = useState("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [metrics, setMetrics] = useState<TurnMetrics[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const liveRef = useRef<LiveSession | null>(null);
  const replyDoneRef = useRef(true);
  const endAfterPlaybackRef = useRef(false);
  const mayaLineOpenRef = useRef(false);

  // Call timer
  useEffect(() => {
    if (!startedAt || machine.state === "ended") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [startedAt, machine.state]);

  // Speak the line for the current turn whenever the machine enters "speaking".
  useEffect(() => {
    if (mode !== "scripted" || machine.state !== "speaking") return;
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
  }, [mode, machine.state, machine.turn]);

  // Barge-in: the candidate started talking over the interviewer.
  useEffect(() => {
    if (machine.interrupted) avatarRef.current?.stop();
  }, [machine.interrupted]);

  // Scripted mode: a thinking beat, then the next line. (Live mode waits for the server's first sentence.)
  useEffect(() => {
    if (mode !== "scripted" || machine.state !== "thinking") return;
    const id = setTimeout(() => dispatch({ type: "REPLY_READY" }), thinkingDelayMs());
    return () => clearTimeout(id);
  }, [mode, machine.state]);

  // Live mode: when the reply is complete and its audio has finished playing, hand the turn back.
  useEffect(() => {
    if (mode !== "live" || machine.state !== "speaking") return;
    const id = setInterval(() => {
      if (replyDoneRef.current && avatarRef.current?.isIdle()) {
        liveRef.current?.playbackDone();
        dispatch(endAfterPlaybackRef.current ? { type: "END" } : { type: "SPEECH_END" });
      }
    }, 150);
    return () => clearInterval(id);
  }, [mode, machine.state]);

  // Stop the camera and mic once the interview is over.
  const { release } = media;
  useEffect(() => {
    if (machine.state === "ended") {
      avatarRef.current?.stop();
      liveRef.current?.close();
      liveRef.current = null;
      release();
    }
  }, [machine.state, release]);

  const onServerMessage = useCallback((msg: ServerMessage) => {
    switch (msg.type) {
      case "speech":
        replyDoneRef.current = false;
        setVoice("kokoro");
        avatarRef.current?.enqueue(msg, (s) => setCaption((c) => ({ turn: msg.seq, text: (c.turn === msg.seq ? c.text : "") + s })));
        {
          const merge = mayaLineOpenRef.current;
          mayaLineOpenRef.current = true;
          setTranscript((t) =>
            merge && t.at(-1)?.who === "Maya"
              ? [...t.slice(0, -1), { who: "Maya", text: `${t.at(-1)!.text} ${msg.text}` }]
              : [...t, { who: "Maya", text: msg.text }],
          );
        }
        dispatch({ type: "REPLY_READY" });
        break;
      case "reply_done":
        replyDoneRef.current = true;
        mayaLineOpenRef.current = false; // the next reply starts a new transcript line
        break;
      case "user_start":
        dispatch({ type: "USER_START" });
        break;
      case "transcript":
        setUserCaption(msg.text);
        break;
      case "turn_end":
        setUserCaption("");
        setTranscript((t) => [...t, { who: "You", text: msg.text }]);
        dispatch({ type: "USER_STOP" });
        break;
      case "interrupt":
        avatarRef.current?.stop();
        replyDoneRef.current = true;
        mayaLineOpenRef.current = false;
        break;
      case "metrics":
        setMetrics((m) => [...m, msg]);
        break;
      case "end":
        endAfterPlaybackRef.current = true;
        break;
      case "error":
        setNotice(msg.message);
        break;
    }
  }, []);

  const join = useCallback(async () => {
    setJoining(true);
    // getUserMedia and AudioContext.resume both need this click (browser autoplay rules).
    const ctx = avatarRef.current?.audioContext();
    await ctx?.resume();
    const stream = await media.request();

    // Live interview if the voice service has its Deepgram + Groq keys and we have a mic; otherwise the scripted demo.
    let live = false;
    if (stream && ctx) {
      const session = new LiveSession(onServerMessage, () => {
        if (liveRef.current) setNotice("Lost the connection to the interviewer.");
      });
      replyDoneRef.current = false;
      live = await session.connect();
      if (live) {
        liveRef.current = session;
        await session.streamMic(ctx, stream);
      }
    }
    setMode(live ? "live" : "scripted");
    if (stream) {
      avatarRef.current?.listenTo(stream, (active) => {
        setLocalVoice(active);
        // In live mode the server's speech recognition decides turns; locally we only nod.
        if (!live) dispatch({ type: active ? "USER_START" : "USER_STOP" });
      });
    }
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    setJoining(false);
    dispatch({ type: "JOIN" });
  }, [media, onServerMessage]);

  const leave = useCallback(() => dispatch({ type: "END" }), []);

  const inCall = machine.state !== "idle";
  const elapsed = startedAt ? now - startedAt : 0;
  const median = medianLatencyMs(metrics);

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
            speaking={machine.userSpeaking || localVoice}
            className="absolute right-3 bottom-16 aspect-[4/3] w-36 sm:w-48"
          />
        )}

        {/* Captions */}
        {captionsOn && caption.turn === machine.turn && caption.text && machine.state === "speaking" && (
          <div className="absolute inset-x-[12%] bottom-16 rounded-md bg-black/65 px-3 py-2 text-center text-sm text-white">
            {caption.text}
          </div>
        )}

        {captionsOn && userCaption && mode === "live" && machine.state !== "speaking" && (
          <div className="absolute inset-x-[12%] bottom-16 rounded-md bg-black/50 px-3 py-2 text-center text-sm text-white/90 italic">
            {userCaption}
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
                A short behavioral interview by voice. Answer out loud; Maya waits until you finish and follows up on
                what you say. Headphones work best.
              </p>
              <Button size="lg" onClick={join} disabled={joining}>
                {joining ? "Connecting…" : "Join interview"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Your camera stays on this device. Your voice is sent to the speech service only while you&apos;re in the
                call. Nothing is recorded.
              </p>
            </div>
          </div>
        )}
        {machine.state === "ended" && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 backdrop-blur-sm">
            <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl bg-background/95 p-6 text-center shadow-xl">
              <div className="text-lg font-semibold">Thanks for interviewing</div>
              <p className="text-sm text-muted-foreground">
                The interview lasted {formatDuration(elapsed)}
                {median !== null && <>; Maya replied in {(median / 1000).toFixed(1)} s on average</>}. Scored reports
                arrive in week 6 of the build.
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
        {mode && (
          <Badge variant={mode === "live" ? "default" : "outline"} className="ml-auto">
            {mode === "live" ? "Live interview" : "Scripted demo (voice service offline or no keys)"}
          </Badge>
        )}
        {median !== null && <Badge variant="outline">Reply latency (median): {(median / 1000).toFixed(2)} s</Badge>}
        {voice && (
          <Badge variant="secondary">
            {voice === "kokoro" ? "Voice: Kokoro (voice service)" : "Voice: browser, approximate lip-sync"}
          </Badge>
        )}
        {notice && <Badge variant="outline">{notice}</Badge>}
        {media.status === "denied" && (
          <Badge variant="outline">Camera and mic blocked: Maya can&apos;t hear you, so use the Leave button to finish.</Badge>
        )}
      </div>
      {mode === "live" && transcript.length > 0 && (
        <details className="rounded-lg border p-3 text-sm" open>
          <summary className="cursor-pointer font-medium">Transcript</summary>
          <ol className="mt-2 flex max-h-64 flex-col gap-1.5 overflow-y-auto">
            {transcript.map((l, i) => (
              <li key={i}>
                <span className={cn("font-medium", l.who === "Maya" ? "text-sky-600" : "text-emerald-600")}>{l.who}:</span>{" "}
                {l.text}
              </li>
            ))}
          </ol>
        </details>
      )}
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
