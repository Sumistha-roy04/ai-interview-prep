"""Runs a candidate's code on a problem's tests.

Python and JavaScript run in the candidate's own browser during the interview (see session.py). Java and C++, and the
final check after it, run in Judge0's sandbox (https://github.com/judge0/judge0). One run is one Judge0 submission whatever the number of tests, because public instances limit submissions.
Nothing the candidate writes is ever executed on this server.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import re
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from urllib.parse import urlparse

import httpx

from . import harness
from .coding import MAX_CODE_CHARS, Problem, matches, show

log = logging.getLogger("voice.runner")

# Judge0 CE language ids: Python 3.13, Node 22, JDK 17, GCC 14.
LANGUAGE_IDS = {"python": 109, "javascript": 102, "java": 91, "cpp": 105}
BROWSER_LANGUAGES = ("python", "javascript")
BROWSER_RUN_LIMIT_S = 45.0  # includes downloading Python the first time
CPU_LIMIT_S = 5
MEMORY_LIMIT_KB = 512_000
POLL_S = 0.6
GIVE_UP_S = 30.0
MAX_OUTPUT_CHARS = 2000
MAX_SHOWN_CHARS = 300


class RunnerUnavailable(Exception):
    """The sandbox can't be reached, is over its limit, or refused the job. Nothing is wrong with the code."""


@dataclass
class Execution:
    status: str  # "finished", "timeout", "compile_error" or "crashed"
    stdout: str = ""
    message: str = ""  # compiler output, stderr, or what stopped it


Execute = Callable[[str, str], Awaitable[Execution]]  # (language, source) -> what happened


@dataclass
class RunResult:
    status: str  # "finished", "timeout", "compile_error" or "crashed"
    passed: int
    total: int
    tests: list[dict] = field(default_factory=list)  # one per test, in order; hidden ones say only whether they passed
    message: str = ""
    failing: list[str] = field(default_factory=list)  # for the interviewer: what the failing hidden tests check

    @property
    def all_passed(self) -> bool:
        return self.passed == self.total

    def for_browser(self) -> dict:
        return {"status": self.status, "passed": self.passed, "total": self.total, "tests": self.tests, "message": self.message}


def _clip(text: str, limit: int = MAX_SHOWN_CHARS) -> str:
    return text if len(text) <= limit else text[:limit] + "…"


async def run_tests(p: Problem, language: str, code: str, execute: Execute) -> RunResult:
    mark = f"@{secrets.token_hex(8)}@"
    ex = await execute(language, harness.build(p, language, code[:MAX_CODE_CHARS], mark))
    total = len(p.tests)
    rows: dict[int, dict] = {}
    printed: dict[int, str] = {}
    before: list[str] = []
    fatal = ""
    for line in ex.stdout.split("\n"):
        if not line.startswith(mark):
            before.append(line)
            continue
        try:
            row = json.loads(line[len(mark):])
        except ValueError:
            continue
        if "fatal" in row:
            fatal = row["fatal"]
        elif isinstance(row.get("i"), int):
            rows[row["i"]] = row
            printed[row["i"]] = "\n".join(before).strip("\n")
        before = []

    if fatal or ex.status == "compile_error":
        return RunResult("compile_error", 0, total, message=_clip(fatal or ex.message.strip() or "It didn't compile.", MAX_OUTPUT_CHARS))

    tests, failing, passed = [], [], 0
    for i, t in enumerate(p.tests):
        row = rows.get(i)
        ok = row is not None and "out" in row and matches(p.compare, row["out"], t["expect"])
        passed += ok
        shown: dict = {"passed": ok, "sample": bool(t.get("sample"))}
        if not ok and row is None:
            # The first test with no result is the one the program died on; the rest never ran.
            died_here = ex.status != "finished" and i == len(rows)
            shown["error"] = {"timeout": "Took too long", "crashed": "Crashed"}.get(ex.status, "No result") if died_here else "Didn't run"
        if t.get("sample"):
            shown |= {"input": p.describe_input(t), "expected": show(t["expect"])}
            if row and "out" in row:
                shown["got"] = _clip(show(row["out"]))
            if row and row.get("error"):
                shown["error"] = _clip(row["error"])
            if printed.get(i):
                shown["printed"] = _clip(printed[i], MAX_OUTPUT_CHARS)
        elif row and row.get("error"):
            shown["error"] = _clip(row["error"])
        if not ok:
            failing.append(t.get("label") or f"the example {p.describe_input(t)}")
        tests.append(shown)

    message = ""
    if ex.status == "timeout":
        message = "Your code ran out of time. Look for a loop that never ends, or an approach that repeats too much work."
    elif ex.status == "crashed":
        message = _clip(ex.message.strip() or "Your program crashed.", MAX_OUTPUT_CHARS)
    # Finishing without a result for every test means the program exited early.
    status = "crashed" if ex.status == "finished" and len(rows) < total else ex.status
    if status == "crashed" and not message:
        message = "Your program stopped before the tests finished."
    return RunResult(status, passed, total, tests, message, failing)


# ---- Judge0 ----------------------------------------------------------------------------------------

_IN_PROGRESS = (1, 2)
_ACCEPTED, _TIMEOUT, _COMPILE_ERROR = 3, 5, 6
_INTERNAL = (13, 14)


def _encode(text: str) -> str:
    return base64.b64encode(text.encode()).decode("ascii")


def _decode(text: str | None) -> str:
    return base64.b64decode(text).decode("utf-8", "replace") if text else ""


class Judge0:
    """Works with a self-hosted Judge0, the public one, or RapidAPI's (told apart by the host name)."""

    def __init__(self, url: str, key: str = "", client: httpx.AsyncClient | None = None, poll_s: float = POLL_S):
        self.url = url.rstrip("/")
        self.poll_s = poll_s
        self.client = client
        host = urlparse(self.url).hostname or ""
        if not key:
            self.headers = {}
        elif host.endswith(".rapidapi.com"):
            self.headers = {"X-RapidAPI-Key": key, "X-RapidAPI-Host": host}
        else:
            self.headers = {"X-Auth-Token": key}

    async def __call__(self, language: str, source: str) -> Execution:
        try:
            async with asyncio.timeout(GIVE_UP_S):
                if self.client:
                    return await self._run(self.client, language, source)
                async with httpx.AsyncClient(timeout=10) as client:
                    return await self._run(client, language, source)
        except (httpx.HTTPError, TimeoutError, ValueError, KeyError) as e:
            log.warning("judge0 run failed: %r", e)
            raise RunnerUnavailable(repr(e)) from e

    async def _run(self, client: httpx.AsyncClient, language: str, source: str) -> Execution:
        res = await client.post(
            f"{self.url}/submissions",
            params={"base64_encoded": "true", "wait": "false"},
            headers=self.headers,
            json={
                "language_id": LANGUAGE_IDS[language],
                "source_code": _encode(source),
                "cpu_time_limit": CPU_LIMIT_S,
                "wall_time_limit": CPU_LIMIT_S * 2,
                "memory_limit": MEMORY_LIMIT_KB,
                **({"compiler_options": "-std=c++20 -O1"} if language == "cpp" else {}),
            },
        )
        res.raise_for_status()
        token = res.json()["token"]
        while True:
            await asyncio.sleep(self.poll_s)
            res = await client.get(
                f"{self.url}/submissions/{token}",
                params={"base64_encoded": "true", "fields": "status_id,stdout,stderr,compile_output,message"},
                headers=self.headers,
            )
            res.raise_for_status()
            job = res.json()
            status = job["status_id"]
            if status not in _IN_PROGRESS:
                break
        if status in _INTERNAL:
            raise RunnerUnavailable(f"judge0 status {status}: {_decode(job.get('message'))}")
        out = _decode(job.get("stdout"))
        if status == _COMPILE_ERROR:
            return Execution("compile_error", out, clean_compiler_output(_decode(job.get("compile_output"))))
        if status == _TIMEOUT:
            return Execution("timeout", out)
        if status == _ACCEPTED:
            return Execution("finished", out)
        return Execution("crashed", out, _decode(job.get("stderr")) or _decode(job.get("message")))


def clean_compiler_output(text: str) -> str:
    """Drops the note about compiler flags and renames Java's file, so messages read as being about their code."""
    text = re.sub(r"^Main\.java:", "line ", text, flags=re.MULTILINE)
    text = re.sub(r"^solution\.cpp:(\d+):\d+: ", r"line \1: ", text, flags=re.MULTILINE)
    lines = [ln for ln in text.split("\n") if not ln.startswith(("Note: ", "solution.cpp: In "))]
    return "\n".join(lines).strip()
