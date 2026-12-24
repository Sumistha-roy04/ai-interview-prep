"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { SendHorizontal, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { useLocalMedia } from "@/lib/media/use-local-media";
import { initialMachine, interviewReducer, thinkingDelayMs, type InterviewerState } from "@/lib/interview/state-machine";
import { demoScript, isLastLine, lineForTurn } from "@/lib/interview/demo-script";
import { langOf } from "@/lib/speech/hindi";
import { InterviewerAvatar, type InterviewerAvatarHandle, type ScenePreset, type VoiceSource } from "./InterviewerAvatar";
import { SelfView } from "./SelfView";
import { CallBar } from "./CallBar";
import { Whiteboard, type WhiteboardHandle } from "@/components/board/Whiteboard";
import { CodingWorkspace } from "@/components/coding/CodingWorkspace";
import { readBoard, type Drawn } from "@/lib/board/read-board";
import { isBlank, parseElements, type BoardSnapshot } from "@/lib/board/types";
import { BrowserRunner } from "@/lib/coding/browser-runner";
import { runLine, type CodeLanguage, type CodeSnapshot, type CodingProblem, type RunResult } from "@/lib/coding/types";
import { EndScreen } from "./EndScreen";
import { SetupPanel } from "./SetupPanel";
import { TranscriptPanel, type TranscriptLine } from "./TranscriptPanel";
import { avatarUrlFor } from "./interviewer-cast";
import { BodyTracker } from "@/lib/body/tracker";
import { CallRecording, type Clip } from "@/lib/replay/call-recording";
import { LiveSession } from "@/lib/voice/live-session";
import { COMPANY_MODES, DEFAULT_CONFIG, interviewerFor, type InterviewConfig } from "@/lib/interview/modes";
import { requestResumePlan } from "@/lib/resume/client";
import { InterviewRecorder, type SaveStatus } from "@/lib/interview/recorder";
import { voiceReport, type TurnSpeech } from "@/lib/voice/delivery";
import { ToneMeter } from "@/lib/voice/tone";
import { medianLatencyMs, type ServerMessage, type TurnMetrics } from "@/lib/voice/protocol";

type Mode = "live" | "scripted";
const BOARD_SYNC_MS = 700;

const STATE_LABEL: Record<InterviewerState, string> = {
  idle: "Waiting",
  speaking: "Speaking",
  listening: "Listening",
  thinking: "Thinking",
  ended: "Interview ended",
};

const SAVE_LABEL: Record<SaveStatus, string> = {
  off: "Not saved (database not set up)",
  saving: "Saving…",
  saved: "Saved",
  error: "Saving failed, retrying",
};

/** "Interview again" starts a new run with the same starting choices. */
export function InterviewRoom({ initialConfig = DEFAULT_CONFIG, canRecord = false }: { initialConfig?: InterviewConfig; canRecord?: boolean } = {}) {
  const [run, setRun] = useState(0);
  const [record, setRecord] = useState(false); // off until asked for: it's a video of someone's face
  return (
    <Room
      key={run}
      initialConfig={initialConfig}
      canRecord={canRecord}
      record={record}
      onRecord={setRecord}
      onRestart={() => setRun((n) => n + 1)}
    />
  );
}

function Room({
  initialConfig,
  canRecord,
  record,
  onRecord,
  onRestart,
}: {
  initialConfig: InterviewConfig;
  canRecord: boolean;
  record: boolean;
  onRecord: (on: boolean) => void;
  onRestart: () => void;
}) {
  const avatarRef = useRef<InterviewerAvatarHandle>(null);
  const [machine, dispatch] = useReducer(interviewReducer, initialMachine);
  const media = useLocalMedia({ cameraOptional: true });
  const [preset, setPreset] = useState<ScenePreset>("office");
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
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
  const refusedRef = useRef<string | null>(null); // why the voice service turned this interview down
  const questionIdsRef = useRef<string[]>([]);
  const [recorder, setRecorder] = useState<InterviewRecorder | null>(null); // same object, for the end screen
  const unfinishedRef = useRef({ done: "", latest: "" }); // what the candidate has said since their last full turn
  const aiReplyRef = useRef<{ text: string; startedAt: number } | null>(null);
  const userStartRef = useRef<number | null>(null);
  // Coding rounds: the shared editor.
  const [problem, setProblem] = useState<CodingProblem | null>(null);
  const [run, setRun] = useState<{ id: number; result: RunResult } | null>(null);
  const [running, setRunning] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const codeRef = useRef<{ language: CodeLanguage; code: string } | null>(null);
  const ranRef = useRef<{ language: CodeLanguage; code: string } | null>(null);
  const runnerRef = useRef<BrowserRunner | null>(null);
  const savedCodeRef = useRef(""); // the code in the last saved snapshot, so unchanged code isn't stored again
  const hintRef = useRef<CodeSnapshot["hint"]>(undefined); // goes with the interviewer line that gives it
  // System design rounds: the shared whiteboard.
  const [design, setDesign] = useState<{ questionId: string; prompt: string } | null>(null);
  const boardRef = useRef<WhiteboardHandle>(null);
  const drawnRef = useRef<readonly Drawn[] | null>(null); // null until the board opens
  const savedBoardRef = useRef(""); // the last board saved with a turn, so an unchanged one isn't stored again
  const boardSeenRef = useRef("");
  const trackerRef = useRef<BodyTracker | null>(null); // eye contact, posture and smile, from the webcam
  const [outOfView, setOutOfView] = useState(false);
  const toneRef = useRef<ToneMeter | null>(null);
  const spokenRef = useRef<TurnSpeech[]>([]); // pauses in each spoken turn
  const recordingRef = useRef<CallRecording | null>(null);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<Promise<Clip | null> | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveAiReply = useCallback(() => {
    const reply = aiReplyRef.current;
    aiReplyRef.current = null;
    if (!reply) return;
    const hint = hintRef.current;
    hintRef.current = undefined;
    const work = hint && codeRef.current ? { code: { ...codeRef.current, hint } } : undefined;
    recorderRef.current?.add("ai", reply.text, reply.startedAt, aiQuestionRef.current, work);
  }, []);

  useEffect(
    () => () => {
      runnerRef.current?.dispose();
      trackerRef.current?.dispose();
      toneRef.current?.stop();
      void recordingRef.current?.stop();
    },
    [],
  );

  const workOpen = problem !== null || design !== null; // the editor or the whiteboard is on screen
  const handsBusy = workOpen || typed !== "";
  useEffect(() => trackerRef.current?.setBusy(handsBusy), [handsBusy]);

  useEffect(() => toneRef.current?.setListening(machine.state === "listening"), [machine.state]);

  // Call timer
  useEffect(() => {
    if (!startedAt || machine.state === "ended") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [startedAt, machine.state]);

  // Speak the line for the current turn whenever the machine enters "speaking".
  useEffect(() => {
    if (mode !== "scripted" || machine.state !== "speaking") return;
    const line = lineForTurn(machine.turn, demoScript(config.language), interviewer);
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
  }, [mode, machine.state, machine.turn, interviewer, config.language]);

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
      if (recordingRef.current) setClip(recordingRef.current.stop());
      recordingRef.current = null;
      const r = recorderRef.current;
      const body = trackerRef.current?.stop() ?? null;
      trackerRef.current = null;
      const voice = voiceReport(spokenRef.current, toneRef.current?.stop() ?? null);
      toneRef.current = null;
      saveAiReply();
      // Leaving mid-answer: keep the unfinished answer, so the analysis covers it too.
      const { done, latest } = unfinishedRef.current;
      const unfinished = `${done} ${latest}`.trim();
      unfinishedRef.current = { done: "", latest: "" };
      if (r && unfinished.split(/\s+/).length >= 3) {
        r.add("user", unfinished, userStartRef.current ?? Date.now(), aiQuestionRef.current);
      }
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      runnerRef.current?.dispose();
      if (r && codeRef.current) r.add("user", "Final code.", Date.now(), aiQuestionRef.current, { code: { ...codeRef.current, event: "final" } });
      if (r && drawnRef.current) r.add("user", "Final whiteboard.", Date.now(), aiQuestionRef.current, { board: finalBoard(drawnRef.current, boardSeenRef.current) });
      r?.end(askedIdsRef.current.length ? askedIdsRef.current : questionIdsRef.current, body, voice);
      liveRef.current?.close();
      liveRef.current = null;
      release();
    }
  }, [machine.state, release, saveAiReply]);

  const onServerMessage = useCallback((msg: ServerMessage) => {
    switch (msg.type) {
      case "ready":
        if (msg.interviewer) setInterviewer(msg.interviewer);
        if (!msg.live) refusedRef.current = msg.reason ?? null;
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
              ? [...t.slice(0, -1), { ...t.at(-1)!, text: `${t.at(-1)!.text} ${msg.text}` }]
              : [...t, { who: "ai", text: msg.text, cutIn: msg.interjection }],
          );
        }
        dispatch({ type: "REPLY_READY" });
        break;
      case "reply_done":
        replyDoneRef.current = true;
        saveAiReply();
        mayaLineOpenRef.current = false; // the next reply starts a new transcript line
        break;
      case "user_start":
        userStartRef.current ??= Date.now(); // a typed answer already set its first-keystroke time
        dispatch({ type: "USER_START" });
        break;
      case "transcript":
        setUserCaption(msg.text);
        unfinishedRef.current = msg.final
          ? { done: `${unfinishedRef.current.done} ${msg.text}`, latest: "" }
          : { ...unfinishedRef.current, latest: msg.text };
        break;
      case "turn_end":
        setUserCaption("");
        setCaption({ turn: 0, text: "" }); // live captions go by sentence, so the last reply's would show again
        unfinishedRef.current = { done: "", latest: "" };
        setTranscript((t) => [...t, { who: "you", text: msg.text, cutIn: msg.cut_in }]);
        if (msg.speech) spokenRef.current.push(msg.speech);
        {
          const code = codeRef.current && codeRef.current.code !== savedCodeRef.current ? codeRef.current : undefined;
          if (code) savedCodeRef.current = code.code;
          const board = drawnRef.current ? readBoard(drawnRef.current) : undefined;
          const drawn = board && !isBlank(board) ? JSON.stringify(board) : "";
          const changed = drawn !== savedBoardRef.current;
          savedBoardRef.current = drawn;
          recorderRef.current?.add("user", msg.text, userStartRef.current ?? Date.now(), msg.question_id, {
            ...(code ? { code } : {}),
            ...(board && changed ? { board } : {}),
          });
        }
        userStartRef.current = null;
        dispatch({ type: msg.hold ? "USER_PAUSE" : "USER_STOP" });
        break;
      case "problem":
        aiQuestionRef.current = msg.question_id;
        codeRef.current = null;
        savedCodeRef.current = "";
        setRun(null);
        setHintsUsed(0);
        setProblem(msg);
        runnerRef.current ??= new BrowserRunner();
        break;
      case "board":
        aiQuestionRef.current = msg.question_id;
        drawnRef.current = [];
        savedBoardRef.current = "";
        setDesign({ questionId: msg.question_id, prompt: msg.prompt });
        break;
      case "board_picture": {
        const picture = boardRef.current?.picture() ?? Promise.resolve(null);
        void picture.catch(() => null).then((image) => liveRef.current?.sendBoardPicture(msg.id, image));
        break;
      }
      case "board_seen":
        boardSeenRef.current = msg.text;
        break;
      case "run_local":
        runnerRef.current ??= new BrowserRunner();
        void runnerRef.current.run(msg.language, msg.source).then((output) => liveRef.current?.sendRunOutput(msg.id, output));
        break;
      case "hint":
        hintRef.current = { level: msg.level, total: msg.total };
        setHintsUsed(msg.level);
        break;
      case "run_result":
        setRunning(false);
        setRun((r) => ({ id: (r?.id ?? 0) + 1, result: msg }));
        if (msg.status !== "unavailable" && ranRef.current) {
          const snapshot: CodeSnapshot = { ...ranRef.current, event: "run", tests: { passed: msg.passed, total: msg.total } };
          savedCodeRef.current = snapshot.code;
          const text = runLine(msg);
          recorderRef.current?.add("user", text, Date.now(), aiQuestionRef.current, { code: snapshot });
          setTranscript((t) => [...t, { who: "you", text, snapshot }]);
        }
        break;
      case "interrupt":
        avatarRef.current?.stop();
        // Save only what the interviewer got to say before being interrupted (best effort: the whole queued reply).
        saveAiReply();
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
  }, [saveAiReply]);

  const join = useCallback(async () => {
    setJoining(true);
    setInterviewer(interviewerFor(config.company));
    // getUserMedia and AudioContext.resume both need this click (browser autoplay rules).
    const ctx = avatarRef.current?.audioContext();
    await ctx?.resume();
    const stream = await media.request();

    // Live interview if the voice service has its Deepgram + Groq keys; otherwise the scripted demo. Without a mic,
    // answers are typed.
    let live = false;
    const resume = config.resume;
    let planId: string | undefined;
    if (resume) {
      // Questions from a resume are handed to the voice service first; the scripted demo can't stand in for them.
      const plan = await requestResumePlan(resume.id, resume.questionIds, config);
      if ("error" in plan) {
        setNotice(plan.error);
        setJoining(false);
        release();
        return;
      }
      planId = plan.planId;
    }
    if (ctx) {
      // Ready before the connection is: the greeting can arrive while the mic is still being set up.
      const recorder = new InterviewRecorder(setSaveStatus);
      recorderRef.current = recorder;
      const session = new LiveSession(config, onServerMessage, () => {
        if (liveRef.current) setNotice("Lost the connection to the interviewer.");
      }, planId);
      replyDoneRef.current = false;
      refusedRef.current = null;
      live = await session.connect();
      if (live) {
        liveRef.current = session;
        void recorder.start(config);
        setRecorder(recorder);
        if (stream) {
          await session.streamMic(stream);
          trackerRef.current = new BodyTracker(setOutOfView);
          trackerRef.current.start(stream);
          toneRef.current = new ToneMeter(stream, ctx);
        }
        if (stream && record && canRecord) {
          recordingRef.current = CallRecording.start(stream, avatarRef.current?.voiceOutput() ?? null, ctx);
          setRecording(recordingRef.current !== null);
        }
      } else {
        recorderRef.current = null;
      }
    }
    if (resume && !live) {
      setNotice(refusedRef.current ?? "The live interviewer isn't available right now, so this interview can't start. Try again in a minute.");
      setJoining(false);
      release();
      return;
    }
    // The demo looks like an interview, so say why it isn't one.
    setNotice(!live && refusedRef.current ? `${refusedRef.current} This is the scripted demo instead.` : null);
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
  }, [media, release, onServerMessage, config, record, canRecord]);

  const leave = useCallback(() => {
    avatarRef.current?.stop(); // now, because the end screen replaces the avatar
    dispatch({ type: "END" });
  }, []);

  /** Typed answers (live mode): the alternative to speaking, sent as one whole turn. */
  const sendTextAnswer = useCallback((text: string) => {
    const session = liveRef.current;
    if (!session || !text.trim()) return false;
    userStartRef.current = typingStartRef.current ?? Date.now();
    typingStartRef.current = null;
    session.sendText(text);
    return true;
  }, []);

  const onCode = useCallback((language: CodeLanguage, code: string) => {
    codeRef.current = { language, code };
    if (language === "python") runnerRef.current?.warmUp();
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => liveRef.current?.sendCode(language, code), 600);
  }, []);

  /** Sends what's on the board at most every BOARD_SYNC_MS, also while a long line is being drawn. */
  const onDraw = useCallback((elements: readonly Drawn[]) => {
    drawnRef.current = elements;
    syncTimerRef.current ??= setTimeout(() => {
      syncTimerRef.current = null;
      if (drawnRef.current) liveRef.current?.sendBoard(readBoard(drawnRef.current));
    }, BOARD_SYNC_MS);
  }, []);

  const runCode = useCallback(() => {
    const current = codeRef.current;
    if (!liveRef.current || !current) return;
    ranRef.current = current;
    setRunning(true);
    liveRef.current.runCode(current.language, current.code);
  }, []);

  const elapsed = startedAt ? now - startedAt : 0;
  const totalMs = totalMinutes ? totalMinutes * 60_000 : null;
  const remainingMs = totalMs !== null ? Math.max(0, totalMs - elapsed) : null;
  const median = medianLatencyMs(metrics);
  const avatarUrl = avatarUrlFor(config.company);
  const avatarReady = readyUrl === avatarUrl;
  const inCall = machine.state !== "idle";
  const name = inCall ? interviewer : interviewerFor(config.company);
  const companyLabel = COMPANY_MODES.find((c) => c.id === config.company)!.label;
  const aiCaption = machine.state === "speaking" && (mode === "live" || caption.turn === machine.turn) ? caption.text : "";
  const youCaption = mode === "live" && machine.state !== "speaking" ? userCaption : "";

  if (machine.state === "ended") {
    return <EndScreen interviewer={interviewer} elapsed={elapsed} recorder={recorder} clip={clip} signedIn={canRecord} onRestart={onRestart} />;
  }

  return (
    <div
      className={cn(
        "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]",
        workOpen && "lg:h-[calc(100dvh-7.5rem)] lg:min-h-[40rem] lg:grid-rows-[auto_minmax(0,1fr)]",
      )}
    >
      {/* Once the question is asked, the editor or the whiteboard takes the wide column and the interviewer moves to the side. */}
      {problem && (
        <CodingWorkspace
          key={problem.question_id}
          problem={problem}
          run={run}
          running={running}
          hintsUsed={hintsUsed}
          canAskHint={machine.state === "listening"}
          onCode={onCode}
          onRun={runCode}
          onHint={() => liveRef.current?.askForHint()}
          className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-full"
        />
      )}
      {design && (
        <Whiteboard
          key={design.questionId}
          ref={boardRef}
          prompt={design.prompt}
          onDraw={onDraw}
          className="order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-full"
        />
      )}
      <div className={cn("flex min-w-0 flex-col gap-3", workOpen && "order-1 lg:order-none lg:col-start-2 lg:row-start-1")}>
        {/* The stage stays 16:9: the backdrops are rendered for that shape. */}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-neutral-800 text-white shadow-elevate">
          <InterviewerAvatar
            ref={avatarRef}
            avatarUrl={avatarUrl}
            preset={preset}
            state={machine.state}
            stern={config.persona === "stress"}
            onReady={() => setReadyUrl(avatarUrl)}
            onProgress={setProgress}
            onError={setLoadError}
          />

          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 rounded-lg bg-[#0b1b1e]/75 px-2 py-1 text-xs backdrop-blur-sm sm:gap-2.5 sm:px-3 sm:py-1.5 sm:text-sm sm:top-4 sm:left-4">
            {inCall && <VoiceMeter state={machine.state} />}
            <span className="font-semibold">{name}</span>
            <span role="status" className="text-white/80">
              {inCall ? STATE_LABEL[machine.state] : companyLabel}
            </span>
          </div>

          {!inCall && (
            <button
              type="button"
              onClick={() => setPreset(preset === "office" ? "call" : "office")}
              className="absolute top-2.5 right-2.5 rounded-lg bg-[#0b1b1e]/75 px-3 py-1.5 text-xs font-medium outline-none backdrop-blur-sm hover:bg-[#0b1b1e] focus-visible:ring-[3px] focus-visible:ring-ring/60 sm:top-4 sm:right-4 sm:text-sm"
            >
              Switch to {preset === "office" ? "video call" : "office"}
            </button>
          )}

          {inCall && (
            <SelfView
              stream={media.stream}
              camOn={media.camOn}
              speaking={machine.userSpeaking || localVoice}
              hidden={outOfView}
              recording={recording}
              className={cn(
                "absolute top-2.5 right-2.5 aspect-[4/3] w-20 animate-fade sm:top-4 sm:right-4 sm:w-40 xl:w-48",
                workOpen && "lg:top-2.5 lg:right-2.5 lg:w-20 xl:w-20",
              )}
            />
          )}

          {captionsOn && (aiCaption || youCaption) && (
            <p
              lang={langOf(aiCaption || youCaption)}
              className={cn(
                "absolute inset-x-0 bottom-2.5 mx-auto w-fit max-w-[88%] rounded-lg bg-[#0b1b1e]/80 px-3 py-1.5 text-center text-xs text-pretty sm:bottom-5 sm:max-w-[70%] sm:px-4 sm:py-2 sm:text-base",
                !aiCaption && "text-white/85",
                workOpen && "lg:bottom-2 lg:max-w-[94%] lg:px-2.5 lg:py-1 lg:text-xs",
              )}
            >
              {!aiCaption && <span className="font-semibold">You: </span>}
              {aiCaption || youCaption}
            </p>
          )}

          {!avatarReady && !loadError && (
            <div role="status" className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-linear-to-t from-black/60 to-transparent p-4 pt-12 text-sm">
              {name} is on the way
              <div className="h-1 overflow-hidden rounded-full bg-white/25">
                <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          {loadError && (
            <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-[#0b1b1e]/85 p-6 text-center text-sm">
              <p>
                {name} couldn&apos;t be loaded. Check your connection and try again. ({loadError})
              </p>
              <Button onClick={() => window.location.reload()}>Reload</Button>
            </div>
          )}
        </div>

        {!inCall && <WhatToExpect name={name} stress={config.persona === "stress"} />}
        {inCall && (
          <CallBar
            elapsed={elapsed}
            remaining={remainingMs}
            micOn={media.micOn}
            camOn={media.camOn}
            captionsOn={captionsOn}
            onMic={media.toggleMic}
            onCam={media.toggleCam}
            onCaptions={() => setCaptionsOn((c) => !c)}
            onLeave={leave}
          />
        )}

        {notice && <Notice>{notice}</Notice>}
        {inCall && (media.status === "denied" || media.status === "unavailable") && (
          <Notice>
            {media.status === "denied" ? "Your camera and mic are blocked" : "No camera or mic was found"}, so {name} can&apos;t
            hear you. {mode === "live" && "You can type your answers instead. "}To talk, {media.status === "denied" ? "allow them in your browser's address bar" : "plug one in"}, then leave and join again.
          </Notice>
        )}
        {mode && (
          <details className="px-1 text-sm text-muted-foreground">
            <summary className="w-fit hover:text-foreground">
              {mode === "live" ? "Live interview" : "Scripted demo"}
              {mode === "live" && ` · ${SAVE_LABEL[saveStatus]}`}
            </summary>
            <dl className="mt-2 grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1">
              <dt>Room</dt>
              <dd>
                <button type="button" className="text-link underline-offset-4 hover:underline" onClick={() => setPreset(preset === "office" ? "call" : "office")}>
                  Switch to {preset === "office" ? "video call" : "office"}
                </button>
              </dd>
              {voice && (
                <>
                  <dt>Voice</dt>
                  <dd>{voice === "kokoro" ? "Kokoro (voice service)" : "Browser, approximate lip-sync"}</dd>
                </>
              )}
              {median !== null && (
                <>
                  <dt>Typical reply time</dt>
                  <dd>{(median / 1000).toFixed(2)} s</dd>
                </>
              )}
            </dl>
          </details>
        )}
      </div>

      {/* On wide screens the panel matches the stage's height and its transcript scrolls inside. */}
      <Card
        className={cn(
          "min-w-0",
          workOpen ? "order-3 lg:order-none lg:col-start-2 lg:row-start-2 lg:h-full lg:min-h-0" : "lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto",
        )}
      >
        <CardContent className={cn("flex flex-col", workOpen ? "lg:h-full lg:min-h-0" : inCall && "lg:h-[min(36rem,calc(100dvh-6rem))]")}>
          {inCall ? (
            <TranscriptPanel
              lines={transcript}
              interviewer={name}
              pending={youCaption}
              empty={
                mode === "scripted"
                  ? `This is a scripted demo, because the live interviewer isn't available. ${name} asks set questions and waits while you answer.`
                  : "What you both say will appear here."
              }
              footer={
                mode === "live" && (
                  <form
                    className="flex items-end gap-2 border-t pt-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (sendTextAnswer(typed)) setTyped("");
                    }}
                  >
                    <Textarea
                      value={typed}
                      onChange={(e) => {
                        if (!typed && e.target.value) typingStartRef.current = Date.now();
                        setTyped(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        // Enter sends, Shift+Enter adds a line.
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        }
                      }}
                      rows={2}
                      placeholder="Or type your answer"
                      aria-label="Type your answer"
                      className="min-h-0 resize-none"
                      maxLength={4000}
                    />
                    <Button type="submit" size="icon" aria-label="Send answer" title="Send answer" disabled={!typed.trim()}>
                      <SendHorizontal />
                    </Button>
                  </form>
                )
              }
            />
          ) : (
            <SetupPanel
              config={config}
              onChange={setConfig}
              canRecord={canRecord}
              record={record}
              onRecord={onRecord}
              joining={joining}
              ready={avatarReady}
              onJoin={join}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** The last snapshot: what's on the board, the drawing itself, and how the interviewer read it. */
function finalBoard(elements: readonly Drawn[], seen: string): BoardSnapshot {
  // A drawing too big to save is left out; what's on it is still analysed.
  const drawing = parseElements(elements);
  return { ...readBoard(elements), event: "final", ...(seen ? { seen } : {}), ...(drawing ? { elements: drawing } : {}) };
}

function WhatToExpect({ name, stress }: { name: string; stress: boolean }) {
  const facts = [
    ["It's a conversation", `${name} asks one question at a time and follows up on what you actually said.`],
    stress
      ? ["Expect pressure", `${name} will cut in often and doubt what you say. It's the format, not a verdict on you.`]
      : ["Expect interruptions", "If you drift off track, you'll be stopped with a redirect or a hint."],
    ["You can cut in too", `Start talking while ${name} is speaking and you'll have the floor.`],
  ];
  return (
    <dl className="mt-3 hidden gap-6 px-1 lg:grid lg:grid-cols-3">
      {facts.map(([title, body]) => (
        <div key={title} className="flex flex-col gap-1 border-t pt-3 text-sm">
          <dt className="font-semibold">{title}</dt>
          <dd className="text-muted-foreground">{body}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Five bars that move while the interviewer talks and rest otherwise. */
function VoiceMeter({ state }: { state: InterviewerState }) {
  return (
    <span aria-hidden className="flex h-4 items-center gap-0.5">
      {[0, 180, 60, 240, 120].map((delay) => (
        <span
          key={delay}
          className={cn("h-full w-[3px] rounded-full", state === "listening" ? "bg-[#4cc79a]" : "bg-primary", state !== "speaking" && "scale-y-25")}
          style={state === "speaking" ? { animation: `voice 0.7s ease-in-out ${delay}ms infinite` } : undefined}
        />
      ))}
    </span>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex animate-rise items-start gap-2.5 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      <span>{children}</span>
    </p>
  );
}
