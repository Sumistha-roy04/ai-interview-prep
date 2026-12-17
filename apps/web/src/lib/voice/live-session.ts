import { voiceServiceUrl } from "@/lib/env";
import type { InterviewConfig } from "@/lib/interview/modes";
import { parseServerMessage, sessionUrl, type ServerMessage } from "./protocol";

/**
 * Browser end of a live interview: streams the mic to the voice service as 16 kHz PCM16
 * and hands every server event to `onMessage`.
 */
export class LiveSession {
  private ws: WebSocket | null = null;
  private worklet: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  constructor(
    private config: InterviewConfig,
    private onMessage: (msg: ServerMessage) => void,
    private onClose: () => void,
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
        ws = new WebSocket(sessionUrl(voiceServiceUrl, this.config));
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

  async streamMic(ctx: AudioContext, stream: MediaStream): Promise<void> {
    await ctx.audioWorklet.addModule("/worklets/pcm-capture.js");
    this.source = ctx.createMediaStreamSource(stream);
    this.worklet = new AudioWorkletNode(ctx, "pcm-capture");
    this.worklet.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(ev.data);
    };
    this.source.connect(this.worklet); // not connected to the speakers
  }

  playbackDone() {
    this.sendJson({ type: "playback_done" });
  }

  close() {
    this.sendJson({ type: "stop" });
    this.worklet?.port.close();
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.ws?.close();
    this.ws = null;
  }

  private sendJson(obj: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }
}
