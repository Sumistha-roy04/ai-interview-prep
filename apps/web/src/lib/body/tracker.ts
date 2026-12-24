import { readSample, summarise, type RawSample, type Sample } from "./signals";
import type { BodyReport } from "./types";

const SAMPLE_MS = 400;
const FRAME_WIDTH = 320; // plenty for one person near the camera
const HIDDEN_AFTER_MS = 5000;

/**
 * Watches the webcam during a live interview. Frames are read on this computer, in a worker, and thrown away; only
 * the numbers in BodyReport are kept. If anything fails to load, the interview goes on without it.
 */
export class BodyTracker {
  private worker: Worker | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private waiting = false;
  private busy = false;
  private samples: Sample[] = [];
  private lastSeen = 0;
  private hidden = false;

  /** `onHidden` says when the candidate has been out of the picture for a few seconds, and when they're back. */
  constructor(private readonly onHidden: (hidden: boolean) => void = () => {}) {}

  start(stream: MediaStream) {
    const [track] = stream.getVideoTracks();
    if (!track || this.worker) return;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([track]);
    void video.play().catch(() => undefined);
    this.video = video;

    const worker = new Worker("/body/worker.js", { type: "module" });
    this.worker = worker;
    worker.onerror = () => this.dispose();
    worker.onmessage = ({ data }: MessageEvent<{ type: "ready" } | { type: "failed"; message: string } | ({ type: "sample" } & RawSample)>) => {
      if (data.type === "failed") {
        console.warn("body language tracking stopped:", data.message);
        this.dispose();
      } else if (data.type === "ready") {
        this.lastSeen = performance.now();
        this.timer = setInterval(() => void this.sendFrame(track), SAMPLE_MS);
      } else {
        this.waiting = false;
        if (!track.enabled) return; // switched off while this frame was being read
        this.samples.push(readSample(data, this.busy));
        this.watch(data.face !== null);
      }
    };
  }

  /** While the candidate types or codes, looking down isn't looking away. */
  setBusy(busy: boolean) {
    this.busy = busy;
  }

  /** Stops watching and returns what was seen, or null if that was too little. */
  stop(): BodyReport | null {
    const samples = this.samples;
    this.dispose();
    return samples.length ? summarise(samples) : null;
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.worker?.terminate();
    this.worker = null;
    if (this.video) this.video.srcObject = null;
    this.video = null;
    this.setHidden(false);
  }

  private async sendFrame(track: MediaStreamTrack) {
    if (!track.enabled) {
      this.lastSeen = performance.now(); // the camera is off on purpose
      this.setHidden(false);
      return;
    }
    const { video, worker } = this;
    if (this.waiting || !worker || !video?.videoWidth) return;
    this.waiting = true;
    try {
      const resizeHeight = Math.round((FRAME_WIDTH * video.videoHeight) / video.videoWidth);
      const frame = await createImageBitmap(video, { resizeWidth: FRAME_WIDTH, resizeHeight });
      worker.postMessage({ frame, at: performance.now() }, [frame]);
    } catch {
      this.waiting = false; // no picture at this moment
    }
  }

  private watch(seen: boolean) {
    const now = performance.now();
    if (seen) this.lastSeen = now;
    this.setHidden(now - this.lastSeen > HIDDEN_AFTER_MS);
  }

  private setHidden(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.onHidden(hidden);
  }
}
