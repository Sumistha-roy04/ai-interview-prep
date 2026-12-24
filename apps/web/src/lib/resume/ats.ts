import { strFromU8, unzipSync } from "fflate";
import { getDocumentProxy } from "unpdf";
import { sniffKind, wordXmlToText } from "./extract";

/**
 * What a simple applicant tracking system gets out of a resume file. No model involved: like the real thing, it reads
 * lines straight across the page, looks for headings it knows, and fills in a form.
 */
export type AtsCheck = { label: string; status: "pass" | "warn" | "fail"; detail: string };
export type AtsSection = { name: SectionName; heading: string; lines: number };
export type AtsView = {
  text: string;
  fields: { name: string; email: string; phone: string; links: string[] };
  sections: AtsSection[];
  checks: AtsCheck[];
};

type SectionName = "Summary" | "Education" | "Experience" | "Projects" | "Skills" | "Achievements";

const HEADINGS: [SectionName, RegExp][] = [
  ["Summary", /^(?:(?:professional |career )?(?:summary|objective|profile)|about me)$/],
  ["Education", /^(?:education(?:al)?(?: (?:background|qualifications?))?|academic (?:background|qualifications?|details)|academics)$/],
  ["Experience", /^(?:(?:work|professional|industry|relevant|internship)? ?experience|employment(?: history)?|work history|internships?)$/],
  ["Projects", /^(?:(?:academic|personal|key|selected|technical|major)? ?projects?)$/],
  ["Skills", /^(?:(?:technical|key|core)? ?skills(?: (?:and|&) \w+)?|technologies|tech stack|core competencies)$/],
  ["Achievements", /^(?:(?:honou?rs|awards|achievements|certifications?|accomplishments)(?: ?(?:and|&|,) ?(?:honou?rs|awards|achievements|certifications?))?)$/],
];

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /\+?\(?\d(?:[ ().-]{0,2}\d){9,13}/;
const LINK = /(?:https?:\/\/|www\.)[^\s|,)]+|\b(?:linkedin|github|gitlab)\.com\/[^\s|,)]+/gi;
const YEAR = /\b(?:19|20)\d\d\b/;

export type Item = { str: string; x: number; y: number; width: number; size: number };
type Layout = {
  text: string;
  pages: number | null;
  /** Lines where two separate blocks of text sit side by side. */
  sideBySide: number;
  tables: boolean;
  textBoxes: boolean;
  images: number;
  /** Text that sits in the page header, which many systems skip. */
  header: string;
};

/** Rebuilds lines the way a simple parser does: everything at the same height is one line, left to right. */
export function linesAcross(items: Item[]): { text: string; split: boolean }[] {
  const rows: Item[][] = [];
  for (const item of items.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) <= Math.max(2, item.size * 0.35)) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    const blocks = [""];
    row.forEach((item, i) => {
      const before = row[i - 1];
      const gap = before ? item.x - (before.x + before.width) : 0;
      if (before && gap > item.size * 2) blocks.push("");
      const space = before && gap > item.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(item.str) ? " " : "";
      text += space + item.str;
      blocks[blocks.length - 1] += space + item.str;
    });
    // A date or a place at the right edge is normal; two real pieces of text side by side are columns.
    return { text: text.trim(), split: blocks.filter((b) => b.trim().length >= 18).length >= 2 };
  });
}

async function readPdf(bytes: Uint8Array): Promise<Layout> {
  const pdf = await getDocumentProxy(bytes.slice());
  try {
    const pages: string[] = [];
    let sideBySide = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      const items = content.items.flatMap((i): Item[] =>
        "str" in i ? [{ str: i.str, x: i.transform[4], y: i.transform[5], width: i.width, size: Math.hypot(i.transform[2], i.transform[3]) || 10 }] : [],
      );
      const lines = linesAcross(items);
      sideBySide += lines.filter((l) => l.split).length;
      pages.push(lines.map((l) => l.text).join("\n"));
    }
    return { text: pages.join("\n\n"), pages: pdf.numPages, sideBySide, tables: false, textBoxes: false, images: 0, header: "" };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function readDocx(bytes: Uint8Array): Layout {
  // extractResume has already refused oversized or broken files before they were stored.
  let images = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (f.name.startsWith("word/media/")) images++; // counted, never unpacked
      return /^word\/(document|header\d*)\.xml$/.test(f.name);
    },
  });
  const xml = strFromU8(files["word/document.xml"]);
  const columns = [...xml.matchAll(/<w:cols\b[^>]*\bw:num="(\d+)"/g)].some((m) => Number(m[1]) > 1);
  return {
    text: wordXmlToText(xml),
    pages: null,
    sideBySide: columns ? 99 : 0,
    tables: /<w:tbl[ >]/.test(xml),
    textBoxes: /<w:txbxContent[ >]/.test(xml),
    images,
    header: Object.keys(files).filter((n) => n.startsWith("word/header")).map((n) => wordXmlToText(strFromU8(files[n]))).join("\n"),
  };
}

const headingOf = (line: string): SectionName | null => {
  const bare = line.toLowerCase().replace(/[^a-z&, ]/g, " ").replace(/\s+/g, " ").trim();
  return bare && bare.length <= 40 ? (HEADINGS.find(([, re]) => re.test(bare))?.[0] ?? null) : null;
};

export function analyse(layout: Layout): AtsView {
  const text = layout.text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const lines = text.split("\n").filter(Boolean);
  const sections: AtsSection[] = [];
  for (const line of lines) {
    const name = headingOf(line);
    if (name) sections.push({ name, heading: line, lines: 0 });
    else if (sections.length) sections[sections.length - 1].lines++;
  }

  const email = EMAIL.exec(text)?.[0] ?? "";
  const phone = PHONE.exec(text.replace(/\b(?:19|20)\d\d\s*[-–]\s*(?:19|20)\d\d\b/g, " "))?.[0] ?? "";
  const nameLine = lines.slice(0, 3).find((l) => !/[\d@:/|]/.test(l) && !headingOf(l) && l.split(" ").length <= 5) ?? "";
  const links = [...new Set(text.replace(new RegExp(EMAIL, "g"), " ").match(LINK) ?? [])];
  const has = (name: SectionName) => sections.some((s) => s.name === name && s.lines > 0);
  const inHeader = (re: RegExp) => re.test(layout.header);
  const unreadable = (text.match(/[\uFFFD\uE000-\uF8FF]/g) ?? []).length;

  const checks: AtsCheck[] = [];
  const check = (label: string, ok: boolean, good: string, bad: string, status: "warn" | "fail" = "fail") =>
    checks.push({ label, status: ok ? "pass" : status, detail: ok ? good : bad });

  check(
    "Reading order", layout.sideBySide < 4, "One column, so lines come out in the right order.",
    "Text sits in two columns. Simple systems read straight across, which mixes the two sides. Use one column.",
  );
  if (layout.tables) check("Tables", false, "", "Some content is in a table, which can come out scrambled or be skipped. Use plain lines.", "warn");
  if (layout.textBoxes) check("Text boxes", false, "", "Some content is in a text box, which many systems skip. Move it into the page.");
  if (layout.images) check("Images", false, "", "Text inside images, icons or logos can't be read. Make sure nothing important is only in one.", "warn");
  check(
    "Email", Boolean(email), "Found.",
    inHeader(EMAIL) ? "Your email is in the page header, which many systems skip. Move it to the top of the page." : "No email address found as text. An icon or a link with other words doesn't count.",
  );
  check(
    "Phone", Boolean(phone), "Found.",
    inHeader(PHONE) ? "Your phone number is in the page header, which many systems skip. Move it to the top of the page." : "No phone number found.",
    "warn",
  );
  check("Education section", has("Education"), "Found.", "No heading such as “Education” was recognised.");
  check("Skills section", has("Skills"), "Found.", "No heading such as “Skills” was recognised, so your skills may not be picked up.");
  check(
    "Experience or projects section", has("Experience") || has("Projects"), "Found.",
    "No heading such as “Experience” or “Projects” was recognised. Use one of those exact words.",
  );
  check("Dates", YEAR.test(text), "Years are written as text.", "No years found. Add dates such as “May 2025 – Jul 2025” to each entry.", "warn");
  check(
    "Characters", unreadable < 3, "All characters came out readable.",
    `${unreadable} characters came out as symbols a system can't read, usually from icon fonts or fancy bullets.`, "warn",
  );
  if (layout.pages !== null) {
    check("Length", layout.pages <= 2, layout.pages === 1 ? "One page." : "Two pages.", `${layout.pages} pages. One or two is what recruiters expect.`, "warn");
  }
  return { text, fields: { name: nameLine, email, phone, links }, sections, checks };
}

/** Null when the stored file can't be read any more. */
export async function atsView(bytes: Uint8Array): Promise<AtsView | null> {
  try {
    const kind = sniffKind(bytes);
    return kind ? analyse(kind === "pdf" ? await readPdf(bytes) : readDocx(bytes)) : null;
  } catch (e) {
    console.error("ats check failed", e instanceof Error ? e.name : typeof e);
    return null;
  }
}
