import { afterEach, describe, expect, it, vi } from "vitest";
import { CallRecording } from "./call-recording";
import { MAX_RECORDING_BYTES } from "./types";

class FakeRecorder {
  static isTypeSupported = (type: string) => type === "video/mp4";
  static last: FakeRecorder;
  state = "inactive";
  onstop = () => {};
  ondataavailable: (e: { data: { size: number } }) => void = () => {};
  constructor() {
    FakeRecorder.last = this;
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.onstop();
  }
}

const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
const mix = { stream: { getAudioTracks: () => [] } };
const ctx = { createMediaStreamDestination: () => mix, createMediaStreamSource: node } as unknown as AudioContext;
const stream = { getVideoTracks: () => [] } as unknown as MediaStream;

function start(voice = node()) {
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("MediaStream", class {});
  return CallRecording.start(stream, voice as unknown as AudioNode, ctx);
}

afterEach(() => vi.unstubAllGlobals());

describe("CallRecording", () => {
  it("returns the clip in a format the browser can make", async () => {
    const recording = start();
    FakeRecorder.last.ondataavailable({ data: new Blob(["abc"]) });
    const clip = await recording!.stop();
    expect([clip?.ext, clip?.blob.type]).toEqual(["mp4", "video/mp4"]);
  });

  it("still returns the clip when the interviewer has already left the call", async () => {
    const voice = node();
    voice.disconnect.mockImplementation(() => {
      throw new Error("the given destination is not connected");
    });
    const recording = start(voice);
    FakeRecorder.last.ondataavailable({ data: new Blob(["abc"]) });
    expect(await recording!.stop()).not.toBeNull();
  });

  it("stops by itself before the file is too big to save", () => {
    start();
    FakeRecorder.last.ondataavailable({ data: { size: MAX_RECORDING_BYTES } });
    expect(FakeRecorder.last.state).toBe("inactive");
  });

  it("gives nothing when nothing was recorded, or the browser can't record", async () => {
    expect(await start()!.stop()).toBeNull();
    vi.stubGlobal("MediaRecorder", undefined);
    expect(CallRecording.start(stream, node() as unknown as AudioNode, ctx)).toBeNull();
  });
});
