/** Short exercises written by hand, so a plan costs no model calls and never teaches something made up. */
import type { RubricKey } from "@/lib/dashboard/types";

const TOPICS: Record<string, string> = {
  arrays_hashing: "Write two-sum and group-anagrams from memory. For each, say what the hash map stores and what it saves over two loops.",
  binary_search: "Write binary search from memory, then the version that finds the first match. Check both on an empty list and on one element.",
  dynamic_programming: "Take climbing stairs and coin change. Write the state, the recurrence and the base case in words before any code.",
  graphs: "Write BFS and DFS from memory with a visited set. Say when you'd pick each and what the time and space cost is.",
  heap: "Explain how to keep the top k items with a heap of size k, then write it. Compare it with sorting.",
  intervals: "Merge a list of overlapping intervals on paper. Say why you sort first and by what.",
  linked_list: "Reverse a linked list, then find its middle with slow and fast pointers. Draw the pointers at each step.",
  sliding_window: "Solve longest substring without repeats. Say exactly when the window grows and when it shrinks.",
  stack: "Solve valid parentheses, then next greater element. Say what is on the stack at each step.",
  trees: "Write all three depth-first orders and a level-order traversal. Then check whether a tree is a valid search tree.",
  two_pointers: "Solve two-sum on a sorted list and container with most water. Say why it's safe to move each pointer.",
  cloud_devops: "Explain containers against virtual machines, then walk through what happens from a git push to a running release.",
  concurrency: "Explain a race condition with a bank balance, then fix it with a lock. Name the four conditions for deadlock.",
  dbms: "Explain ACID with a money transfer. Then say what an index speeds up, what it slows down, and when it isn't used.",
  dsa_concepts: "For arrays, linked lists, hash maps, trees and heaps, say the cost of lookup, insert and delete, and one real use of each.",
  networks: "Talk through what happens when you open a web page: DNS, TCP, TLS, then HTTP. Then compare TCP with UDP.",
  oop: "Explain the four OOP principles with one example from your own code. Then compare an interface with an abstract class.",
  os: "Compare a process with a thread, then explain virtual memory and what happens on a page fault.",
  projects: "Pick one project. In two minutes, cover the problem, your own part, one hard decision and the result with a number.",
  security: "Explain authentication against authorization, how passwords should be stored, and how SQL injection is prevented.",
  web: "Explain how a login stays signed in: cookies, sessions and tokens. Then what CORS does and doesn't protect.",
};

const ROUNDS: Record<string, string> = {
  behavioral: "Write one true story in four lines: the situation, your task, what you did yourself, and the result with a number. Then tell it in two minutes.",
  managerial: "Write one real case in four lines: the problem, who it affected, what you decided and why, and how it ended. Then tell it in two minutes.",
  hr: "Write three bullet points, not a script. Say the answer in under a minute and back it with one real example.",
  coding: "Solve one easy problem on this topic from memory. Say the brute-force idea and its cost before you improve it.",
  system_design: "On one page: requirements, rough scale, the main components, the data model, the first bottleneck and how you'd fix it.",
  technical: "Explain the idea in one minute as if to a classmate, then give one example from your own work and one limit.",
};

export const drillFor = (topic: string, round: string): string => TOPICS[topic] ?? ROUNDS[round] ?? ROUNDS.technical;

const SKILLS: Record<RubricKey, string> = {
  correctness: "Check each claim you weren't sure of, then answer again with the right facts.",
  understanding: "Answer again and add a because to every claim.",
  relevance: "Answer again, and make your first sentence answer exactly what was asked.",
  clarity: "Answer again in this order: the answer, two reasons, one example, stop.",
  communication: "Record yourself answering again. Listen once, then cut the filler and the long sentences.",
  completeness: "List what the feedback says was missing, then answer again and cover it.",
  examples: "Answer again with one real example and one number in it.",
};
export const reviewFor = (skill: string | undefined): string =>
  `Reread your weakest answers from your last interview. ${SKILLS[skill as RubricKey] ?? "Then say a better version of each out loud."}`;
