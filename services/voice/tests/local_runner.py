"""Runs harness programs with the compilers on this machine instead of Judge0. For tests only: there's no sandbox."""

import asyncio
import shutil
import tempfile
from pathlib import Path

from app.runner import Execution, clean_compiler_output

FILES = {"python": "main.py", "javascript": "main.js", "java": "Main.java", "cpp": "main.cpp"}
COMPILE = {"java": ["javac", "-J-Xshare:auto", "Main.java"], "cpp": ["g++", "-std=c++20", "-O0", "main.cpp", "-o", "main"]}
RUN = {"python": ["python3", "main.py"], "javascript": ["node", "main.js"], "java": ["java", "-XX:TieredStopAtLevel=1", "Main"], "cpp": ["./main"]}
NEEDS = {"python": "python3", "javascript": "node", "java": "javac", "cpp": "g++"}


def available(language: str) -> bool:
    return shutil.which(NEEDS[language]) is not None


async def _call(cmd, cwd, timeout):
    proc = await asyncio.create_subprocess_exec(*cmd, cwd=cwd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    chunks = []

    async def read():
        while data := await proc.stdout.read(65536):
            chunks.append(data)

    timed_out = False
    try:
        _, err, _ = await asyncio.wait_for(asyncio.gather(read(), proc.stderr.read(), proc.wait()), timeout)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        err, timed_out = b"", True
    return proc.returncode, b"".join(chunks).decode(errors="replace"), err.decode(errors="replace"), timed_out


async def execute(language: str, source: str, timeout: float = 10) -> Execution:
    with tempfile.TemporaryDirectory() as cwd:
        Path(cwd, FILES[language]).write_text(source)
        if language in COMPILE:
            code, _, err, _ = await _call(COMPILE[language], cwd, 60)
            if code:
                return Execution("compile_error", "", clean_compiler_output(err))
        code, out, err, timed_out = await _call(RUN[language], cwd, timeout)
    if timed_out:
        return Execution("timeout", out)
    return Execution("finished", out) if code == 0 else Execution("crashed", out, err)
