// @vitest-environment node
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { analyse, atsView, linesAcross, type Item } from "./ats";

const at = (str: string, x: number, y: number): Item => ({ str, x, y, width: str.length * 5, size: 10 });
const layout = (text: string, over = {}) =>
  analyse({ text, pages: 1, sideBySide: 0, tables: false, textBoxes: false, images: 0, header: "", ...over });
const status = (view: ReturnType<typeof analyse>, label: string) => view.checks.find((c) => c.label === label)?.status;

const GOOD = `Asha Rao
asha.rao@example.com | +91 98765 43210 | github.com/asharao
EDUCATION
KIIT University, B.Tech Computer Science, 2023 - 2027
Technical Skills:
Python, PostgreSQL
Projects
CampusCart, a marketplace`;

describe("linesAcross", () => {
  it("joins text at the same height, left to right, and orders lines top to bottom", () => {
    expect(linesAcross([at("Skills", 40, 500), at("Rao", 75, 700), at("Asha", 40, 700)]).map((l) => l.text)).toEqual(["Asha Rao", "Skills"]);
  });
  it("tells two columns from a date at the right edge", () => {
    const [columns] = linesAcross([at("Built a marketplace app", 40, 600), at("Python, Redis, PostgreSQL", 320, 600)]);
    const [dated] = linesAcross([at("Backend Intern, Acme Labs", 40, 600), at("May 2025", 480, 600)]);
    expect([columns.split, dated.split]).toEqual([true, false]);
  });
});

describe("analyse", () => {
  it("fills in the form and passes a clean resume", () => {
    const view = layout(GOOD);
    expect(view.fields).toEqual({ name: "Asha Rao", email: "asha.rao@example.com", phone: "+91 98765 43210", links: ["github.com/asharao"] });
    expect(view.sections.map((s) => [s.name, s.lines])).toEqual([["Education", 1], ["Skills", 1], ["Projects", 1]]);
    expect(view.checks.filter((c) => c.status !== "pass")).toEqual([]);
  });
  it("doesn't take a range of years for a phone number", () => {
    expect(layout("Asha\n2021 - 2025 2019 - 2021").fields.phone).toBe("");
  });
  it("says when contact details are only in the page header", () => {
    const view = layout("Asha Rao\nEducation\nKIIT 2025", { header: "asha@example.com" });
    expect(view.checks.find((c) => c.label === "Email")?.detail).toMatch(/page header/);
  });
  it("flags what breaks parsing", () => {
    const view = layout("Asha Rao\nMy journey\nBuilt things \uE001\uE002\uE003", { sideBySide: 9, tables: true, textBoxes: true, images: 1, pages: 4 });
    for (const label of ["Reading order", "Text boxes", "Email", "Education section", "Skills section"]) expect(status(view, label)).toBe("fail");
    for (const label of ["Tables", "Images", "Phone", "Dates", "Characters", "Length"]) expect(status(view, label)).toBe("warn");
  });
});

it("spots columns and tables in a Word file, and gives up quietly on a broken one", async () => {
  const xml = `<w:document><w:tbl></w:tbl><w:p><w:r><w:t>Asha Rao</w:t></w:r></w:p><w:cols w:num="2"/></w:document>`;
  const view = await atsView(zipSync({ "word/document.xml": strToU8(xml) }));
  expect(status(view!, "Reading order")).toBe("fail");
  expect(status(view!, "Tables")).toBe("warn");
  expect(await atsView(strToU8("%PDF-1.4 nothing"))).toBeNull();
});
