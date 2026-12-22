import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPANY_MODES } from "@/lib/interview/modes";
import { approach, solveElbow, wander } from "./body-math";
import { fetchAvatar } from "./fetch-avatar";
import { avatarUrlFor } from "./interviewer-cast";

const publicDir = path.resolve(__dirname, "../../../public");

function targetNames(file: string): string[] {
  const buf = readFileSync(file);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  return json.meshes.flatMap((m: { extras?: { targetNames?: string[] } }) => m.extras?.targetNames ?? []);
}

describe("interviewer characters", () => {
  it.each(COMPANY_MODES.map((c) => c.id))("%s has a character that can lip-sync and blink", (company) => {
    const file = path.join(publicDir, avatarUrlFor(company));
    expect(existsSync(file)).toBe(true);
    const names = targetNames(file);
    const visemes = ["PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"].map((v) => `viseme_${v}`);
    for (const n of [...visemes, "eyeBlinkLeft", "eyeLookInLeft", "mouthSmileLeft", "jawOpen"]) expect(names).toContain(n);
  });
});

describe("solveElbow", () => {
  const shoulder = new THREE.Vector3(0.17, 1, 0);
  const pole = new THREE.Vector3(0.5, -1, 0);

  it("reaches the target without stretching the arm", () => {
    const target = new THREE.Vector3(0.1, 0.78, 0.3);
    const { elbow, wrist } = solveElbow(shoulder, target, 0.25, 0.24, pole);
    expect(wrist.distanceTo(target)).toBeLessThan(1e-6);
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(0.25, 5);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.24, 5);
  });

  it("stops short of a target that is too far away", () => {
    const { elbow, wrist } = solveElbow(shoulder, new THREE.Vector3(0, 0, 5), 0.25, 0.24, pole);
    expect(wrist.distanceTo(shoulder)).toBeLessThan(0.49);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.24, 5);
  });
});

describe("easing", () => {
  it("gives the same result at 30 and 60 fps", () => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 30; i++) a = approach(a, 1, 3, 1 / 30);
    for (let i = 0; i < 60; i++) b = approach(b, 1, 3, 1 / 60);
    expect(a).toBeCloseTo(b, 6);
  });

  it("wanders within bounds", () => {
    for (let t = 0; t < 100; t += 0.37) expect(Math.abs(wander(t))).toBeLessThanOrEqual(1);
  });
});

describe("fetchAvatar", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const setup = (fetchMock: typeof fetch) => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
    URL.createObjectURL = vi.fn(() => "blob:avatar");
  };

  it("retries after a dropped connection", async () => {
    const mock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network error"))
      .mockResolvedValue(new Response(new Uint8Array(10), { headers: { "content-length": "10" } }));
    setup(mock);
    const progress = vi.fn();
    const result = fetchAvatar("/avatars/maya.glb", progress);
    await vi.runAllTimersAsync();
    expect(await result).toBe("blob:avatar");
    expect(mock).toHaveBeenCalledTimes(2);
    expect(progress).toHaveBeenLastCalledWith(100);
  });

  it("gives up after three attempts", async () => {
    const mock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    setup(mock);
    const failed = expect(fetchAvatar("/avatars/nobody.glb")).rejects.toThrow("404");
    await vi.runAllTimersAsync();
    await failed;
    expect(mock).toHaveBeenCalledTimes(3);
  });
});
