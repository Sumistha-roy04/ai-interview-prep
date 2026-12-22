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
import { avatarUrlFor } from "./interviewer-cast";
import { LiveSession } from "@/lib/voice/live-session";
import { COMPANY_MODES, DEFAULT_CONFIG, ROUNDS, interviewerFor, type InterviewConfig } from "@/lib/interview/modes";
import { InterviewRecorder, type SaveStatus } from "@/lib/interview/recorder";
import { medianLatencyMs, type ServerMessage, type TurnMetrics } from "@/lib/voice/protocol";

type Mode = "live" | "scripted";
type TranscriptLine = { who: "ai" | "you"; text: string };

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

export function InterviewRoom({ initialConfig = DEFAULT_CONFIG }: { initialConfig?: InterviewConfig } = {}) {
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
  const [config, setConfig] = useState<InterviewConfig>(initialConfig);
  const [totalMinutes, setTotalMinutes] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const typingStartRef = useRef<number | null>(null); // a typed answer "starts" at its first keystroke
  const askedIdsRef = useRef<string[]>([]); // main questions actually asked (adaptive plans can swap them)
  const aiQuestionRef = useRef<string | null>(null);
  const [interviewer, setInterviewer] = useState("Maya");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("off");
  const recorderRef = useRef<InterviewRecorder | null>(null);
  const questionIdsRef = useRef<string[]>([]);
  const aiReplyRef = useRef<{ text: string; startedAt: number } | null>(null);
  const userStartRef = useRef<number | null>(null);

  // Call timer
  useEffect(() => {
    if (!startedAt || machine.state === "ended") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [startedAt, machine.state]);

  // Speak the line for the current turn whenever the machine enters "speaking".
  useEffect(() => {
    if (mode !== "scripted" || machine.state !== "speaking") return;
    const line = lineForTurn(machine.turn, undefined, interviewer);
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
  }, [mode, machine.state, machine.turn, interviewer]);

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
      const r = recorderRef.current;
      if (r && aiReplyRef.current) r.add("ai", aiReplyRef.current.text, aiReplyRef.current.startedAt, aiQuestionRef.current);
      aiReplyRef.current = null;
      r?.end(askedIdsRef.current.length ? askedIdsRef.current : questionIdsRef.current);
      liveRef.current?.close();
      liveRef.current = null;
      release();
    }
  }, [machine.state, release]);

  const onServerMessage = useCallback((msg: ServerMessage) => {
    switch (msg.type) {
      case "ready":
        if (msg.interviewer) setInterviewer(msg.interviewer);
        questionIdsRef.current = msg.questions ?? [];
        if (msg.minutes) setTotalMinutes(msg.minutes);
        break;
      case "speech":
        replyDoneRef.current = false;
        if (msg.question_id) {
          aiQuestionRef.current = msg.question_id;
          if (!askedIdsRef.current.includes(msg.question_id)) askedIdsRef.current.push(msg.question_id);
        }
        aiReplyRef.current = aiReplyRef.current
          ? { ...aiReplyRef.current, text: `${aiReplyRef.current.text} ${msg.text}` }
          : { text: msg.text, startedAt: Date.now() };
        setVoice("kokoro");
        avatarRef.current?.enqueue(msg, (s) => setCaption((c) => ({ turn: msg.seq, text: (c.turn === msg.seq ? c.text : "") + s })));
        {
          const merge = mayaLineOpenRef.current;
          mayaLineOpenRef.current = true;
          setTranscript((t) =>
            merge && t.at(-1)?.who === "ai"
              ? [...t.slice(0, -1), { who: "ai", text: `${t.at(-1)!.text} ${msg.text}` }]
              : [...t, { who: "ai", text: msg.text }],
          );
        }
        dispatch({ type: "REPLY_READY" });
        break;
      case "reply_done":
        replyDoneRef.current = true;
        if (aiReplyRef.current) recorderRef.current?.add("ai", aiReplyRef.current.text, aiReplyRef.current.startedAt, aiQuestionRef.current);
        aiReplyRef.current = null;
        mayaLineOpenRef.current = false; // the next reply starts a new transcript line
        break;
      case "user_start":
        userStartRef.current ??= Date.now(); // a typed answer already set its first-keystroke time
        dispatch({ type: "USER_START" });
        break;
      case "transcript":
        setUserCaption(msg.text);
        break;
      case "turn_end":
        setUserCaption("");
        setTranscript((t) => [...t, { who: "you", text: msg.text }]);
        recorderRef.current?.add("user", msg.text, userStartRef.current ?? Date.now(), msg.question_id);
        userStartRef.current = null;
        dispatch({ type: "USER_STOP" });
        break;
      case "interrupt":
        avatarRef.current?.stop();
        // Save only what the interviewer got to say before being interrupted (best effort: the whole queued reply).
        if (aiReplyRef.current) recorderRef.current?.add("ai", aiReplyRef.current.text, aiReplyRef.current.startedAt, aiQuestionRef.current);
        aiReplyRef.current = null;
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
    setInterviewer(interviewerFor(config.company));
    // getUserMedia and AudioContext.resume both need this click (browser autoplay rules).
    const ctx = avatarRef.current?.audioContext();
    await ctx?.resume();
    const stream = await media.request();

    // Live interview if the voice service has its Deepgram + Groq keys and we have a mic; otherwise the scripted demo.
    let live = false;
    if (stream && ctx) {
      const session = new LiveSession(config, onServerMessage, () => {
        if (liveRef.current) setNotice("Lost the connection to the interviewer.");
      });
      replyDoneRef.current = false;
      live = await session.connect();
      if (live) {
        liveRef.current = session;
        await session.streamMic(stream);
        const recorder = new InterviewRecorder(setSaveStatus);
        recorderRef.current = recorder;
        void recorder.start(config);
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
  }, [media, onServerMessage, config]);

  const leave = useCallback(() => dispatch({ type: "END" }), []);

  /** Typed answers (live mode): the alternative to speaking, sent as one whole turn. */
  const sendTextAnswer = useCallback((text: string) => {
    const session = liveRef.current;
    if (!session || !text.trim()) return false;
    userStartRef.current = typingStartRef.current ?? Date.now();
    typingStartRef.current = null;
    session.sendText(text);
    return true;
  }, []);

  const inCall = machine.state !== "idle";
  const elapsed = startedAt ? now - startedAt : 0;
  const totalMs = totalMinutes ? totalMinutes * 60_000 : null;
  const remainingMs = totalMs !== null ? Math.max(0, totalMs - elapsed) : null;
  const median = medianLatencyMs(metrics);

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border">
        <InterviewerAvatar
          ref={avatarRef}
          avatarUrl={avatarUrlFor(config.company)}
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
            <span className="font-medium">{machine.state === "idle" ? interviewerFor(config.company) : interviewer} · Interviewer</span>
            <span className="text-white/70">{STATE_LABEL[machine.state]}</span>
          </div>
          {inCall && (
            <div
              className={cn(
                "rounded-full bg-black/45 px-3 py-1 font-mono text-xs text-white backdrop-blur",
                remainingMs !== null && remainingMs < 60_000 && machine.state !== "ended" && "bg-red-600/80",
              )}
              aria-label={remainingMs !== null ? "Time left" : "Call timer"}
            >
              {remainingMs !== null ? `${formatDuration(remainingMs)} left` : formatDuration(elapsed)}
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
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl bg-background/95 p-5 text-center shadow-xl">
              <div className="text-lg font-semibold">Set up your interview</div>
              <InterviewSetup config={config} onChange={setConfig} disabled={joining} />
              <Button size="lg" onClick={join} disabled={joining}>
                {joining ? "Connecting…" : "Join interview"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Answer out loud; {interviewerFor(config.company)} waits until you finish. Headphones work best. Your
                camera stays on this device; only the text transcript is saved, and only when saving is set up.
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
                {median !== null && <>; {interviewer} replied in {(median / 1000).toFixed(1)} s on average</>}. Scored reports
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

      {mode === "live" && inCall && machine.state !== "ended" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (sendTextAnswer(typed)) setTyped("");
          }}
        >
          <input
            value={typed}
            onChange={(e) => {
              if (!typed && e.target.value) typingStartRef.current = Date.now();
              setTyped(e.target.value);
            }}
            placeholder="Prefer typing? Write your answer and press Enter"
            aria-label="Type your answer"
            className="h-9 flex-1 rounded-md border bg-background px-3 text-sm"
            maxLength={4000}
          />
          <Button type="submit" size="sm" disabled={!typed.trim()}>
            Send
          </Button>
        </form>
      )}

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
        {mode === "live" && (
          <Badge variant="outline">
            {saveStatus === "off"
              ? "Transcript not saved (database not set up)"
              : saveStatus === "error"
                ? "Saving failed, retrying"
                : saveStatus === "saving"
                  ? "Saving…"
                  : "Transcript saved"}
          </Badge>
        )}
        {notice && <Badge variant="outline">{notice}</Badge>}
        {media.status === "denied" && (
          <Badge variant="outline">Camera and mic blocked: {interviewer} can&apos;t hear you, so use the Leave button to finish.</Badge>
        )}
      </div>
      {mode === "live" && transcript.length > 0 && (
        <details className="rounded-lg border p-3 text-sm" open>
          <summary className="cursor-pointer font-medium">Transcript</summary>
          <ol className="mt-2 flex max-h-64 flex-col gap-1.5 overflow-y-auto">
            {transcript.map((l, i) => (
              <li key={i}>
                <span className={cn("font-medium", l.who === "ai" ? "text-sky-600" : "text-emerald-600")}>
                  {l.who === "ai" ? interviewer : "You"}:
                </span>{" "}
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

function InterviewSetup({
  config,
  onChange,
  disabled,
}: {
  config: InterviewConfig;
  onChange: (c: InterviewConfig) => void;
  disabled: boolean;
}) {
  const company = COMPANY_MODES.find((c) => c.id === config.company)!;
  const round = ROUNDS.find((r) => r.id === config.round)!;
  return (
    <div className="flex w-full flex-col gap-3 text-left">
      <fieldset className="flex flex-col gap-1.5" disabled={disabled}>
        <legend className="mb-1 text-xs font-medium text-muted-foreground">Company</legend>
        <div className="flex flex-wrap gap-1.5">
          {COMPANY_MODES.map((c) => (
            <Button
              key={c.id}
              type="button"
              size="sm"
              variant={config.company === c.id ? "default" : "outline"}
              aria-pressed={config.company === c.id}
              onClick={() => onChange({ ...config, company: c.id })}
            >
              {c.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {company.interviewer}: {company.blurb}
        </p>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Round
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm text-foreground"
            value={config.round}
            disabled={disabled}
            onChange={(e) => onChange({ ...config, round: e.target.value as InterviewConfig["round"] })}
          >
            {ROUNDS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Difficulty
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm text-foreground"
            value={config.difficulty}
            disabled={disabled}
            onChange={(e) => onChange({ ...config, difficulty: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {["", "Warm-up", "Easy", "Medium", "Hard", "Very hard"][d]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">{round.blurb}. About 10 minutes.</p>
    </div>
  );
}
