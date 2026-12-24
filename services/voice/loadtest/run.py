"""Holds several interviews at once and measures how long each candidate waits for a reply.

    python -m loadtest.run                 # 1 interview, then 5
    python -m loadtest.run 1 5 8 --answers 3 6    # everyone gives short answers, the hardest case

Candidates talk in real time and don't start until the interviewer has finished, like people. The wait is what they
would feel: from their last word to the interviewer's first sound, including the second of silence that ends a turn.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import io
import json
import os
import random
import statistics
import subprocess
import sys
import time
import urllib.request
from dataclasses import dataclass, field

import numpy as np
import soundfile as sf
import websockets

PORT = 8123
FRAME_S = 0.1
_noise = np.random.default_rng(1).integers(-6000, 6000, 1600, dtype=np.int16).tobytes()
_silence = bytes(3200)


@dataclass
class Result:
    waits: list[float] = field(default_factory=list)
    gaps: list[float] = field(default_factory=list)  # silence in the middle of a reply because speech came too late
    turns: int = 0
    failed: str = ""


async def candidate(url: str, until: float, answer_s: tuple[float, float], r: Result) -> None:
    talking = False
    stopped_at: float | None = None  # when the candidate said their last word
    plays_until = 0.0
    reply_open = True  # the greeting

    async def mic(ws) -> None:
        due = time.perf_counter()
        while True:
            await ws.send(_noise if talking else _silence)
            due += FRAME_S
            await asyncio.sleep(max(0, due - time.perf_counter()))

    async def talk(ws) -> None:
        """Waits for the interviewer to finish, thinks for a moment, then answers."""
        nonlocal talking, stopped_at
        await asyncio.sleep(max(0, plays_until - time.perf_counter()))
        await ws.send(json.dumps({"type": "playback_done"}))
        await asyncio.sleep(random.uniform(0.5, 1.5))
        talking = True
        await asyncio.sleep(random.uniform(*answer_s))
        talking = False
        stopped_at = time.perf_counter()

    jobs: list[asyncio.Task] = []
    try:
        async with websockets.connect(url, origin="http://localhost:3000", max_size=None) as ws:
            jobs.append(asyncio.create_task(mic(ws)))
            while (left := until - time.perf_counter()) > 0:
                try:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), left))
                except TimeoutError:
                    break
                now = time.perf_counter()
                if msg["type"] == "ready" and not msg["live"]:
                    r.failed = msg.get("reason", "not live")
                    return
                if msg["type"] == "speech":
                    if stopped_at is not None:
                        r.waits.append(now - stopped_at)
                        r.turns += 1
                        stopped_at = None
                    elif reply_open and now > plays_until > 0:
                        r.gaps.append(now - plays_until)
                    info = sf.info(io.BytesIO(base64.b64decode(msg["audio_b64"])))
                    plays_until = max(now, plays_until) + info.duration
                    reply_open = True
                elif msg["type"] == "reply_done":
                    reply_open = False
                    jobs.append(asyncio.create_task(talk(ws)))
                elif msg["type"] == "error":
                    r.failed = msg["message"]
    except (OSError, websockets.WebSocketException) as e:
        r.failed = repr(e)
    finally:
        for j in jobs:
            j.cancel()


def cpu_seconds(pid: int) -> float:
    with open(f"/proc/{pid}/stat") as f:
        utime, stime = f.read().rsplit(")", 1)[1].split()[11:13]
    return (int(utime) + int(stime)) / os.sysconf("SC_CLK_TCK")


async def hold(n: int, seconds: int, answer_s: tuple[float, float], pid: int) -> None:
    results = [Result() for _ in range(n)]
    cpu, started = cpu_seconds(pid), time.perf_counter()
    async with asyncio.TaskGroup() as g:
        for i, r in enumerate(results):
            g.create_task(candidate(f"ws://127.0.0.1:{PORT}/session", started + seconds, answer_s, r))
            await asyncio.sleep(0.3 if i < n - 1 else 0)
    took = time.perf_counter() - started
    waits = sorted(w for r in results for w in r.waits)
    gaps = [g for r in results for g in r.gaps]
    failed = [r.failed for r in results if r.failed]
    line = f"{n:>10}  {len(waits):>7}"
    if waits:
        p95 = waits[min(len(waits) - 1, int(len(waits) * 0.95))]
        line += f"  {statistics.median(waits):>7.2f} s  {p95:>7.2f} s  {waits[-1]:>7.2f} s"
    print(f"{line}  {len(gaps):>5} (longest {max(gaps, default=0):.2f} s)  {(cpu_seconds(pid) - cpu) / took:>5.1f} of {os.cpu_count()}")
    for f in failed:
        print("  failed:", f)


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("interviews", nargs="*", type=int, default=[1, 5])
    parser.add_argument("--seconds", type=int, default=90)
    parser.add_argument("--answers", nargs=2, type=float, default=(10, 20), metavar=("MIN", "MAX"), help="how long answers last, in seconds")
    args = parser.parse_args()
    server = subprocess.Popen([sys.executable, "-m", "loadtest.server", str(PORT)])
    try:
        print("starting the voice service...")
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2)
                break
            except OSError:
                if server.poll() is not None:
                    sys.exit("the voice service didn't start")
                await asyncio.sleep(0.5)
        print("interviews  replies     median       p95     longest  pauses inside a reply    CPU cores")
        for n in args.interviews:
            await hold(n, args.seconds, args.answers, server.pid)
    finally:
        server.terminate()
        server.wait()


if __name__ == "__main__":
    asyncio.run(main())
