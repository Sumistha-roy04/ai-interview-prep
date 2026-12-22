// @vitest-environment node
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { cleanFileName, extractResume, redactContacts, sniffKind, wordXmlToText } from "./extract";

const LINE = "Built CampusCart, a marketplace used by 300 students, with React &amp; Redis. ";
const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const docx = (xml: string, name = "word/document.xml") => zipSync({ [name]: strToU8(xml), "word/media/x.png": strToU8("no") });

/** A minimal one-page PDF showing `text`. */
function pdf(text: string): Uint8Array {
  const stream = `BT /F1 10 Tf 40 700 Td (${text}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 2000 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj${o}endobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return strToU8(`${out}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
}

describe("extractResume", () => {
  it("reads a Word document", async () => {
    const got = await extractResume(docx(`<w:document>${para("Asha Rao")}${para(LINE.repeat(2))}</w:document>`));
    expect(got.kind).toBe("docx");
    expect(got.text).toMatch(/^Asha Rao\nBuilt CampusCart, .* React & Redis\./);
  });

  it("reads a PDF and leaves the caller's bytes usable", async () => {
    const bytes = pdf("Built CampusCart, a marketplace used by 300 students. ".repeat(3));
    const got = await extractResume(bytes);
    expect(got.kind).toBe("pdf");
    expect(got.text).toContain("a marketplace used by 300 students");
    expect(bytes.length).toBeGreaterThan(300);
  });

  it.each([
    ["a file that is neither", strToU8("hello there"), /PDF or \.docx/],
    ["another kind of zip", docx("<x/>", "xl/workbook.xml"), /isn't a Word document/],
    ["a broken zip", new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]), /couldn't be opened/],
    ["a broken PDF", strToU8("%PDF-1.4 nothing here"), /couldn't be opened/],
    ["a PDF with no text", pdf(""), /may be a scan/],
    ["an almost empty document", docx(para("Hi")), /almost no text/],
  ])("explains what's wrong with %s", async (_, bytes, message) => {
    await expect(extractResume(bytes)).rejects.toThrow(message);
  });

  it("refuses to inflate an oversized document", async () => {
    await expect(extractResume(zipSync({ "word/document.xml": new Uint8Array(9 * 1024 * 1024) }))).rejects.toThrow(/too large/);
  });
});

it("skips the copy of a text box that Word keeps for old versions", () => {
  const xml = `<mc:Choice>${para("Once")}</mc:Choice><mc:Fallback>${para("Once")}</mc:Fallback>${para("A&#8217;s")}`;
  expect(wordXmlToText(xml)).toBe("Once\nA’s\n");
});

it("goes by content, not name", () => {
  expect(sniffKind(strToU8("%PDF-1.7"))).toBe("pdf");
  expect(sniffKind(strToU8("<html>"))).toBeNull();
});

describe("redactContacts", () => {
  it("takes out contact details and keeps dates and numbers", () => {
    const text = "asha@x.co.in | +91 98765 43210 | linkedin.com/in/asha | https://asha.dev\n2021 - 2025, 40% faster, 10,000 users";
    expect(redactContacts(text)).toBe("[email] | [phone] | [link] | [link]\n2021 - 2025, 40% faster, 10,000 users");
  });
  it("leaves year ranges on neighbouring entries alone", () => {
    for (const t of ["2019 - 2021 2021 - 2025", "2019-2021 2021-2025", "2019-2021 2023"]) expect(redactContacts(t)).toBe(t);
  });
});

it("makes file names safe to show and to put in a header", () => {
  expect(cleanFileName('../a"b\r\n.PDF', "pdf")).toBe("..ab.pdf");
  expect(cleanFileName(".docx", "docx")).toBe("resume.docx");
});
