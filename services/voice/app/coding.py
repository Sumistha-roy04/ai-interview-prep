"""Coding problems for the live editor: signatures, starter code and test cases, and how results are checked.

`data/coding_problems.json` describes each coding question once, in a language-neutral way. From that this module
writes the starter code in every language; `harness.py` writes the program that runs the candidate's code on the
tests. Test cases marked `sample` are shown to the candidate. The others are only counted, but the interviewer is
told what the failing ones have in common ("duplicates"), so they can ask about it.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

PROBLEMS_PATH = Path(__file__).parent / "data" / "coding_problems.json"
LANGUAGES = {"python": "Python", "javascript": "JavaScript", "java": "Java", "cpp": "C++"}
MAX_CODE_CHARS = 8000

Param = tuple[str, str]  # name, type


@dataclass(frozen=True)
class Method:
    name: str
    params: tuple[Param, ...]
    returns: str


@dataclass(frozen=True)
class Problem:
    """`kind`: "function", "class" (a data structure driven by a list of calls) or "codec" (serialize a tree and back)."""

    id: str
    kind: str
    name: str
    params: tuple[Param, ...]  # of the function, or of the class's constructor
    returns: str
    methods: tuple[Method, ...]
    compare: str
    tests: tuple[dict, ...] = field(repr=False)

    @property
    def samples(self) -> list[dict]:
        return [{"input": self.describe_input(t), "expected": show(t["expect"])} for t in self.tests if t.get("sample")]

    def describe_input(self, test: dict) -> str:
        if self.kind == "class":
            calls = [f"{self.name}({', '.join(show(a) for a in test['ctor'])})"]
            calls += [f"{op[0]}({', '.join(show(a) for a in op[1:])})" for op in test["ops"]]
            return ", ".join(calls)
        return ", ".join(f"{name} = {show(arg)}" for (name, _), arg in zip(self.params, test["args"]))


def show(value: object) -> str:
    if isinstance(value, dict):  # a linked list with a cycle
        back = f"tail links to index {value['pos']}" if value["pos"] >= 0 else "no cycle"
        return f"{json.dumps(value['values'])} ({back})"
    return json.dumps(value)


def _params(raw: list) -> tuple[Param, ...]:
    return tuple((n, t) for n, t in raw)


def _problem(pid: str, p: dict) -> Problem:
    if p.get("codec"):
        methods = (Method("serialize", (("root", "tree"),), "str"), Method("deserialize", (("data", "str"),), "tree"))
        return Problem(pid, "codec", "Codec", (("root", "tree"),), "tree", methods, "exact", tuple(p["tests"]))
    if "class" in p:
        methods = tuple(Method(n, _params(ps), r) for n, ps, r in p["methods"])
        return Problem(pid, "class", p["class"], _params(p["ctor"]), "void", methods, "exact", tuple(p["tests"]))
    return Problem(pid, "function", p["name"], _params(p["params"]), p["returns"], (), p.get("compare", "exact"), tuple(p["tests"]))


@lru_cache
def load_problems() -> dict[str, Problem]:
    return {pid: _problem(pid, p) for pid, p in json.loads(PROBLEMS_PATH.read_text())["problems"].items()}


def problem_for(question_id: str | None) -> Problem | None:
    return load_problems().get(question_id or "")


# ---- comparing results --------------------------------------------------------------------------------


def _key(v: object) -> str:
    return json.dumps(v)


def matches(compare: str, got: object, expected: object) -> bool:
    if compare == "unordered" and isinstance(got, list):
        return sorted(got, key=_key) == sorted(expected, key=_key)
    if compare == "groups" and isinstance(got, list) and all(isinstance(g, list) for g in got):
        return sorted((sorted(g, key=_key) for g in got), key=_key) == sorted((sorted(g, key=_key) for g in expected), key=_key)
    if isinstance(got, bool) != isinstance(expected, bool):
        return False
    return got == expected


# ---- starter code -------------------------------------------------------------------------------------


def camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(w.capitalize() for w in rest)


JAVA_TYPES = {
    "int": "int", "float": "double", "bool": "boolean", "str": "String", "void": "void",
    "int[]": "int[]", "str[]": "String[]", "int[][]": "int[][]", "str[][]": "List<List<String>>",
    "list": "ListNode", "list[]": "ListNode[]", "cycle_list": "ListNode", "cycle_node": "ListNode",
    "tree": "TreeNode", "graph": "GraphNode",
}
CPP_TYPES = {
    "int": "int", "float": "double", "bool": "bool", "str": "string", "void": "void",
    "int[]": "vector<int>", "str[]": "vector<string>", "int[][]": "vector<vector<int>>", "str[][]": "vector<vector<string>>",
    "list": "ListNode*", "list[]": "vector<ListNode*>", "cycle_list": "ListNode*", "cycle_node": "ListNode*",
    "tree": "TreeNode*", "graph": "GraphNode*",
}
PYTHON_TYPES = {
    "int": "int", "float": "float", "bool": "bool", "str": "str", "void": "None",
    "int[]": "list[int]", "str[]": "list[str]", "int[][]": "list[list[int]]", "str[][]": "list[list[str]]",
    "list": "ListNode | None", "list[]": "list[ListNode | None]", "cycle_list": "ListNode | None",
    "cycle_node": "ListNode | None", "tree": "TreeNode | None", "graph": "GraphNode | None",
}
JAVA_DEFAULTS = {"int": "0", "float": "0", "bool": "false", "str": '""', "int[][]": "new int[0][]"}

_NODES = {
    "ListNode": (("list", "list[]", "cycle_list", "cycle_node"), "val, next"),
    "TreeNode": (("tree",), "val, left, right"),
    "GraphNode": (("graph",), "val, neighbors"),
}


def _used_types(p: Problem) -> set[str]:
    used = {t for _, t in p.params} | {p.returns}
    for m in p.methods:
        used |= {t for _, t in m.params} | {m.returns}
    return used


def _node_note(p: Problem, comment: str) -> str:
    used = _used_types(p)
    lines = [f"{comment} {name} is defined for you, with fields {fields}.\n" for name, (types, fields) in _NODES.items() if used & set(types)]
    if "cycle_node" in used:
        lines.append(f"{comment} Return the node where the cycle starts, or nothing if there is no cycle.\n")
    return "".join(lines)


def _python(p: Problem) -> str:
    def sig(name: str, params: tuple[Param, ...], returns: str | None, indent: str = "", method: bool = False) -> str:
        args = (["self"] if method else []) + [f"{n}: {PYTHON_TYPES[t]}" for n, t in params]
        arrow = f" -> {PYTHON_TYPES[returns]}" if returns else ""
        return f"{indent}def {name}({', '.join(args)}){arrow}:\n{indent}    pass\n"

    note = _node_note(p, "#")
    if p.kind == "function":
        return note + sig(p.name, p.params, p.returns)
    if p.kind == "codec":
        return note + "\n\n".join(sig(m.name, m.params, m.returns) for m in p.methods)
    parts = [sig("__init__", p.params, None, "    ", True)] + [sig(m.name, m.params, m.returns, "    ", True) for m in p.methods]
    return f"{note}class {p.name}:\n" + "\n".join(parts)


def _javascript(p: Problem) -> str:
    def args(params: tuple[Param, ...]) -> str:
        return ", ".join(camel(n) for n, _ in params)

    note = _node_note(p, "//")
    if p.kind == "function":
        return f"{note}function {camel(p.name)}({args(p.params)}) {{\n\n}}\n"
    if p.kind == "codec":
        return note + "\n".join(f"function {m.name}({args(m.params)}) {{\n\n}}\n" for m in p.methods)
    parts = [f"    constructor({args(p.params)}) {{\n\n    }}\n"]
    parts += [f"    {camel(m.name)}({args(m.params)}) {{\n\n    }}\n" for m in p.methods]
    return f"{note}class {p.name} {{\n" + "\n".join(parts) + "}\n"


def _java(p: Problem) -> str:
    def method(name: str, params: tuple[Param, ...], returns: str) -> str:
        args = ", ".join(f"{JAVA_TYPES[t]} {camel(n)}" for n, t in params)
        body = "" if returns == "void" else f"        return {JAVA_DEFAULTS.get(returns, 'null')};"
        return f"    public {JAVA_TYPES[returns]} {camel(name)}({args}) {{\n{body}\n    }}\n"

    head = "import java.util.*;\n\n" + _node_note(p, "//")
    if p.kind == "function":
        return f"{head}class Solution {{\n{method(p.name, p.params, p.returns)}}}\n"
    parts = [method(m.name, m.params, m.returns) for m in p.methods]
    if p.kind == "class":
        args = ", ".join(f"{JAVA_TYPES[t]} {camel(n)}" for n, t in p.params)
        parts.insert(0, f"    public {p.name}({args}) {{\n\n    }}\n")
    return f"{head}class {p.name} {{\n" + "\n".join(parts) + "}\n"


def _cpp(p: Problem) -> str:
    def args(params: tuple[Param, ...]) -> str:
        by_ref = ("vector", "string")
        return ", ".join(f"{CPP_TYPES[t]}{'&' if CPP_TYPES[t].startswith(by_ref) else ''} {camel(n)}" for n, t in params)

    def method(name: str, params: tuple[Param, ...], returns: str) -> str:
        body = "" if returns == "void" else "        return {};"
        return f"    {CPP_TYPES[returns]} {camel(name)}({args(params)}) {{\n{body}\n    }}\n"

    head = "// The standard library is already included.\n" + _node_note(p, "//")
    if p.kind == "function":
        return f"{head}class Solution {{\npublic:\n{method(p.name, p.params, p.returns)}}};\n"
    parts = [method(m.name, m.params, m.returns) for m in p.methods]
    if p.kind == "class":
        parts.insert(0, f"    {p.name}({args(p.params)}) {{\n\n    }}\n")
    return f"{head}class {p.name} {{\npublic:\n" + "\n".join(parts) + "};\n"


_STARTERS = {"python": _python, "javascript": _javascript, "java": _java, "cpp": _cpp}


def starter(p: Problem, language: str) -> str:
    return _STARTERS[language](p)


def written_chars(p: Problem, language: str, code: str) -> int:
    """How much the candidate has written themselves: characters beyond the starter code, ignoring whitespace."""
    squash = re.compile(r"\s+")
    return max(0, len(squash.sub("", code)) - len(squash.sub("", starter(p, language))))


def is_started(p: Problem, language: str, code: str) -> bool:
    squash = re.compile(r"\s+")
    return squash.sub("", code) not in ("", squash.sub("", starter(p, language)))


def for_browser(p: Problem, prompt: str) -> dict:
    """What the candidate sees. Hidden tests are only counted."""
    return {
        "question_id": p.id,
        "prompt": prompt,
        "samples": p.samples,
        "hidden_tests": sum(1 for t in p.tests if not t.get("sample")),
        "starters": {lang: starter(p, lang) for lang in LANGUAGES},
    }
