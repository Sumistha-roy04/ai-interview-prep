import type { BoardContent } from "@/lib/board/types";
import type { LocalRun } from "@/lib/coding/browser-runner";
import { MAX_CODE_CHARS, type CodeLanguage } from "@/lib/coding/types";
import { voiceServiceUrl } from "@/lib/env";
import type { InterviewConfig } from "@/lib/interview/modes";
import { MicStreamer } from "./mic-streamer";
import { parseServerMessage, sessionUrl, type ServerMessage } from "./protocol";

/**
 * Browser end of a live interview: streams the mic to the voice service as 16 kHz PCM16
 * and hands every server event to `onMessage`.
 */
export class LiveSession {
  private ws: WebSocket | null = null;
  private mic: MicStreamer | null = null;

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

  /** Starts sending what the candidate says. */
  async streamMic(stream: MediaStream): Promise<void> {
    this.mic = new MicStreamer(
      (frame) => {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(frame);
      },
      (message) => this.onMessage({ type: "error", message }),
    );
    await this.mic.start(stream);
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
    this.mic?.stop();
    this.mic = null;
    this.ws?.close();
    this.ws = null;
  }

  private sendJson(obj: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }
}
