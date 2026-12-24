const MIC_CHECK_MS = 1000;
const MAX_MIC_REOPENS = 2;
/** The worklet posts a frame every 100 ms, so 3 s without one means capture has stalled. */
const MIC_STALL_MS = 3000;
export const MIC_CONSTRAINTS: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Streams a microphone as 16 kHz PCM16 frames, and notices when it stops. */
export class MicStreamer {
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
    private onFrame: (pcm16: ArrayBuffer) => void,
    private onProblem: (message: string) => void,
    /** False when the same mic is also used elsewhere, such as in a call, where a second one would bypass the mute button. */
    private canReopen = true,
  ) {}

  /**
   * Streams the mic on its own AudioContext, so nothing the avatar does with its playback context
   * (suspending it, re-creating it) can silently stop the candidate's audio. A watchdog resumes the
   * context or re-opens the mic if frames stop, and tells the candidate if that doesn't help.
   */
  async start(stream: MediaStream): Promise<void> {
    this.micCtx = new AudioContext();
    this.micCtx.onstatechange = () => {
      if (this.micCtx && this.micCtx.state !== "running" && this.micCtx.state !== "closed") void this.micCtx.resume();
    };
    await this.micCtx.audioWorklet.addModule("/worklets/pcm-capture.js");
    this.worklet = new AudioWorkletNode(this.micCtx, "pcm-capture");
    this.worklet.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
      this.lastFrameAt = performance.now();
      this.onFrame(ev.data);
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
    if (!this.micCtx) return;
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
    if (this.reopening || !this.micCtx) return;
    if (!this.canReopen || this.reopens >= MAX_MIC_REOPENS) return this.warn(problem);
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
    this.onProblem(`${problem} Check it's connected and allowed, then rejoin.`);
  }

  stop() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.worklet?.port.close();
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.ownMic?.getTracks().forEach((t) => t.stop());
    void this.micCtx?.close();
    this.micCtx = null;
  }
}
