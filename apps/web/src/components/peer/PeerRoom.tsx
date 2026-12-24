"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle, Play, Repeat, Square, TriangleAlert, VideoOff } from "lucide-react";
import { Whiteboard } from "@/components/board/Whiteboard";
import { CodingWorkspace } from "@/components/coding/CodingWorkspace";
import { SavedReportLoader } from "@/components/report/ReportLoader";
import { CallBar } from "@/components/room/CallBar";
import { SelfView } from "@/components/room/SelfView";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Segmented, Textarea } from "@/components/ui/form";
import { readBoard, type Drawn } from "@/lib/board/read-board";
import type { BoardElement } from "@/lib/board/types";
import { BrowserRunner } from "@/lib/coding/browser-runner";
import { MAX_CODE_CHARS, type CodeLanguage, type RunResult } from "@/lib/coding/types";
import { useLocalMedia } from "@/lib/media/use-local-media";
import { PeerCall, type LineState, type VideoState } from "@/lib/peer/call";
import { withLine, type Code, type GuideQuestion, type PeerLine, type PeerMessage, type PeerWork } from "@/lib/peer/protocol";
import { MAX_NAME, MAX_PRIVATE_NOTES, otherRole, parseNote, parseNotes, type PeerNote, type PeerRole } from "@/lib/peer/types";
import { postJson } from "@/lib/resume/client";
import { cn } from "@/lib/utils";
import { Guide } from "./Guide";
import { InviteLink } from "./InviteLink";
import { NotesList } from "./Notes";
import { PeerTranscript } from "./PeerTranscript";
import { ScorecardForm } from "./Scorecard";
import { SharedWork } from "./SharedWork";

const SAVE_EVERY_MS = 60_000;
const CODE_SYNC_MS = 500;
const BOARD_SYNC_MS = 1000;
const NOBODY = { interviewer: "", candidate: "" };

type Tab = "guide" | "notes" | "mine" | "transcript";
type Phase = "waiting" | "live" | "ended";

/** The lobby, the call, and what comes right after it. */
export function PeerRoom({
  code,
  role,
  name: savedName,
  partner,
  summary,
}: {
  code: string;
  role: PeerRole;
  name: string;
  /** The other person's name, when they have joined before. */
  partner: string | null;
  /** Such as "Behavioral, Google style". */
  summary: string;
}) {
  const router = useRouter();
  const media = useLocalMedia({ cameraOptional: true });
  const { request, release } = media;
  const [name, setName] = useState(savedName);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [line, setLine] = useState<LineState>("connecting");
  const [video, setVideo] = useState<VideoState>("waiting");
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [there, setThere] = useState<{ here: boolean; name: string | null }>({ here: false, name: partner });
  const [phase, setPhase] = useState<Phase>("waiting");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [transcribed, setTranscribed] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [lines, setLines] = useState<PeerLine[]>([]);
  const [hearing, setHearing] = useState<Record<PeerRole, string>>(NOBODY);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [work, setWork] = useState<{ id: number; work: PeerWork } | null>(null);
  const [restored, setRestored] = useState<{ code: Code | null; drawing: BoardElement[] | null }>({ code: null, drawing: null });
  const [theirCode, setTheirCode] = useState<Code | null>(null);
  const [theirDrawing, setTheirDrawing] = useState<BoardElement[] | null>(null);
  const [run, setRun] = useState<{ id: number; result: RunResult } | null>(null);
  const [running, setRunning] = useState(false);
  const [failing, setFailing] = useState<string[]>([]);
  const [guide, setGuide] = useState<{ questions: GuideQuestion[]; rubric: string[] }>({ questions: [], rubric: [] });
  const [asked, setAsked] = useState<{ current: string | null; all: ReadonlySet<string> }>({ current: null, all: new Set() });
  const [notes, setNotes] = useState<PeerNote[]>([]);
  const [mine, setMine] = useState("");
  const [tab, setTab] = useState<Tab>("guide");
  const [ending, setEnding] = useState(false);
  const [saved, setSaved] = useState<"saving" | "saved" | "failed">("saving");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [nextRoom, setNextRoom] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const callRef = useRef<PeerCall | null>(null);
  const runnerRef = useRef<BrowserRunner | null>(null);
  const syncRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeRef = useRef<Code | null>(null);
  const drawnRef = useRef<readonly Drawn[]>([]);
  const workRef = useRef<PeerWork | null>(null);

  const isInterviewer = role === "interviewer";
  const other = otherRole(role);
  const theirName = there.name ?? (isInterviewer ? "the candidate" : "the interviewer");
  const names = { [role]: name, [other]: theirName } as Record<PeerRole, string>;

  // Private notes outlive a reload, but stay on this device until they're saved with the scorecard.
  const notesKey = `peer-notes-${code}`;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage can't be read while rendering on the server
    if (isInterviewer) setMine(sessionStorage.getItem(notesKey) ?? "");
  }, [isInterviewer, notesKey]);
  const writeMine = (text: string) => {
    setMine(text);
    try {
      sessionStorage.setItem(notesKey, text);
    } catch {
      // Private browsing: they last until the page closes.
    }
  };

  // Going to another page ends the call, but the browser's Back button can bring this one back as it was: start over.
  useEffect(() => {
    if (!callRef.current) return;
    callRef.current = null;
    release();
    setJoined(false);
    setRemote(null);
    router.refresh();
  }, [release, router]);
  useEffect(
    () => () => {
      callRef.current?.close();
      runnerRef.current?.dispose();
      if (syncRef.current) clearTimeout(syncRef.current);
    },
    [],
  );

  const showWork = useCallback((next: PeerWork | null, from: { code: Code | null; drawing: BoardElement[] | null }) => {
    workRef.current = next;
    if (syncRef.current) clearTimeout(syncRef.current);
    syncRef.current = null;
    codeRef.current = from.code;
    setRestored(from);
    setWork((w) => (next ? { id: (w?.id ?? 0) + 1, work: next } : null));
    if (next?.kind === "code") runnerRef.current ??= new BrowserRunner();
  }, []);

  const onMessage = useCallback(
    (msg: PeerMessage) => {
      switch (msg.type) {
        case "room": {
          setPhase(msg.ended ? "ended" : msg.started ? "live" : "waiting");
          setTranscribed(msg.transcribed);
          if (msg.started) {
            setStartedAt(Date.now() - msg.elapsed_ms);
            setNow(Date.now());
          }
          setLines((old) => msg.turns.reduce(withLine, old));
          setHearing(NOBODY);
          setPrompt(msg.prompt);
          // After a short drop the editor or board on screen is newer than the service's copy: keep it.
          const same = workRef.current?.question_id === msg.work?.question_id;
          if (!same) showWork(msg.work, { code: msg.code, drawing: msg.drawing });
          setTheirCode(msg.code);
          setTheirDrawing(msg.drawing);
          setRunning(false);
          if (msg.run) setRun((r) => ({ id: (r?.id ?? 0) + 1, result: msg.run! }));
          setGuide({ questions: msg.guide ?? [], rubric: msg.rubric ?? [] });
          setAsked((a) => ({ current: msg.asked, all: msg.asked ? new Set([...a.all, msg.asked]) : a.all }));
          if (msg.notes) setNotes(parseNotes(msg.notes));
          break;
        }
        case "peer":
          setThere((t) => ({ here: msg.here, name: msg.name ?? t.name }));
          break;
        case "started":
          setPhase("live");
          setStartedAt(Date.now());
          setNow(Date.now());
          break;
        case "ended":
          setPhase("ended");
          setHearing(NOBODY);
          break;
        case "line":
          setLines((l) => withLine(l, msg));
          setHearing((h) => ({ ...h, [msg.role]: "" }));
          break;
        case "hearing":
          setHearing((h) => ({ ...h, [msg.role]: msg.text }));
          break;
        case "question":
          setPrompt(msg.prompt);
          showWork(msg.work, { code: null, drawing: null });
          setTheirCode(null);
          setTheirDrawing(null);
          setRun(null);
          setRunning(false);
          setFailing([]);
          break;
        case "asked":
          setAsked((a) => ({ current: msg.id, all: msg.id ? new Set([...a.all, msg.id]) : a.all }));
          break;
        case "note": {
          const note = parseNote(msg);
          if (note) setNotes((n) => [...n, note]);
          break;
        }
        case "code":
          setTheirCode({ language: msg.language, code: msg.code });
          break;
        case "drawing":
          setTheirDrawing(msg.elements);
          break;
        case "run_local":
          runnerRef.current ??= new BrowserRunner();
          void runnerRef.current.run(msg.language, msg.source).then((output) => callRef.current?.send({ type: "run_output", id: msg.id, ...output }));
          break;
        case "run_result":
          setRunning(false);
          setFailing([]);
          setRun((r) => ({ id: (r?.id ?? 0) + 1, result: msg }));
          break;
        case "failing":
          setFailing(msg.checks);
          break;
        case "next_room":
          setNextRoom(msg.code);
          break;
        case "notice":
          setNotice(msg.message);
          break;
      }
    },
    [showWork],
  );

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return setProblem("Enter your name first.");
    setProblem(null);
    setJoining(true);
    const stream = media.stream ?? (await request());
    if (!stream) {
      setJoining(false);
      return setProblem("You need a microphone for this. Allow it in your browser's address bar, or plug one in, then try again.");
    }
    const call = new PeerCall(code, clean, stream, {
      onMessage,
      onLine: (state, why) => {
        setLine(state);
        if (state === "open") {
          setJoined(true);
          setJoining(false);
        }
        if (state === "closed") {
          setProblem(why ?? null);
          setJoined(false);
          setJoining(false);
          release();
        }
      },
      onVideo: setVideo,
      onRemote: setRemote,
      onProblem: setNotice,
    });
    callRef.current = call;
    void call.open();
  }

  useEffect(() => {
    if (phase !== "live") return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [phase]);

  // Every minute the interviewer's page has the transcript saved, so a crash costs little.
  useEffect(() => {
    if (phase !== "live" || !isInterviewer) return;
    const id = setInterval(() => void postJson(`/api/peer/${code}/save`), SAVE_EVERY_MS);
    return () => clearInterval(id);
  }, [phase, isInterviewer, code]);

  // At the end both pages ask, in case one of them is closed at once.
  const saveAll = useCallback(async () => {
    const got = await postJson<{ ended: boolean; sessionId: string | null }>(`/api/peer/${code}/save`);
    if ("error" in got || !got.data.ended) return setSaved("failed");
    setSessionId(got.data.sessionId);
    setSaved("saved");
  }, [code]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it only sets state once the server has replied
    if (phase === "ended") void saveAll();
  }, [phase, saveAll]);

  const onCode = useCallback((language: CodeLanguage, text: string) => {
    const next = { language, code: text.slice(0, MAX_CODE_CHARS) };
    if (codeRef.current?.language === language && codeRef.current.code === next.code) return;
    codeRef.current = next;
    if (language === "python") runnerRef.current?.warmUp();
    if (syncRef.current) clearTimeout(syncRef.current);
    syncRef.current = setTimeout(() => callRef.current?.send({ type: "code", ...next }), CODE_SYNC_MS);
  }, []);

  const onDraw = useCallback((elements: readonly Drawn[]) => {
    drawnRef.current = elements;
    syncRef.current ??= setTimeout(() => {
      syncRef.current = null;
      const drawn = drawnRef.current.filter((el) => !el.isDeleted);
      callRef.current?.send({ type: "board", board: readBoard(drawn), elements: drawn });
    }, BOARD_SYNC_MS);
  }, []);

  const runCode = () => {
    if (!codeRef.current || line !== "open") return;
    if (syncRef.current) clearTimeout(syncRef.current);
    setRunning(true);
    callRef.current?.send({ type: "run_code", ...codeRef.current });
  };

  const leave = () => {
    callRef.current?.close();
    callRef.current = null;
    release();
    // A full load, so nothing of the call is left running.
    window.location.assign(phase === "ended" ? `/peer/${code}` : "/peer");
  };

  const swap = async () => {
    if (nextRoom) return router.push(`/peer/${nextRoom}`);
    setSwapping(true);
    const got = await postJson<{ code: string }>(`/api/peer/${code}/again`);
    if ("error" in got) {
      setSwapping(false);
      return setNotice(got.error);
    }
    callRef.current?.send({ type: "next_room", code: got.data.code });
    // Long enough for the message to leave before the page does.
    setTimeout(() => router.push(`/peer/${got.data.code}`), 300);
  };

  if (!joined) {
    return (
      <Lobby
        code={code}
        role={role}
        summary={summary}
        partner={partner}
        name={name}
        onName={setName}
        joining={joining}
        problem={problem}
        onJoin={join}
      />
    );
  }

  const workOpen = work !== null && phase === "live";
  const elapsed = startedAt ? now - startedAt : 0;
  const caption = hearing[other] ? { who: theirName, text: hearing[other] } : hearing[role] ? { who: "You", text: hearing[role] } : null;
  const side = workOpen ? "order-3 lg:order-none lg:col-start-2 lg:row-start-2 lg:h-full lg:min-h-0" : "lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]";

  const transcript = (
    <PeerTranscript
      lines={lines}
      hearing={hearing}
      me={role}
      names={names}
      empty={phase === "waiting" ? "What you both say appears here once the interview starts." : "Nothing has been said yet."}
    />
  );

  const place = "order-2 min-w-0 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-full";
  const finished = run && run.result.status !== "unavailable" ? { id: run.id, result: run.result } : null;
  const workspace =
    !workOpen ? null : isInterviewer ? (
      <SharedWork key={work.id} work={work.work} candidate={theirName} code={theirCode} run={finished} failing={failing} drawing={theirDrawing} className={place} />
    ) : work.work.kind === "code" ? (
      <CodingWorkspace key={work.id} problem={work.work} run={run} running={running} onCode={onCode} onRun={runCode} initial={restored.code} className={place} />
    ) : (
      <Whiteboard key={work.id} prompt={work.work.prompt} onDraw={onDraw} initial={restored.drawing} className={place} />
    );

  const controls = (
    <div className="flex flex-wrap items-center gap-3">
      {phase === "waiting" &&
        (isInterviewer ? (
          <>
            <Button onClick={() => callRef.current?.send({ type: "start" })} disabled={!there.here || line !== "open"}>
              <Play /> Start the interview
            </Button>
            <p className="text-sm text-muted-foreground">
              {there.here ? "The transcript and the clock begin when you press this." : `You can start once ${theirName} is here.`}
            </p>
          </>
        ) : (
          there.here && <p className="text-sm text-muted-foreground">{theirName} starts the interview when you&apos;re both ready.</p>
        ))}
      {phase === "live" &&
        (ending ? (
          <>
            <span className="text-sm font-medium">End the interview for both of you?</span>
            <Button variant="destructive" size="sm" onClick={() => callRef.current?.send({ type: "end" })}>
              End it
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEnding(false)}>
              Keep going
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => setEnding(true)} disabled={line !== "open"}>
            <Square /> End the interview
          </Button>
        ))}
      {phase === "ended" && (
        <>
          <Button onClick={swap} disabled={swapping}>
            <Repeat /> {nextRoom ? "Join the next one" : "Swap roles and go again"}
          </Button>
          <p className="text-sm text-muted-foreground">
            {nextRoom ? `${theirName} has made a room with the roles swapped.` : "The interview is over and nothing more is written down. You can keep talking."}
          </p>
        </>
      )}
    </div>
  );

  const after =
    phase !== "ended" ? null : saved === "failed" ? (
      <Card role="alert">
        <CardContent className="flex flex-col items-start gap-3">
          <p className="font-semibold">The interview couldn&apos;t be saved</p>
          <p className="text-sm text-muted-foreground">Check that the interview service is running, then try again. Keep this page open until it works.</p>
          <Button onClick={() => void saveAll()}>Try again</Button>
        </CardContent>
      </Card>
    ) : saved === "saving" ? (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden className="size-4 animate-spin" /> Saving the interview…
      </p>
    ) : isInterviewer ? (
      <Card>
        <CardHeader>
          <CardTitle>Your scorecard for {theirName}</CardTitle>
          <p className="text-sm text-muted-foreground">Fill it in while it&apos;s fresh. They see it next to the AI&apos;s analysis.</p>
        </CardHeader>
        <CardContent className="max-w-2xl">
          <ScorecardForm code={code} candidate={theirName} notes={mine} onNotes={writeMine} />
        </CardContent>
      </Card>
    ) : (
      <section aria-labelledby="analysis" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="analysis" className="font-display text-2xl font-semibold">
            Your analysis
          </h2>
          <Link href={`/peer/${code}`} prefetch={false} target="_blank" className={buttonVariants({ variant: "outline" })}>
            See {theirName}&apos;s scorecard
          </Link>
        </div>
        {sessionId && <SavedReportLoader sessionId={sessionId} />}
      </section>
    );

  return (
    <div className="flex flex-col gap-6">
      <div
        className={cn(
          "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]",
          workOpen && "lg:h-[calc(100dvh-7.5rem)] lg:min-h-[44rem] lg:grid-rows-[auto_minmax(0,1fr)]",
        )}
      >
        {workspace}
        <div className={cn("flex min-w-0 flex-col gap-3", workOpen && "order-1 lg:order-none lg:col-start-2 lg:row-start-1")}>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#0b1b1e] text-white shadow-elevate">
            <RemoteVideo stream={remote} name={theirName} state={there.here ? video : "waiting"} />
            {!there.here && phase === "waiting" && (
              <div className="absolute inset-0 grid content-end justify-center justify-items-center gap-1 p-6 text-center sm:content-center">
                <p className="font-display text-lg font-semibold">Waiting for {theirName}</p>
                <p className="text-sm text-white/75">Send them the link below. They need an account to join.</p>
              </div>
            )}
            {!there.here && phase !== "waiting" && <Overlay>{theirName} left. They can come back with the same link.</Overlay>}
            {there.here && video === "failed" && (
              <Overlay>
                <p className="max-w-sm">Your two networks don&apos;t allow a direct call. Try another network, such as a phone hotspot.</p>
                <Button size="sm" onClick={() => callRef.current?.retryVideo()}>Try again</Button>
              </Overlay>
            )}
            <SelfView
              stream={media.stream}
              camOn={media.camOn}
              speaking={hearing[role] !== ""}
              className={cn("absolute top-2.5 right-2.5 aspect-[4/3] w-24 sm:top-4 sm:right-4 sm:w-40", workOpen && "lg:top-2.5 lg:right-2.5 lg:w-20")}
            />
            {captionsOn && caption && phase === "live" && (
              <p className={cn("absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[85%] rounded-lg bg-[#0b1b1e]/80 px-3 py-1.5 text-center text-sm text-pretty", workOpen && "lg:text-xs")}>
                <span className="font-semibold">{caption.who}: </span>
                {caption.text.slice(-160)}
              </p>
            )}
          </div>
          <CallBar
            elapsed={elapsed}
            remaining={null}
            micOn={media.micOn}
            camOn={media.camOn}
            captionsOn={captionsOn}
            onMic={media.toggleMic}
            onCam={media.toggleCam}
            onCaptions={() => setCaptionsOn((c) => !c)}
            onLeave={leave}
          />
          {line === "retrying" && <Notice>Lost the connection to the interview service. Reconnecting…</Notice>}
          {notice && <Notice>{notice}</Notice>}
          {!transcribed && phase !== "ended" && (
            <Notice>The interview service has no speech recognition key, so there will be no transcript, notes or analysis. The call and the scorecard still work.</Notice>
          )}
          {phase === "waiting" && !there.here && <InviteLink code={code} />}
          {controls}
        </div>

        <Card className={cn("min-w-0", side)}>
          <CardContent className={cn("flex min-h-0 flex-col gap-4 overflow-y-auto", !workOpen && "lg:h-[min(40rem,calc(100dvh-6rem))]", workOpen && "lg:h-full")}>
            {isInterviewer ? (
              <>
                <Segmented<Tab>
                  label="Show"
                  hideLabel
                  name="panel"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "guide", label: "Guide" },
                    { value: "notes", label: notes.length ? `Notes (${notes.length})` : "Notes" },
                    { value: "mine", label: "Mine" },
                    { value: "transcript", label: "Transcript" },
                  ]}
                />
                {tab === "guide" && (
                  <Guide
                    questions={guide.questions}
                    rubric={guide.rubric}
                    current={asked.current}
                    asked={asked.all}
                    live={phase === "live"}
                    onAsk={(id) => callRef.current?.send({ type: "ask", id })}
                  />
                )}
                {tab === "notes" &&
                  (notes.length ? (
                    <NotesList notes={notes} showFollowUps />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      After each question, the main points of the answer appear here with {theirName}&apos;s own words, and a follow-up you could ask. {theirName} sees them after the interview.
                    </p>
                  ))}
                {tab === "mine" && (
                  <Field label="Your private notes" hint="Only you can see these.">
                    <Textarea rows={14} maxLength={MAX_PRIVATE_NOTES} value={mine} onChange={(e) => writeMine(e.target.value)} />
                  </Field>
                )}
                {tab === "transcript" && transcript}
              </>
            ) : (
              <>
                {prompt && !workOpen && (
                  <div className="flex flex-col gap-1 border-l-4 border-primary pl-4">
                    <h2 className="text-sm font-semibold text-muted-foreground">The question</h2>
                    <p className="font-semibold text-pretty">{prompt}</p>
                  </div>
                )}
                <h2 className="text-lg font-semibold">Transcript</h2>
                {transcript}
              </>
            )}
          </CardContent>
        </Card>
      </div>
      {after}
    </div>
  );

}

function Lobby({
  code,
  role,
  summary,
  partner,
  name,
  onName,
  joining,
  problem,
  onJoin,
}: {
  code: string;
  role: PeerRole;
  summary: string;
  partner: string | null;
  name: string;
  onName: (name: string) => void;
  joining: boolean;
  problem: string | null;
  onJoin: (e: React.FormEvent) => void;
}) {
  const interviewer = role === "interviewer";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <Card>
        <CardHeader>
          <CardTitle>{interviewer ? "You're the interviewer" : "You're the candidate"}</CardTitle>
          <p className="text-sm text-muted-foreground">{summary}{partner ? `, with ${partner}` : ""}</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={onJoin} className="flex flex-col gap-5">
            <div className="sm:max-w-sm">
              <Field label="Your name" hint="The other person sees this.">
                <Input value={name} maxLength={MAX_NAME} autoComplete="name" disabled={joining} onChange={(e) => onName(e.target.value)} />
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <Button type="submit" size="lg" className="self-start" disabled={joining}>
                {joining && <LoaderCircle aria-hidden className="animate-spin" />}
                {joining ? "Joining…" : "Join the call"}
              </Button>
              <p className="text-sm text-muted-foreground">Use headphones if you can.</p>
            </div>
            {problem && <Notice>{problem}</Notice>}
          </form>
        </CardContent>
      </Card>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">Invite link</h2>
          <InviteLink code={code} />
          <p className="text-sm text-muted-foreground">Only the first person to open it and join gets the other seat.</p>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <h2 className="text-base font-semibold">What is kept</h2>
          <p>The video call goes straight between your two browsers and isn&apos;t recorded.</p>
          <p>
            From when the interviewer presses Start until the end, both voices are turned into text by Deepgram. The transcript is saved to the candidate&apos;s
            account and scored by the AI.
          </p>
          <p>The interviewer sees AI notes during the interview, and the candidate sees them after it.</p>
        </div>
      </div>
    </div>
  );
}

function RemoteVideo({ stream, name, state }: { stream: MediaStream | null; name: string; state: VideoState }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [picture, setPicture] = useState(false);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    const track = stream?.getVideoTracks()[0];
    const check = () => setPicture(Boolean(track && !track.muted));
    check();
    track?.addEventListener("mute", check);
    track?.addEventListener("unmute", check);
    return () => {
      track?.removeEventListener("mute", check);
      track?.removeEventListener("unmute", check);
    };
  }, [stream]);
  return (
    <>
      <video ref={ref} autoPlay playsInline aria-label={`${name}'s video`} className={cn("h-full w-full object-cover", !picture && "invisible")} />
      {state === "connected" && !picture && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-white/75">
          <VideoOff aria-hidden className="size-8" />
          <span className="text-sm">{name}&apos;s camera is off</span>
        </div>
      )}
      {state !== "waiting" && (
        <span role="status" className="absolute top-2.5 left-2.5 rounded-lg bg-[#0b1b1e]/75 px-3 py-1.5 text-sm font-semibold sm:top-4 sm:left-4">
          {name}
          {state === "connecting" && <span className="font-normal text-white/80"> · Connecting…</span>}
        </span>
      )}
    </>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-[#0b1b1e]/85 p-6 text-center text-sm">{children}</div>;
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>{children}</p>
    </div>
  );
}
