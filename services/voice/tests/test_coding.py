import asyncio
import base64
import json

import httpx
import pytest

from app.coding import LANGUAGES, for_browser, is_started, load_problems, matches, problem_for, starter
from app.question_bank import load_bank
from app.runner import Execution, Judge0, RunnerUnavailable, clean_compiler_output, run_tests

from .local_runner import available, execute
from .reference_solutions import SOLUTIONS
from .shape_solutions import BY_LANGUAGE

PROBLEMS = load_problems()


async def run_all(language, solutions):
    slots = asyncio.Semaphore(4)

    async def one(pid, code):
        async with slots:
            return pid, await run_tests(PROBLEMS[pid], language, code, execute)

    return dict(await asyncio.gather(*(one(pid, code) for pid, code in solutions.items())))


def test_every_coding_question_has_a_problem_with_samples_and_hidden_tests():
    assert set(PROBLEMS) == {q.id for q in load_bank() if q.round_type == "coding"}
    for p in PROBLEMS.values():
        assert p.samples and any(t.get("label") for t in p.tests), p.id
        assert all(bool(t.get("sample")) != bool(t.get("label")) for t in p.tests), p.id


@pytest.mark.asyncio
async def test_expected_results_agree_with_a_correct_solution():
    assert set(SOLUTIONS) == set(PROBLEMS)
    results = await run_all("python", SOLUTIONS)
    assert {pid: (r.status, r.failing, r.message) for pid, r in results.items() if not r.all_passed} == {}


@pytest.mark.asyncio
@pytest.mark.parametrize("language", ["javascript", "java", "cpp"])
async def test_correct_solutions_pass_in_every_language(language):
    if not available(language):
        pytest.skip(f"no {language} here")
    results = await run_all(language, BY_LANGUAGE[language])
    assert {pid: (r.status, r.failing, r.message) for pid, r in results.items() if not r.all_passed} == {}


BROKEN = {
    # language: (doesn't compile, throws on line 3, never ends)
    "python": ("def two_sum(nums, target):\n    x = = 1\n", "def two_sum(nums, target):\n    x = []\n    return x[5]\n", "def two_sum(nums, target):\n    while True: pass\n"),
    "javascript": ("function twoSum(nums) {\n  let = = 1;\n}", "function twoSum(nums) {\n  const x = null;\n  return x.y;\n}", "function twoSum() { while (true) {} }"),
    "java": ("class Solution {\n  int[] twoSum(int[] a, int t) { return 1; }\n}", "class Solution {\n  int[] twoSum(int[] a, int t) {\n    return new int[]{a[99]};\n  }\n}", "class Solution { int[] twoSum(int[] a, int t) { while (true) {} } }"),
    "cpp": ("class Solution { public:\n  vector<int> twoSum(vector<int>& a, int t) { return \"x\"; }\n};", "class Solution { public:\n  vector<int> twoSum(vector<int>& a, int t) {\n    return {a.at(99)};\n  }\n};", "class Solution { public: vector<int> twoSum(vector<int>& a, int t) { for (volatile int i = 0;; i = i + 1) {} } };"),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("language", LANGUAGES)
async def test_broken_code_is_explained_with_its_own_line_numbers(language):
    if not available(language):
        pytest.skip(f"no {language} here")
    p = PROBLEMS["co-arrays-hashing-1"]

    async def impatient(lang, source):
        return await execute(lang, source, timeout=2)

    bad, throws, endless = await asyncio.gather(*(run_tests(p, language, code, impatient) for code in BROKEN[language]))
    assert bad.status == "compile_error" and "line 2" in bad.message and bad.passed == 0
    assert throws.status == "finished" and throws.passed == 0 and throws.tests[0]["error"]
    if language != "cpp":  # C++ exceptions don't carry a line
        assert "line 3" in throws.tests[0]["error"]
    assert endless.status == "timeout" and endless.tests[0]["error"] == "Took too long" and endless.tests[1]["error"] == "Didn't run"


@pytest.mark.asyncio
async def test_hidden_tests_are_not_revealed_but_the_interviewer_hears_what_failed():
    p = PROBLEMS["co-arrays-hashing-1"]
    # Works unless the same value is used twice.
    code = "def two_sum(nums, target):\n    print('hi', nums)\n    for i, a in enumerate(nums):\n        if target - a in nums and target - a != a:\n            return [i, nums.index(target - a)]\n"
    r = await run_tests(p, "python", code, execute)
    assert (r.passed, r.total) == (4, 6) and r.failing == ["the same value twice", "zeros"]
    sent = r.for_browser()
    assert sent["tests"][0] == {"passed": True, "sample": True, "input": "nums = [2, 7, 11, 15], target = 9", "expected": "[0, 1]", "got": "[0, 1]", "printed": "hi [2, 7, 11, 15]"}
    assert sent["tests"][2] == {"passed": False, "sample": False}
    assert "same value" not in json.dumps(sent)


@pytest.mark.asyncio
async def test_a_program_that_quits_early_does_not_pass():
    r = await run_tests(PROBLEMS["co-arrays-hashing-1"], "python", "import os\ndef two_sum(nums, target):\n    os._exit(0)\n", execute)
    assert r.status == "crashed" and r.passed == 0 and r.message


def test_browser_gets_starters_but_no_hidden_inputs():
    p = problem_for("co-stack-2")
    sent = for_browser(p, "Design a stack")
    assert set(sent["starters"]) == set(LANGUAGES) and sent["hidden_tests"] == 3 and len(sent["samples"]) == 1
    assert "minimum pushed twice" not in json.dumps(sent)
    assert problem_for("be-project-1") is None and problem_for(None) is None


def test_starter_code_counts_as_not_started():
    p = PROBLEMS["co-trees-1"]
    code = starter(p, "python")
    assert not is_started(p, "python", code + "\n\n") and is_started(p, "python", code.replace("pass", "return 1"))


def test_answers_in_any_order_only_where_the_problem_allows_it():
    assert matches("unordered", [1, 0], [0, 1]) and not matches("exact", [1, 0], [0, 1])
    assert matches("groups", [["b", "a"], ["c"]], [["c"], ["a", "b"]]) and not matches("groups", [["a"], ["b"]], [["a", "b"]])
    assert not matches("exact", 1, True) and matches("exact", 2.0, 2) and not matches("unordered", None, [1])


# ---- the Judge0 client ---------------------------------------------------------------------------------


def b64(s):
    return base64.b64encode(s.encode()).decode()


def judge0(jobs, key="", url="https://judge.example", seen=None):
    """A Judge0 that answers each poll with the next item in `jobs`."""

    def handle(req):
        if seen is not None:
            seen.append(req)
        if req.method == "POST":
            return httpx.Response(201, json={"token": "t1"})
        return httpx.Response(200, json=jobs.pop(0)) if jobs else httpx.Response(429)

    return Judge0(url, key, httpx.AsyncClient(transport=httpx.MockTransport(handle)), poll_s=0)


@pytest.mark.asyncio
async def test_judge0_polls_until_the_job_is_done():
    seen = []
    j = judge0([{"status_id": 1}, {"status_id": 2}, {"status_id": 3, "stdout": b64("héllo")}], "k", seen=seen)
    assert await j("java", "class Main {}") == Execution("finished", "héllo")
    body = json.loads(seen[0].content)
    assert body["language_id"] == 91 and base64.b64decode(body["source_code"]) == b"class Main {}"
    assert seen[0].headers["x-auth-token"] == "k" and len(seen) == 4


@pytest.mark.asyncio
@pytest.mark.parametrize("job,want", [
    ({"status_id": 5, "stdout": None}, Execution("timeout")),
    ({"status_id": 6, "compile_output": b64("Main.java:3: error: ';' expected")}, Execution("compile_error", "", "line 3: error: ';' expected")),
    ({"status_id": 11, "stderr": b64("boom")}, Execution("crashed", "", "boom")),
])
async def test_judge0_outcomes(job, want):
    assert await judge0([job])("java", "x") == want


@pytest.mark.asyncio
async def test_judge0_problems_are_not_blamed_on_the_code():
    with pytest.raises(RunnerUnavailable):
        await judge0([])("java", "x")  # rate limited
    with pytest.raises(RunnerUnavailable):
        await judge0([{"status_id": 13, "message": None}])("java", "x")


def test_rapidapi_uses_its_own_headers():
    assert set(Judge0("https://judge0-ce.p.rapidapi.com", "k").headers) == {"X-RapidAPI-Key", "X-RapidAPI-Host"}
    assert Judge0("https://ce.judge0.com").headers == {}


def test_compiler_output_reads_as_line_numbers():
    assert clean_compiler_output("solution.cpp: In member function 'x':\nsolution.cpp:2:9: error: nope") == "line 2: error: nope"
