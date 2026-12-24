import type { BoardContent } from "@/lib/board/types";
import type { LocalRun } from "@/lib/coding/browser-runner";
import { MAX_CODE_CHARS, type CodeLanguage } from "@/lib/coding/types";
import { voiceServiceUrl } from "@/lib/env";
import type { InterviewConfig } from "@/lib/interview/modes";
import { parseServerMessage, sessionUrl, type ServerMessage } from "./protocol";

const MIC_CHECK_MS = 1000;
const MAX_MIC_REOPENS = 2;
/** The worklet posts a frame every 100 ms, so 3 s without one means capture has stalled. */
const MIC_STALL_MS = 3000;
export const MIC_CONSTRAINTS: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/**
 * Browser end of a live interview: streams the mic to the voice service as 16 kHz PCM16
 * and hands every server event to `onMessage`.
 */
export class LiveSession {
  private ws: WebSocket | null = null;
  private worklet: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private micCtx: AudioContext | null = null;
  private ownMic: MediaStream | null = null;
  private reopens = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastFrameAt = 0;
  private reopening = false;
  private warned = false;

  constructor(
    private config: InterviewConfig,
    private onMessage: (msg: ServerMessage) => void,
    private onClose: () => void,
    private planId?: string,
  ) {}

  /** Resolves true when the server is ready for a live interview, false when it can only do the scripted demo. */
  connect(timeoutMs = 6000): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (live: boolean) => {
        if (!settled) {
          settled = true;
          resolve(live);
        }
      };
      let ws: WebSocket;
      try {
        ws = new WebSocket(sessionUrl(voiceServiceUrl, this.config, this.planId));
      } catch {
        return done(false);
      }
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.close();
        done(false);
      }, timeoutMs);
      ws.onmessage = (ev) => {
        const msg = parseServerMessage(ev.data);
        if (!msg) return;
        if (msg.type === "ready") {
          clearTimeout(timer);
          done(msg.live);
        }
        this.onMessage(msg);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        done(false);
      };
      ws.onclose = () => {
        clearTimeout(timer);
        done(false);
        this.onClose();
      };
    });
  }

  /**
   * Streams the mic on its own AudioContext, so nothing the avatar does with its playback context
   * (suspending it, re-creating it) can silently stop the candidate's audio. A watchdog resumes the
   * context or re-opens the mic if frames stop, and tells the candidate if that doesn't help.
   */
  async streamMic(stream: MediaStream): Promise<void> {
    this.micCtx = new AudioContext();
    this.micCtx.onstatechange = () => {
      if (this.micCtx && this.micCtx.state !== "running" && this.micCtx.state !== "closed") void this.micCtx.resume();
    };
    await this.micCtx.audioWorklet.addModule("/worklets/pcm-capture.js");
    this.worklet = new AudioWorkletNode(this.micCtx, "pcm-capture");
    this.worklet.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
      this.lastFrameAt = performance.now();
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(ev.data);
    };
    this.attachMic(stream);
    if (this.micCtx.state !== "running") await this.micCtx.resume();
    this.lastFrameAt = performance.now();
    this.watchdog = setInterval(() => void this.checkMic(), MIC_CHECK_MS);
  }

  private attachMic(stream: MediaStream) {
    if (!this.micCtx || !this.worklet) return;
    this.source?.disconnect();
    this.source = this.micCtx.createMediaStreamSource(stream);
    this.source.connect(this.worklet); // not connected to the speakers
    for (const track of stream.getAudioTracks()) {
      track.onended = () => void this.reopenMic("Your microphone disconnected.");
    }
  }

  private async checkMic() {
    if (!this.micCtx || this.ws?.readyState !== WebSocket.OPEN) return;
    const silentMs = performance.now() - this.lastFrameAt;
    if (silentMs < MIC_STALL_MS) {
      this.warned = false;
      this.reopens = 0;
      return;
    }
    // Frames stopped: first try waking the audio context, then re-open the mic.
    if (this.micCtx.state !== "running") await this.micCtx.resume().catch(() => undefined);
    if (performance.now() - this.lastFrameAt >= MIC_STALL_MS) await this.reopenMic("Your microphone stopped sending audio.");
  }

  private async reopenMic(problem: string) {
    if (this.reopening || !this.ws) return;
    if (this.reopens >= MAX_MIC_REOPENS) return this.warn(problem);
    this.reopening = true;
    this.reopens++;
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
      this.ownMic?.getTracks().forEach((t) => t.stop());
      this.ownMic = fresh; // the original stream belongs to the room (self-view), so it's never stopped here
      this.attachMic(fresh);
      this.lastFrameAt = performance.now();
    } catch {
      this.warn(problem);
    } finally {
      this.reopening = false;
    }
  }

  private warn(problem: string) {
    if (this.warned) return;
    this.warned = true;
    this.onMessage({ type: "error", message: `${problem} Check it's connected and allowed, then rejoin.` });
  }

  /** A typed answer, as an alternative to speaking. The server treats it as one whole turn. */
  sendText(text: string) {
    const trimmed = text.trim();
    if (trimmed) this.sendJson({ type: "text_answer", text: trimmed.slice(0, 4000) });
  }

  /** Coding rounds: keeps the interviewer's view of the editor up to date. */
  sendCode(language: CodeLanguage, code: string) {
    this.sendJson({ type: "code", language, code: code.slice(0, MAX_CODE_CHARS) });
  }

  runCode(language: CodeLanguage, code: string) {
    this.sendJson({ type: "run_code", language, code: code.slice(0, MAX_CODE_CHARS) });
  }

  sendRunOutput(id: number, output: LocalRun) {
    this.sendJson({ type: "run_output", id, ...output });
  }

  /** System design rounds: keeps the interviewer's view of the whiteboard up to date. */
  sendBoard(board: BoardContent) {
    this.sendJson({ type: "board", board });
  }

  sendBoardPicture(id: number, image: string | null) {
    this.sendJson({ type: "board_picture", id, image });
  }

  askForHint() {
    this.sendJson({ type: "hint" });
  }

  playbackDone() {
    this.sendJson({ type: "playback_done" });
  }

  close() {
    this.sendJson({ type: "stop" });
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.worklet?.port.close();
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.ownMic?.getTracks().forEach((t) => t.stop());
    void this.micCtx?.close();
    this.micCtx = null;
    this.ws?.close();
    this.ws = null;
  }

  private sendJson(obj: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }
}
