"""Writes the program that runs a candidate's code on a problem's tests, in each language.

The program is one source file: the candidate's code, then a generated main. After each test it prints one line,
`<mark>{"i": 0, "out": ...}` or `<mark>{"i": 0, "error": "..."}`, where the mark is random so the candidate's own
prints can't be mistaken for results. Errors point at line numbers in the candidate's code, not in this file:
Python and JavaScript load it under its own file name, Java puts it first, and C++ uses #line.
"""

from __future__ import annotations

import json

from .coding import CPP_TYPES, Problem, camel


def build(p: Problem, language: str, code: str, mark: str) -> str:
    return {"python": _python, "javascript": _javascript, "java": _java, "cpp": _cpp}[language](p, code, mark)


# ---- Python and JavaScript: data goes in as JSON, types drive the conversion at run time ----------------


def _data(p: Problem) -> str:
    """The tests without their expected results, plus what the harness needs to call the code."""
    tests = [{k: v for k, v in t.items() if k in ("args", "ops", "ctor")} for t in p.tests]
    return json.dumps(
        {
            "kind": p.kind, "name": p.name, "types": [t for _, t in p.params], "returns": p.returns,
            "methods": {m.name: m.returns for m in p.methods}, "tests": tests,
        }
    )


_PYTHON_MAIN = r'''
import json as _json, sys as _sys, traceback as _traceback, types as _types
class ListNode:
    def __init__(self, val=0, next=None):
        self.val, self.next = val, next
class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val, self.left, self.right = val, left, right
class GraphNode:
    def __init__(self, val=0, neighbors=None):
        self.val, self.neighbors = val, neighbors if neighbors is not None else []

def _list(values, pos=-1):
    nodes = [ListNode(v) for v in values]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    if pos >= 0:
        nodes[-1].next = nodes[pos]
    return nodes

def _tree(values):
    if not values:
        return None
    root, i = TreeNode(values[0]), 1
    queue = [root]
    for node in queue:
        for side in ("left", "right"):
            if i < len(values):
                if values[i] is not None:
                    child = TreeNode(values[i])
                    setattr(node, side, child)
                    queue.append(child)
                i += 1
    return root

def _graph(adjacent):
    nodes = [GraphNode(i + 1) for i in range(len(adjacent))]
    for node, near in zip(nodes, adjacent):
        node.neighbors = [nodes[j - 1] for j in near]
    return nodes

def _load(type_, value, keep):
    if type_ == "list":
        return (_list(value) or [None])[0]
    if type_ == "list[]":
        return [(_list(v) or [None])[0] for v in value]
    if type_ == "cycle_list":
        keep[:] = _list(value["values"], value["pos"])
        return (keep or [None])[0]
    if type_ == "tree":
        return _tree(value)
    if type_ == "graph":
        keep[:] = _graph(value)
        return (keep or [None])[0]
    return value

def _dump(type_, value, keep):
    if type_ == "list":
        out = []
        while value is not None:
            out.append(value.val)
            value = value.next
            if len(out) > 10000:
                raise ValueError("the returned list never ends")
        return out
    if type_ == "cycle_node":
        return -1 if value is None else next((i for i, n in enumerate(keep) if n is value), "a node that isn't in the list")
    if type_ == "tree":
        out, queue = [], [value]
        for node in queue:
            if len(out) > 10000:
                raise ValueError("the returned tree never ends")
            out.append(None if node is None else node.val)
            if node is not None:
                queue += [node.left, node.right]
        while out and out[-1] is None:
            out.pop()
        return out
    if type_ == "graph":
        if value is None:
            return []
        seen, queue = {id(value): value}, [value]
        for node in queue:
            if any(node is original for original in keep):
                return "the original node, not a copy"
            for m in node.neighbors:
                if id(m) not in seen:
                    seen[id(m)] = m
                    queue.append(m)
        return [[m.val for m in n.neighbors] for n in sorted(queue, key=lambda n: n.val)]
    if type_ == "void":
        return None
    if type_ == "float" and isinstance(value, float) and value.is_integer():
        return int(value)
    return value

def _plain(value):
    if isinstance(value, (set, frozenset, tuple, map, filter, range)) or type(value).__name__ in ("deque", "dict_values", "dict_keys"):
        return list(value)
    return repr(value)

def _where(e):
    if isinstance(e, SyntaxError) and e.filename == "solution.py":
        return " (line %s)" % e.lineno
    lines = [f.lineno for f in _traceback.extract_tb(e.__traceback__) if f.filename == "solution.py"]
    return " (line %s)" % lines[-1] if lines else ""

def _emit(row):
    _sys.stdout.write("\n" + _MARK + _json.dumps(row, default=_plain) + "\n")
    _sys.stdout.flush()

def _run():
    scope = {"__name__": "solution", "ListNode": ListNode, "TreeNode": TreeNode, "GraphNode": GraphNode}
    # The usual interview imports, so nobody loses a run to a missing one.
    exec("import bisect, collections, functools, heapq, itertools, math, re, string\n"
         "from collections import Counter, OrderedDict, defaultdict, deque\n"
         "from functools import cache, lru_cache\nfrom typing import *", scope)
    # A real module, so dataclasses and pickling behave as they would in a file.
    module = _types.ModuleType("solution")
    module.__dict__.update(scope)
    _sys.modules["solution"] = module
    scope = module.__dict__
    _sys.setrecursionlimit(5000)
    try:
        exec(compile(_CODE, "solution.py", "exec"), scope)
        for name in ([_DATA["name"]] if _DATA["kind"] != "codec" else _DATA["methods"]):
            if name not in scope:
                raise NameError("%s isn't defined. Keep the name from the starter code." % name)
    except BaseException as e:
        _emit({"fatal": "%s: %s%s" % (type(e).__name__, getattr(e, "msg", None) or e, _where(e))})
        return
    for i, test in enumerate(_DATA["tests"]):
        keep = []
        try:
            if _DATA["kind"] == "class":
                obj, out = scope[_DATA["name"]](*test["ctor"]), []
                for name, *args in test["ops"]:
                    out.append(_dump(_DATA["methods"][name], getattr(obj, name)(*args), keep))
            elif _DATA["kind"] == "codec":
                text = scope["serialize"](_tree(test["args"][0]))
                if not isinstance(text, str):
                    raise TypeError("serialize must return a string")
                out = _dump("tree", scope["deserialize"](text), keep)
            else:
                args = [_load(t, a, keep) for t, a in zip(_DATA["types"], test["args"])]
                out = _dump(_DATA["returns"], scope[_DATA["name"]](*args), keep)
            _emit({"i": i, "out": out})
        except (Exception, SystemExit) as e:
            _emit({"i": i, "error": "%s: %s%s" % (type(e).__name__, e, _where(e))})

_run()
'''


def _python(p: Problem, code: str, mark: str) -> str:
    head = f"import json\n_MARK = {mark!r}\n_CODE = json.loads({json.dumps(code)!r})\n_DATA = json.loads({_data(p)!r})\n"
    return head + _PYTHON_MAIN


_JAVASCRIPT_MAIN = r"""
const vm = require("vm");
class ListNode { constructor(val = 0, next = null) { this.val = val; this.next = next; } }
class TreeNode { constructor(val = 0, left = null, right = null) { this.val = val; this.left = left; this.right = right; } }
class GraphNode { constructor(val = 0, neighbors = []) { this.val = val; this.neighbors = neighbors; } }
Object.assign(globalThis, { ListNode, TreeNode, GraphNode, require });

function list(values, pos = -1) {
  const nodes = values.map((v) => new ListNode(v));
  nodes.forEach((n, i) => { n.next = nodes[i + 1] ?? null; });
  if (pos >= 0) nodes[nodes.length - 1].next = nodes[pos];
  return nodes;
}
function tree(values) {
  if (!values.length) return null;
  const root = new TreeNode(values[0]), queue = [root];
  let i = 1;
  for (const node of queue) for (const side of ["left", "right"]) {
    if (i < values.length) {
      if (values[i] !== null) queue.push((node[side] = new TreeNode(values[i])));
      i++;
    }
  }
  return root;
}
function load(type, value, keep) {
  if (type === "list") return list(value)[0] ?? null;
  if (type === "list[]") return value.map((v) => list(v)[0] ?? null);
  if (type === "cycle_list") { keep.push(...list(value.values, value.pos)); return keep[0] ?? null; }
  if (type === "tree") return tree(value);
  if (type === "graph") {
    keep.push(...value.map((_, i) => new GraphNode(i + 1)));
    value.forEach((near, i) => { keep[i].neighbors = near.map((j) => keep[j - 1]); });
    return keep[0] ?? null;
  }
  return value;
}
function dump(type, value, keep) {
  if (type === "list") {
    const out = [];
    for (; value; value = value.next) { out.push(value.val); if (out.length > 10000) throw new Error("the returned list never ends"); }
    return out;
  }
  if (type === "cycle_node") {
    if (value === null || value === undefined) return -1;
    const at = keep.indexOf(value);
    return at < 0 ? "a node that isn't in the list" : at;
  }
  if (type === "tree") {
    const out = [], queue = [value];
    for (const node of queue) {
      if (out.length > 10000) throw new Error("the returned tree never ends");
      out.push(node ? node.val : null);
      if (node) queue.push(node.left, node.right);
    }
    while (out.length && out[out.length - 1] === null) out.pop();
    return out;
  }
  if (type === "graph") {
    if (!value) return [];
    const seen = new Set([value]);
    for (const node of seen) {
      if (keep.includes(node)) return "the original node, not a copy";
      node.neighbors.forEach((m) => seen.add(m));
    }
    return [...seen].sort((a, b) => a.val - b.val).map((n) => n.neighbors.map((m) => m.val));
  }
  if (type === "void") return null;
  if (value instanceof Set) return [...value];
  return value === undefined ? null : Number.isNaN(value) ? "NaN" : value;
}
const where = (e) => {
  const m = /solution\.js:(\d+)/.exec((e && e.stack) || "");
  return m ? ` (line ${m[1]})` : "";
};
const describe = (e) => (e instanceof Error || (e && e.name) ? `${e.name}: ${e.message}${where(e)}` : `threw ${String(e)}`);
const emit = (row) => require("fs").writeSync(1, "\n" + MARK + JSON.stringify(row) + "\n");
const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());

(() => {
  const found = {};
  try {
    vm.runInThisContext(CODE, { filename: "solution.js" });
    const names = DATA.kind === "class" ? [DATA.name] : DATA.kind === "codec" ? Object.keys(DATA.methods) : [camel(DATA.name)];
    for (const name of names) {
      // Looked up by script, because top-level const and class don't become properties of globalThis.
      found[name] = vm.runInThisContext(`typeof ${name} === "function" ? ${name} : null`);
      if (!found[name]) throw new Error(`${name} isn't defined. Keep the name from the starter code.`);
    }
  } catch (e) {
    emit({ fatal: describe(e) });
    return;
  }
  DATA.tests.forEach((test, i) => {
    const keep = [];
    try {
      let out;
      if (DATA.kind === "class") {
        const obj = new found[DATA.name](...test.ctor);
        out = test.ops.map(([name, ...args]) => dump(DATA.methods[name], obj[camel(name)](...args), keep));
      } else if (DATA.kind === "codec") {
        const text = found.serialize(tree(test.args[0]));
        if (typeof text !== "string") throw new TypeError("serialize must return a string");
        out = dump("tree", found.deserialize(text), keep);
      } else {
        out = dump(DATA.returns, found[camel(DATA.name)](...test.args.map((a, k) => load(DATA.types[k], a, keep))), keep);
      }
      emit({ i, out });
    } catch (e) {
      emit({ i, error: describe(e) });
    }
  });
})();
"""


def _javascript(p: Problem, code: str, mark: str) -> str:
    # The candidate's code runs in the global scope, so the harness keeps its own names inside a function.
    head = f"const MARK = {json.dumps(mark)}, CODE = {json.dumps(code)}, DATA = {_data(p)};\n"
    return "(function () {\n" + head + _JAVASCRIPT_MAIN + "})();\n"


# ---- Java and C++: each test becomes a typed call ------------------------------------------------------


def _node_text(values: list) -> str:
    """A tree, list or graph as text the harness parses at run time, such as "3,9,20,#,#,15,7"."""
    return ",".join("#" if v is None else str(v) for v in values)


_JAVA_MAIN = r"""
class ListNode {
    int val; ListNode next;
    ListNode() {} ListNode(int val) { this.val = val; } ListNode(int val, ListNode next) { this.val = val; this.next = next; }
}
class TreeNode {
    int val; TreeNode left, right;
    TreeNode() {} TreeNode(int val) { this.val = val; }
    TreeNode(int val, TreeNode left, TreeNode right) { this.val = val; this.left = left; this.right = right; }
}
class GraphNode {
    int val; java.util.List<GraphNode> neighbors = new java.util.ArrayList<>();
    GraphNode() {} GraphNode(int val) { this.val = val; }
}
class Main {
    interface Test { String run() throws Throwable; }
    static java.util.List<Object> keep = new java.util.ArrayList<>();
    static String[] parts(String s) { return s.isEmpty() ? new String[0] : s.split(","); }
    static ListNode list(String s, int pos) {
        java.util.List<ListNode> nodes = new java.util.ArrayList<>();
        for (String v : parts(s)) nodes.add(new ListNode(Integer.parseInt(v)));
        for (int i = 0; i + 1 < nodes.size(); i++) nodes.get(i).next = nodes.get(i + 1);
        if (pos >= 0) nodes.get(nodes.size() - 1).next = nodes.get(pos);
        keep.addAll(nodes);
        return nodes.isEmpty() ? null : nodes.get(0);
    }
    static TreeNode tree(String s) {
        String[] v = parts(s);
        if (v.length == 0) return null;
        TreeNode root = new TreeNode(Integer.parseInt(v[0]));
        java.util.ArrayDeque<TreeNode> queue = new java.util.ArrayDeque<>(java.util.List.of(root));
        for (int i = 1; i < v.length; ) {
            TreeNode n = queue.remove();
            if (!v[i].equals("#")) queue.add(n.left = new TreeNode(Integer.parseInt(v[i])));
            i++;
            if (i < v.length && !v[i].equals("#")) queue.add(n.right = new TreeNode(Integer.parseInt(v[i])));
            i++;
        }
        return root;
    }
    static GraphNode graph(int[][] near) {
        GraphNode[] nodes = new GraphNode[near.length];
        for (int i = 0; i < near.length; i++) nodes[i] = new GraphNode(i + 1);
        for (int i = 0; i < near.length; i++) for (int j : near[i]) nodes[i].neighbors.add(nodes[j - 1]);
        keep.addAll(java.util.Arrays.asList(nodes));
        return nodes.length == 0 ? null : nodes[0];
    }
    static String text(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 32 || c > 126) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
    static String join(Iterable<?> items) {
        StringBuilder b = new StringBuilder("[");
        for (Object o : items) { if (b.length() > 1) b.append(','); b.append(json(o)); }
        return b.append(']').toString();
    }
    static String json(Object o) {
        if (o == null) return "null";
        if (o instanceof String) return text((String) o);
        if (o instanceof Double) { double d = (Double) o; return d == Math.rint(d) && Math.abs(d) < 1e15 ? String.valueOf((long) d) : Double.isFinite(d) ? o.toString() : text(o.toString()); }
        if (o instanceof Iterable) return join((Iterable<?>) o);
        if (o.getClass().isArray()) {
            java.util.List<Object> items = new java.util.ArrayList<>();
            for (int i = 0; i < java.lang.reflect.Array.getLength(o); i++) items.add(java.lang.reflect.Array.get(o, i));
            return join(items);
        }
        return o.toString();
    }
    static String dumpList(ListNode n) {
        java.util.List<Integer> out = new java.util.ArrayList<>();
        for (; n != null; n = n.next) { out.add(n.val); if (out.size() > 10000) throw new IllegalStateException("the returned list never ends"); }
        return json(out);
    }
    static String dumpNode(ListNode n) {
        if (n == null) return "-1";
        for (int i = 0; i < keep.size(); i++) if (keep.get(i) == n) return "" + i;
        return text("a node that isn't in the list");
    }
    static String dumpTree(TreeNode root) {
        java.util.List<Object> out = new java.util.ArrayList<>();
        java.util.List<TreeNode> queue = new java.util.ArrayList<>();
        queue.add(root);
        for (int i = 0; i < queue.size(); i++) {
            if (i > 10000) throw new IllegalStateException("the returned tree never ends");
            TreeNode n = queue.get(i);
            out.add(n == null ? null : n.val);
            if (n != null) { queue.add(n.left); queue.add(n.right); }
        }
        while (!out.isEmpty() && out.get(out.size() - 1) == null) out.remove(out.size() - 1);
        return json(out);
    }
    static String dumpGraph(GraphNode start) {
        if (start == null) return "[]";
        java.util.List<GraphNode> queue = new java.util.ArrayList<>();
        java.util.Set<GraphNode> seen = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        queue.add(start); seen.add(start);
        for (int i = 0; i < queue.size(); i++) {
            for (Object k : keep) if (k == queue.get(i)) return text("the original node, not a copy");
            for (GraphNode m : queue.get(i).neighbors) if (seen.add(m)) queue.add(m);
        }
        queue.sort((a, b) -> Integer.compare(a.val, b.val));
        java.util.List<Object> out = new java.util.ArrayList<>();
        for (GraphNode n : queue) { java.util.List<Integer> near = new java.util.ArrayList<>(); for (GraphNode m : n.neighbors) near.add(m.val); out.add(near); }
        return json(out);
    }
    static void test(int i, Test t) {
        keep.clear();
        String row;
        try { row = "{\"i\":" + i + ",\"out\":" + t.run() + "}"; }
        catch (Throwable e) {
            String where = "";
            for (StackTraceElement f : e.getStackTrace()) {
                String c = f.getClassName();
                if (!c.startsWith("java.") && !c.startsWith("jdk.") && !c.startsWith("Main")) { where = " (line " + f.getLineNumber() + ")"; break; }
            }
            String m = e.getMessage();
            row = "{\"i\":" + i + ",\"error\":" + text(e.getClass().getSimpleName() + (m == null ? "" : ": " + m) + where) + "}";
        }
        System.out.println("\n" + MARK + row);
        System.out.flush();
    }
    static final String MARK = "@@MARK@@";
    public static void main(String[] a) {
@@TESTS@@
    }
}
"""


def _java_value(type_: str, v: object) -> str:
    if type_ in ("int", "float", "bool", "str"):
        return json.dumps(v)
    if type_ == "int[]":
        return "new int[]{" + ", ".join(map(str, v)) + "}"
    if type_ == "str[]":
        return "new String[]{" + ", ".join(map(json.dumps, v)) + "}"
    if type_ == "int[][]":
        return "new int[][]{" + ", ".join("{" + ", ".join(map(str, row)) + "}" for row in v) + "}"
    if type_ == "list":
        return f'list("{_node_text(v)}", -1)'
    if type_ == "list[]":
        return "new ListNode[]{" + ", ".join(f'list("{_node_text(x)}", -1)' for x in v) + "}"
    if type_ == "cycle_list":
        return f'list("{_node_text(v["values"])}", {v["pos"]})'
    if type_ == "tree":
        return f'tree("{_node_text(v)}")'
    if type_ == "graph":
        return f"graph({_java_value('int[][]', v)})"
    raise ValueError(type_)


_DUMP = {"list": "dumpList", "cycle_node": "dumpNode", "tree": "dumpTree", "graph": "dumpGraph"}


def _java(p: Problem, code: str, mark: str) -> str:
    rows = []
    for i, t in enumerate(p.tests):
        if p.kind == "class":
            by_name = {m.name: m for m in p.methods}
            body = [f"{p.name} o = new {p.name}({', '.join(_java_value(ty, v) for (_, ty), v in zip(p.params, t['ctor']))});",
                    "java.util.List<Object> r = new java.util.ArrayList<>();"]
            for name, *args in t["ops"]:
                m = by_name[name]
                call = f"o.{camel(name)}({', '.join(_java_value(ty, v) for (_, ty), v in zip(m.params, args))})"
                body.append(f"{call}; r.add(null);" if m.returns == "void" else f"r.add({call});")
            rows.append(f"        test({i}, () -> {{ {' '.join(body)} return json(r); }});")
        elif p.kind == "codec":
            rows.append(f"        test({i}, () -> {{ Codec c = new Codec(); return dumpTree(c.deserialize(c.serialize({_java_value('tree', t['args'][0])}))); }});")
        else:
            args = ", ".join(_java_value(ty, v) for (_, ty), v in zip(p.params, t["args"]))
            rows.append(f"        test({i}, () -> {_DUMP.get(p.returns, 'json')}(new Solution().{camel(p.name)}({args})));")
    # The candidate's code stays first, so compiler line numbers match the editor.
    code = code.replace("public class ", "class ")
    return code + "\n" + _JAVA_MAIN.replace("@@MARK@@", mark).replace("@@TESTS@@", "\n".join(rows))


_CPP_HEAD = r"""
#include <algorithm>
#include <array>
#include <bitset>
#include <climits>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <functional>
#include <iostream>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <numeric>
#include <optional>
#include <queue>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <string>
#include <string_view>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>
using namespace std;
struct ListNode { int val; ListNode* next; ListNode(int v = 0, ListNode* n = nullptr) : val(v), next(n) {} };
struct TreeNode { int val; TreeNode *left, *right; TreeNode(int v = 0, TreeNode* l = nullptr, TreeNode* r = nullptr) : val(v), left(l), right(r) {} };
struct GraphNode { int val; vector<GraphNode*> neighbors; GraphNode(int v = 0) : val(v) {} };
#line 1 "solution.cpp"
"""

_CPP_MAIN = r"""
#line 1 "tests.cpp"
namespace harness {
vector<void*> keep;
vector<string> parts(const string& s) { vector<string> out; string v; stringstream in(s); while (getline(in, v, ',')) out.push_back(v); return out; }
ListNode* list(const string& s, int pos = -1) {
    vector<ListNode*> nodes;
    for (auto& v : parts(s)) nodes.push_back(new ListNode(stoi(v)));
    for (size_t i = 0; i + 1 < nodes.size(); i++) nodes[i]->next = nodes[i + 1];
    if (pos >= 0) nodes.back()->next = nodes[pos];
    keep.insert(keep.end(), nodes.begin(), nodes.end());
    return nodes.empty() ? nullptr : nodes[0];
}
TreeNode* tree(const string& s) {
    auto v = parts(s);
    if (v.empty()) return nullptr;
    auto* root = new TreeNode(stoi(v[0]));
    vector<TreeNode*> queue{root};
    size_t i = 1;
    for (size_t q = 0; i < v.size(); q++)
        for (int side = 0; side < 2 && i < v.size(); side++, i++)
            if (v[i] != "#") { auto* n = new TreeNode(stoi(v[i])); (side ? queue[q]->right : queue[q]->left) = n; queue.push_back(n); }
    return root;
}
GraphNode* graph(const vector<vector<int>>& near) {
    vector<GraphNode*> nodes;
    for (size_t i = 0; i < near.size(); i++) nodes.push_back(new GraphNode(int(i) + 1));
    for (size_t i = 0; i < near.size(); i++) for (int j : near[i]) nodes[i]->neighbors.push_back(nodes[j - 1]);
    keep.insert(keep.end(), nodes.begin(), nodes.end());
    return nodes.empty() ? nullptr : nodes[0];
}
string json(bool v) { return v ? "true" : "false"; }
string json(int v) { return to_string(v); }
string json(double v) {
    if (!isfinite(v)) return "\"" + to_string(v) + "\"";
    ostringstream out; out.precision(15); out << v; return out.str();
}
string json(const string& s) {
    string out = "\"";
    for (unsigned char c : s) {
        if (c == '"' || c == '\\') { out += '\\'; out += char(c); }
        else if (c < 32 || c > 126) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); out += b; }
        else out += char(c);
    }
    return out + "\"";
}
template <class T> string json(const vector<T>& v) {
    string out = "[";
    for (size_t i = 0; i < v.size(); i++) out += (i ? "," : "") + json(v[i]);
    return out + "]";
}
string json(TreeNode* root) {
    vector<string> out; vector<TreeNode*> queue{root};
    for (size_t i = 0; i < queue.size(); i++) {
        if (i > 10000) throw runtime_error("the returned tree never ends");
        auto* n = queue[i];
        out.push_back(n ? to_string(n->val) : "null");
        if (n) { queue.push_back(n->left); queue.push_back(n->right); }
    }
    while (!out.empty() && out.back() == "null") out.pop_back();
    string s = "[";
    for (size_t i = 0; i < out.size(); i++) s += (i ? "," : "") + out[i];
    return s + "]";
}
string json(ListNode* n) {
    vector<int> out;
    for (; n; n = n->next) { out.push_back(n->val); if (out.size() > 10000) throw runtime_error("the returned list never ends"); }
    return json(out);
}
string json(GraphNode* start) {
    if (!start) return "[]";
    vector<GraphNode*> queue{start}; set<GraphNode*> seen{start};
    for (size_t i = 0; i < queue.size(); i++) {
        if (find(keep.begin(), keep.end(), (void*)queue[i]) != keep.end()) return "\"the original node, not a copy\"";
        auto near = queue[i]->neighbors;
        for (auto* m : near) if (seen.insert(m).second) queue.push_back(m);
    }
    sort(queue.begin(), queue.end(), [](auto* a, auto* b) { return a->val < b->val; });
    vector<vector<int>> out;
    for (auto* n : queue) { out.emplace_back(); for (auto* m : n->neighbors) out.back().push_back(m->val); }
    return json(out);
}
string position(ListNode* n) {
    if (!n) return "-1";
    auto at = find(keep.begin(), keep.end(), (void*)n);
    return at == keep.end() ? "\"a node that isn't in the list\"" : to_string(at - keep.begin());
}
void test(int i, const function<string()>& run) {
    keep.clear();
    string row;
    try { row = "\"out\":" + run(); }
    catch (const exception& e) { row = "\"error\":" + json(string(e.what())); }
    catch (...) { row = "\"error\":\"threw something that isn't an exception\""; }
    cout << "\n@@MARK@@{\"i\":" << i << "," << row << "}" << endl;
}
}
int main() {
@@TESTS@@
}
"""


def _cpp_value(type_: str, v: object) -> str:
    if type_ in ("int", "float", "bool"):
        return json.dumps(v)
    if type_ == "str":
        return f"string({json.dumps(v)})"
    if type_ == "int[]":
        return "vector<int>{" + ", ".join(map(str, v)) + "}"
    if type_ == "str[]":
        return "vector<string>{" + ", ".join(_cpp_value("str", x) for x in v) + "}"
    if type_ == "int[][]":
        return "vector<vector<int>>{" + ", ".join(_cpp_value("int[]", x) for x in v) + "}"
    if type_ == "list":
        return f'harness::list("{_node_text(v)}")'
    if type_ == "list[]":
        return "vector<ListNode*>{" + ", ".join(_cpp_value("list", x) for x in v) + "}"
    if type_ == "cycle_list":
        return f'harness::list("{_node_text(v["values"])}", {v["pos"]})'
    if type_ == "tree":
        return f'harness::tree("{_node_text(v)}")'
    if type_ == "graph":
        return f"harness::graph({_cpp_value('int[][]', v)})"
    raise ValueError(type_)


def _cpp(p: Problem, code: str, mark: str) -> str:
    def call(target: str, params, args, tag: str) -> tuple[str, str]:
        """Arguments go into variables first, because starters take vectors and strings by reference."""
        names = [f"a{tag}_{k}" for k in range(len(args))]
        setup = " ".join(f"{CPP_TYPES[ty]} {n} = {_cpp_value(ty, v)};" for n, (_, ty), v in zip(names, params, args))
        return setup, f"{target}({', '.join(names)})"

    rows = []
    for i, t in enumerate(p.tests):
        if p.kind == "class":
            by_name = {m.name: m for m in p.methods}
            names = [f"c_{k}" for k in range(len(t["ctor"]))]
            setup = " ".join(f"{CPP_TYPES[ty]} {n} = {_cpp_value(ty, v)};" for n, (_, ty), v in zip(names, p.params, t["ctor"]))
            body = [setup, f"{p.name} o{'(' + ', '.join(names) + ')' if names else ''};", 'string r = "[";']
            for k, (name, *args) in enumerate(t["ops"]):
                m = by_name[name]
                pre, expr = call(f"o.{camel(name)}", m.params, args, str(k))
                comma = '"," + ' if k else ""
                body.append(f'{pre} {expr}; r += {comma}string("null");' if m.returns == "void" else f"{pre} r += {comma}harness::json({expr});")
            rows.append(f"    harness::test({i}, [] {{ {' '.join(body)} return r + \"]\"; }});")
        elif p.kind == "codec":
            tree = _cpp_value("tree", t["args"][0])
            rows.append(f"    harness::test({i}, [] {{ Codec c; string s = c.serialize({tree}); return harness::json(c.deserialize(s)); }});")
        else:
            setup, expr = call(f"Solution().{camel(p.name)}", p.params, t["args"], "")
            dump = "harness::position" if p.returns == "cycle_node" else "harness::json"
            rows.append(f"    harness::test({i}, [] {{ {setup} return {dump}({expr}); }});")
    return _CPP_HEAD.lstrip() + code + "\n" + _CPP_MAIN.replace("@@MARK@@", mark).replace("@@TESTS@@", "\n".join(rows))
