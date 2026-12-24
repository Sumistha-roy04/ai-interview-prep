const MIN_HZ = 70;
const MAX_HZ = 400;
const WORK_RATE = 12_000; // plenty for a voice's pitch, and four times less work than 48 kHz
const QUIET = 0.01; // loudness below this is the room, not a voice
const CLEAR = 0.75; // how strongly the wave repeats itself; consonants and noise don't
const SAMPLE_MS = 100;
const MIN_SAMPLES = 60; // about six seconds of voiced speech
const JUMP = 10; // further than this from the usual pitch is a misreading, such as an octave slip

/** The pitch of a short stretch of sound in Hz, or null if it isn't a clear voice (McLeod's method). */
export function pitchOf(sound: Float32Array, rate: number): number | null {
  const step = Math.max(1, Math.floor(rate / WORK_RATE));
  const n = Math.floor(sound.length / step);
  const x = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += sound[i * step + k];
    x[i] = sum / step;
    energy += x[i] * x[i];
  }
  if (Math.sqrt(energy / n) < QUIET) return null;

  const hz = rate / step;
  const longest = Math.min(n - 1, Math.ceil(hz / MIN_HZ));
  const match = new Float32Array(longest + 1);
  for (let lag = 1; lag <= longest; lag++) {
    let same = 0;
    let total = 0;
    for (let i = 0; i + lag < n; i++) {
      same += x[i] * x[i + lag];
      total += x[i] * x[i] + x[i + lag] * x[i + lag];
    }
    match[lag] = total ? (2 * same) / total : 0;
  }
  // Every multiple of the true period matches about as well, so take the first peak that is nearly the best one.
  const peaks: number[] = [];
  for (let lag = Math.floor(hz / MAX_HZ); lag < longest; lag++) {
    if (match[lag] > match[lag - 1] && match[lag] >= match[lag + 1]) peaks.push(lag);
  }
  const best = Math.max(0, ...peaks.map((p) => match[p]));
  if (best < CLEAR) return null;
  const lag = peaks.find((p) => match[p] >= best * 0.9)!;
  const [a, b, c] = [match[lag - 1], match[lag], match[lag + 1]];
  const bend = a - 2 * b + c;
  return hz / (lag + (bend ? (a - c) / (2 * bend) : 0));
}

/** How far the pitch moves around its usual level, in semitones (a standard deviation). Null with too little speech. */
export function pitchSpread(pitches: number[]): number | null {
  if (pitches.length < MIN_SAMPLES) return null;
  const usual = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)];
  const steps = pitches.map((p) => 12 * Math.log2(p / usual)).filter((s) => Math.abs(s) <= JUMP);
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  return Math.sqrt(steps.reduce((a, s) => a + (s - mean) ** 2, 0) / steps.length);
}

/** Listens to the pitch of the candidate's voice while it's their turn. The sound stays in the browser. */
export class ToneMeter {
  private pitches: number[] = [];
  private listening = false;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly analyser: AnalyserNode;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(stream: MediaStream, ctx: AudioContext) {
    this.source = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.source.connect(this.analyser); // not connected to the speakers
    const sound = new Float32Array(this.analyser.fftSize);
    this.timer = setInterval(() => {
      if (!this.listening) return;
      this.analyser.getFloatTimeDomainData(sound);
      const pitch = pitchOf(sound, ctx.sampleRate);
      if (pitch) this.pitches.push(pitch);
    }, SAMPLE_MS);
  }

  /** Only on the candidate's turn, so the interviewer's voice from the speakers is never measured. */
  setListening(on: boolean) {
    this.listening = on;
  }

  stop(): number | null {
    clearInterval(this.timer);
    this.source.disconnect();
    return pitchSpread(this.pitches);
  }
}
