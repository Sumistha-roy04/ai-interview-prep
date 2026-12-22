import { strFromU8, unzipSync } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";

export type ResumeKind = "pdf" | "docx";
export const MIME: Record<ResumeKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const MAX_PAGES = 10;
const MAX_XML_BYTES = 8 * 1024 * 1024;
const MIN_TEXT_CHARS = 100;
export const MAX_TEXT_CHARS = 60_000;

/** A problem with the file that the person can fix; the message is shown to them. */
export class ResumeFileError extends Error {}

/** Goes by the file's first bytes: names and declared types can say anything. */
export function sniffKind(bytes: Uint8Array): ResumeKind | null {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf";
  if (starts([0x50, 0x4b, 0x03, 0x04])) return "docx"; // any zip; docxText checks it is a Word document
  return null;
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  // pdf.js takes ownership of the buffer it is given, and the caller still has to store the file.
  const pdf = await getDocumentProxy(bytes.slice()).catch((e: { name?: string }) => {
    throw new ResumeFileError(
      e?.name === "PasswordException"
        ? "This PDF has a password. Save a copy without one and upload that."
        : "This PDF couldn't be opened. Export it again and retry.",
    );
  });
  try {
    if (pdf.numPages > MAX_PAGES) throw new ResumeFileError(`This PDF has ${pdf.numPages} pages. A resume should be ${MAX_PAGES} at most.`);
    const { text } = await extractText(pdf, { mergePages: false });
    return text.join("\n\n");
  } finally {
    await pdf.loadingTask.destroy();
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** Paragraphs, tabs and line breaks from WordprocessingML; styling is dropped. */
export function wordXmlToText(xml: string): string {
  let out = "";
  let skipping = false; // Word repeats text boxes inside mc:Fallback for old versions
  for (const [, tag, text] of xml.matchAll(/<([^>]*)>([^<]*)/g)) {
    const name = /^\/?[\w:]+/.exec(tag)?.[0];
    if (name === "mc:Fallback" && !tag.endsWith("/")) skipping = true;
    else if (name === "/mc:Fallback") skipping = false;
    if (skipping) continue;
    if (name === "w:t") out += decodeXml(text);
    else if (name === "w:tab") out += "\t";
    else if (name === "w:br" || name === "w:cr" || name === "/w:p") out += "\n";
  }
  return out;
}

function docxText(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    // Only the text parts are unpacked, and only up to a size, so a zip bomb never gets inflated.
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^word\/(document|header\d*)\.xml$/.test(f.name)) return false;
        if (f.originalSize > MAX_XML_BYTES) throw new ResumeFileError("This document is too large to read.");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ResumeFileError) throw e;
    throw new ResumeFileError("This Word file couldn't be opened. Save it again as .docx and retry.");
  }
  if (!files["word/document.xml"]) throw new ResumeFileError("This isn't a Word document. Upload a PDF or .docx file.");
  const headers = Object.keys(files).filter((n) => n !== "word/document.xml").sort();
  return [...headers, "word/document.xml"].map((n) => wordXmlToText(strFromU8(files[n]))).join("\n");
}

/** Reads the text of a resume. Throws ResumeFileError with a message for the person when it can't. */
export async function extractResume(bytes: Uint8Array): Promise<{ kind: ResumeKind; text: string }> {
  const kind = sniffKind(bytes);
  if (!kind) throw new ResumeFileError("Upload a PDF or .docx file. Older .doc files need saving as .docx first.");
  const raw = kind === "pdf" ? await pdfText(bytes) : docxText(bytes);
  const text = raw
    .replace(/\u0000/g, "") // Postgres text can't hold it
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);
  if (text.length < MIN_TEXT_CHARS) {
    throw new ResumeFileError(
      kind === "pdf"
        ? "There's no readable text in this PDF, so it may be a scan. Export it from Word or Google Docs instead."
        : "There's almost no text in this document.",
    );
  }
  return { kind, text };
}

/** Contact details aren't needed to write questions, so they are taken out before the text goes to the model. */
export function redactContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/(?:https?:\/\/|www\.)\S+|\b(?:linkedin|github)\.com\/\S+/gi, "[link]")
    // Ten or more digits, with a + or separators allowed. Runs of years (2019-2021 2021-2025) stay.
    .replace(/\+?\(?\d(?:[ ().-]{0,2}\d){9,}/g, (m) => (/^(?:(?:19|20)\d\d\D*)+$/.test(m) ? m : "[phone]"));
}

/** A safe, short name for display and for the download header. */
export function cleanFileName(name: string, kind: ResumeKind): string {
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[\p{Cc}\p{Cf}"\\/]/gu, "").trim().slice(0, 80);
  return `${base || "resume"}.${kind}`;
}
