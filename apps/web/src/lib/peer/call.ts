import { voiceServiceUrl } from "@/lib/env";
import { postJson } from "@/lib/resume/client";
import { MicStreamer } from "@/lib/voice/mic-streamer";
import { parsePeerMessage, peerUrl, type PeerMessage, type Signal } from "./protocol";
import type { PeerRole } from "./types";

/** `line`: the connection to our service. `video`: the one to the other person. */
export type LineState = "connecting" | "open" | "retrying" | "closed";
export type VideoState = "waiting" | "connecting" | "connected" | "failed";

type Handlers = {
  onMessage: (msg: PeerMessage) => void;
  onLine: (state: LineState, problem?: string) => void;
  onVideo: (state: VideoState) => void;
  onRemote: (stream: MediaStream | null) => void;
  onProblem: (message: string) => void;
};

const RETRY_MS = [1000, 2000, 4000, 8000];
/** Fresh attempts at reaching the other browser before saying it can't be done. */
const MAX_VIDEO_TRIES = 3;
/** A path that hasn't worked by now won't; browsers can take far longer to admit it. */
const VIDEO_TIMEOUT_MS = 15_000;

/**
 * One person's end of a peer interview: a WebSocket to the voice service, which carries their microphone for the
 * transcript and introduces the two browsers, and a WebRTC call straight to the other person.
 */
export class PeerCall {
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private mic: MicStreamer | null = null;
  private role: PeerRole | null = null;
  private ice: RTCIceServer[] = [];
  private call = 0;
  private early: RTCIceCandidateInit[] = []; // arrived before the description they belong to
  private chain: Promise<void> = Promise.resolve(); // signals are handled strictly in order
  private videoTries = 0;
  private videoTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    private code: string,
    private name: string,
    private stream: MediaStream,
    private on: Handlers,
  ) {}

  async open(): Promise<void> {
    if (this.closed) return;
    this.on.onLine(this.retries ? "retrying" : "connecting");
    const got = await postJson<{ ticket: string; role: PeerRole; iceServers: RTCIceServer[] }>(`/api/peer/${this.code}/join`, { name: this.name });
    if (this.closed) return;
    if ("error" in got) {
      // After a drop, the service may be a few seconds from being back.
      if (this.role && this.retries < 20) return this.retry();
      this.close();
      return this.on.onLine("closed", got.error);
    }
    this.role = got.data.role;
    this.ice = got.data.iceServers;
    const ws = new WebSocket(peerUrl(voiceServiceUrl, got.data.ticket));
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.on.onLine("open");
    };
    ws.onmessage = (ev) => {
      const msg = parsePeerMessage(ev.data);
      if (msg && this.ws === ws) this.receive(msg);
    };
    ws.onclose = () => {
      if (this.ws === ws && !this.closed) this.retry();
    };
  }

  private retry() {
    this.ws = null;
    this.on.onLine("retrying");
    this.retryTimer = setTimeout(() => void this.open(), RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)]);
  }

  private receive(msg: PeerMessage) {
    switch (msg.type) {
      case "replaced":
        this.close();
        this.on.onLine("closed", "You opened this room in another tab or device, so it closed here.");
        return;
      case "refused":
        this.close();
        this.on.onLine("closed", msg.message);
        return;
      case "peer":
        this.call = msg.call;
        if (msg.here) this.connect();
        else this.hangUp("waiting");
        break;
      case "signal":
        if (msg.call === this.call) this.chain = this.chain.then(() => this.signal(msg.data, msg.call)).catch((e) => console.error("call setup failed:", e));
        return;
      case "room":
        if (msg.started && !msg.ended) this.listen();
        break;
      case "started":
        this.listen();
        break;
      case "ended":
        this.mic?.stop();
        this.mic = null;
        break;
    }
    this.on.onMessage(msg);
  }

  /** Starts sending the microphone for the transcript. */
  private listen() {
    if (this.mic) return;
    this.mic = new MicStreamer(
      (frame) => {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(frame);
      },
      this.on.onProblem,
      false,
    );
    this.mic.start(this.stream).catch(() => this.on.onProblem("Your microphone couldn't be read for the transcript. Reload the page to try again."));
  }

  // ---- the call between the two browsers ------------------------------------------------------------

  /** A fresh connection for this `call` number. Only the interviewer offers, so the two can't talk across each other. */
  private connect() {
    this.dropVideo();
    const call = this.call;
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    this.pc = pc;
    this.on.onVideo("connecting");
    this.videoTimer = setTimeout(() => this.lost(pc, call), VIDEO_TIMEOUT_MS);
    for (const track of this.stream.getTracks()) pc.addTrack(track, this.stream);
    pc.onicecandidate = (e) => this.signalOut(call, { candidate: e.candidate?.toJSON() ?? null });
    pc.ontrack = (e) => this.pc === pc && this.on.onRemote(e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === "connected") {
        this.videoTries = 0;
        if (this.videoTimer) clearTimeout(this.videoTimer);
        this.on.onVideo("connected");
      } else if (pc.connectionState === "disconnected") this.on.onVideo("connecting"); // often comes back by itself
      else if (pc.connectionState === "failed") this.lost(pc, call);
    };
    if (this.role === "interviewer") {
      this.chain = this.chain
        .then(async () => {
          if (this.pc !== pc) return;
          // Ask for their video even if this side has no camera to offer.
          for (const kind of ["audio", "video"] as const) {
            if (!this.stream.getTracks().some((t) => t.kind === kind)) pc.addTransceiver(kind, { direction: "recvonly" });
          }
          await pc.setLocalDescription();
          this.signalOut(call, { description: pc.localDescription!.toJSON() });
        })
        .catch((e) => console.error("call setup failed:", e));
    }
  }

  private async signal({ description, candidate }: Signal, call: number) {
    const pc = this.pc;
    if (!pc || call !== this.call) return;
    if (description) {
      await pc.setRemoteDescription(description);
      if (description.type === "offer") {
        await pc.setLocalDescription();
        this.signalOut(call, { description: pc.localDescription!.toJSON() });
      }
      for (const c of this.early.splice(0)) await pc.addIceCandidate(c);
    } else if (candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(candidate);
      else this.early.push(candidate);
    }
  }

  private signalOut(call: number, data: Signal) {
    if (call === this.call) this.send({ type: "signal", call, data });
  }

  /** No way through. Both ends start over a few times; after that it's the network. */
  private lost(pc: RTCPeerConnection, call: number) {
    if (this.pc !== pc || call !== this.call) return;
    if (this.videoTries++ < MAX_VIDEO_TRIES) this.send({ type: "reconnect", call });
    else this.on.onVideo("failed");
  }

  retryVideo() {
    this.videoTries = 0;
    this.send({ type: "reconnect", call: this.call });
  }

  private dropVideo() {
    if (this.videoTimer) clearTimeout(this.videoTimer);
    const pc = this.pc;
    this.pc = null;
    pc?.close();
    this.early = [];
  }

  private hangUp(state: VideoState) {
    this.dropVideo();
    this.on.onRemote(null);
    this.on.onVideo(state);
  }

  // ---- everything else -------------------------------------------------------------------------------

  send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.mic?.stop();
    this.mic = null;
    this.dropVideo();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
