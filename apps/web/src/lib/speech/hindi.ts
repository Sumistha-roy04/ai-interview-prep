import type { LipsyncEn, Visemes } from "@met4citizen/talkinghead/modules/lipsync-en.mjs";

const DEVANAGARI = /[\u0900-\u097f]/;

/** "hi" for text with any Hindi in it, for the `lang` attribute; undefined leaves the page's own language. */
export const langOf = (text: string | undefined): "hi" | undefined => (text && DEVANAGARI.test(text) ? "hi" : undefined);

const CONSONANTS: Record<string, string> = Object.fromEntries(
  [
    ["कखगघङह", "kk"],
    ["चछजझशष", "CH"],
    ["टठडढतथदध", "DD"],
    ["नणञलळ", "nn"],
    ["र", "RR"],
    ["पफबभम", "PP"],
    ["व", "FF"],
    ["स", "SS"],
    ["य", "I"],
  ].flatMap(([letters, viseme]) => [...letters].map((c) => [c, viseme])),
);
/** A dot below (nukta) changes these consonants' sound. */
const DOTTED: Record<string, string> = { ज: "SS", फ: "FF", ड: "RR", ढ: "RR" };
const VOWELS: Record<string, string> = Object.fromEntries(
  [
    ["अआा", "aa"],
    ["इईिीऋृ", "I"],
    ["उऊुू", "U"],
    ["एऐऍेैॅ", "E"],
    ["ओऔऑोौॉ", "O"],
  ].flatMap(([letters, viseme]) => [...letters].map((c) => [c, viseme])),
);
const SHORT = new Set("अइउिुऋृ");
const NUKTA = "\u093c";
const VIRAMA = "\u094d";
const ANUSVARA = "\u0902";

/** Mouth shapes for a Hindi word. Devanagari is written as it's spoken, so each letter has one shape. */
export function hindiVisemes(word: string): Visemes {
  const out: Visemes = { words: word, visemes: [], times: [], durations: [] };
  let t = 0;
  const add = (viseme: string, duration: number) => {
    if (out.visemes.at(-1) === viseme) out.durations[out.durations.length - 1] += duration * 0.7;
    else {
      out.visemes.push(viseme);
      out.times.push(t);
      out.durations.push(duration);
    }
    t = out.times.at(-1)! + out.durations.at(-1)!;
  };
  const chars = [...word.normalize("NFD")].filter((c) => DEVANAGARI.test(c));
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (VOWELS[c]) add(VOWELS[c], SHORT.has(c) ? 0.8 : 1.3);
    else if (c === ANUSVARA) add("nn", 0.5);
    else if (CONSONANTS[c]) {
      const dotted = chars[i + 1] === NUKTA;
      if (dotted) i++;
      add((dotted && DOTTED[c]) || CONSONANTS[c], 0.9);
      const next = chars[i + 1];
      // A consonant carries a short "a" unless a vowel sign follows, it's joined to the next one, or it ends the word.
      if (next && next !== VIRAMA && !(VOWELS[next] && /\p{M}/u.test(next))) add("aa", 0.7);
    }
  }
  return out;
}

/** Lip-sync for sentences that mix both: Hindi words by the rules above, the rest by TalkingHead's English ones. */
export function withHindi(english: Pick<LipsyncEn, "preProcessText" | "wordsToVisemes">): typeof english {
  return {
    preProcessText: (s) => (DEVANAGARI.test(s) ? s : english.preProcessText(s)),
    wordsToVisemes: (w) => (DEVANAGARI.test(w) ? hindiVisemes(w) : english.wordsToVisemes(w)),
  };
}
