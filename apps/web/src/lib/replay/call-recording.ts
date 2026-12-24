import { MAX_RECORDING_BYTES, RECORDING_TYPES, type RecordingExt } from "./types";

export type Clip = { blob: Blob; ext: RecordingExt; startedAt: number };

// About 1.8 MB a minute, so the longest round (25 minutes) stays under the bucket's 50 MB.
const VIDEO_BPS = 200_000;
const AUDIO_BPS = 40_000;
const FORMATS: { ext: RecordingExt; mimeType: string }[] = [
  { ext: "webm", mimeType: "video/webm;codecs=vp9,opus" },
  { ext: "webm", mimeType: "video/webm;codecs=vp8,opus" },
  { ext: "webm", mimeType: "video/webm" },
  { ext: "mp4", mimeType: "video/mp4" }, // Safari
];

/** Records the candidate's camera with both voices. Everything stays in this tab's memory until it's saved. */
export class CallRecording {
  private readonly recorder: MediaRecorder;
  private readonly inputs: AudioNode[] = [];
  private readonly mix: MediaStreamAudioDestinationNode;
  private readonly chunks: Blob[] = [];
  private readonly finished: Promise<Clip | null>;
  private bytes = 0;

  private constructor(stream: MediaStream, voice: AudioNode, ctx: AudioContext, format: (typeof FORMATS)[number]) {
    this.mix = ctx.createMediaStreamDestination();
    const mic = ctx.createMediaStreamSource(stream);
    for (const node of [mic, voice]) {
      node.connect(this.mix);
      this.inputs.push(node);
    }
    this.recorder = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...this.mix.stream.getAudioTracks()]), {
      mimeType: format.mimeType,
      videoBitsPerSecond: VIDEO_BPS,
      audioBitsPerSecond: AUDIO_BPS,
    });
    const startedAt = Date.now();
    this.finished = new Promise((resolve) => {
      this.recorder.onstop = () =>
        resolve(this.bytes ? { blob: new Blob(this.chunks, { type: RECORDING_TYPES[format.ext] }), ext: format.ext, startedAt } : null);
    });
    this.recorder.ondataavailable = (e) => {
      if (!e.data.size) return;
      this.chunks.push(e.data);
      this.bytes += e.data.size;
      if (this.bytes > MAX_RECORDING_BYTES * 0.95) this.halt();
    };
    this.recorder.start(5000);
  }

  /** Null when this browser can't record, which never stops the interview. */
  static start(stream: MediaStream, voice: AudioNode | null, ctx: AudioContext): CallRecording | null {
    const format = typeof MediaRecorder === "undefined" ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mimeType));
    if (!format || !voice) return null;
    try {
      return new CallRecording(stream, voice, ctx, format);
    } catch (e) {
      console.error("recording couldn't start:", e);
      return null;
    }
  }

  /** Ends the recording and returns it. */
  stop(): Promise<Clip | null> {
    this.halt();
    return this.finished;
  }

  private halt() {
    if (this.recorder.state !== "inactive") this.recorder.stop();
    for (const node of this.inputs.splice(0)) {
      try {
        node.disconnect(this.mix); // only from the recording: the voice keeps its path to the speakers
      } catch {
        // Leaving the call removes the interviewer first, which has already disconnected their voice.
      }
    }
  }
}
