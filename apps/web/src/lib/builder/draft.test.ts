// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { atsView } from "@/lib/resume/ats";
import { extractResume } from "@/lib/resume/extract";
import type { ResumeProfile } from "@/lib/resume/types";
import { draftFromResume, draftProblems, emptyDraft, linkTarget, parseDraft, printable, unprintable } from "./draft";
import { pdfName, renderResumePdf } from "./pdf";

vi.mock("server-only", () => ({}));

const FULL = parseDraft({
  name: "Asha Rao", email: "asha.rao@example.com", phone: "+91 98765 43210", location: "Bhubaneswar, India",
  links: ["https://github.com/asharao", "linkedin.com/in/asharao"],
  education: [{ institution: "KIIT University", degree: "B.Tech Computer Science", dates: "2023 – 2027", details: "CGPA 8.9 / 10" }],
  experience: [{ role: "Backend Intern", organisation: "Acme Labs", dates: "May 2026 – Jul 2026", points: ["Reduced failed refunds from 4% to 0.5% by making retries idempotent and efficient.", "  "] }],
  projects: [{ name: "CampusCart", tech: "React, Redis", link: "github.com/asharao/campuscart", dates: "2026", points: ["Built a marketplace used by 300 students."] }],
  skills: [{ category: "Languages", items: "Python, Go" }],
  achievements: ["Won ₹50,000 at the campus hackathon."],
});

describe("parseDraft", () => {
  it("makes a whole draft out of anything", () => {
    const d = parseDraft({ name: 5, links: "x", experience: [null, { role: "Intern\u0000", points: ["a", 2] }], order: ["skills", "nope", "skills"], evil: 1 });
    expect(d).toMatchObject({ name: "", links: [], experience: [{ role: "Intern ", organisation: "", points: ["a"] }], compact: false });
    expect(d.order).toEqual(["skills", "summary", "education", "experience", "projects", "achievements"]);
    expect(d).not.toHaveProperty("evil");
    expect(parseDraft({ achievements: Array(50).fill("x".repeat(999)) }).achievements.map((a) => a.length)).toEqual(Array(12).fill(400));
  });
  it("keeps the spaces someone is typing", () => {
    expect(parseDraft({ name: "Asha " }).name).toBe("Asha ");
  });
});

it("starts from a resume that was read, with the contact details from the file", () => {
  const profile = {
    education: [], skills: [{ category: "Languages", items: ["Python", "Go"] }], achievements: [],
    projects: [{ name: "CampusCart", dates: "", tech: ["React", "Redis"], points: ["Built it"] }],
    experience: [{ organisation: "Acme", role: "Intern", kind: "internship", dates: "2026", points: ["Fixed it"] }],
  } as unknown as ResumeProfile;
  const d = draftFromResume(profile, { name: "Asha", email: "a@b.co", phone: "", links: ["github.com/a"] });
  expect(d).toMatchObject({ name: "Asha", projects: [{ tech: "React, Redis" }], skills: [{ items: "Python, Go" }], experience: [{ role: "Intern" }] });
  expect(d.experience[0]).not.toHaveProperty("kind");
});

it("says what is still missing", () => {
  expect(draftProblems(FULL)).toEqual([]);
  expect(draftProblems(emptyDraft())).toHaveLength(6);
  const blanks = { ...FULL, achievements: ["Cut time from [before] to [after]"], name: "आशा Rao 🚀" };
  expect(draftProblems(blanks)).toEqual(["Fill in the [square brackets] in 1 line.", "These characters can't be printed: आ श ा 🚀"]);
  expect(unprintable("Zoë – C++ ≥ 5 ₹ © é Ω")).toEqual([]);
});

it("only links to the web", () => {
  expect(linkTarget("github.com/a")).toBe("https://github.com/a");
  expect(linkTarget("javascript:alert(1)")).toBeNull();
  expect(linkTarget("my portfolio")).toBeNull();
});

it("leaves empty sections and lines out", () => {
  expect(printable(emptyDraft()).order).toEqual([]);
  expect(printable(FULL).order).toEqual(["education", "experience", "projects", "skills", "achievements"]);
  expect(printable(FULL).experience[0].points).toHaveLength(1);
});

describe("the PDF", () => {
  it("passes the app's own ATS check, in both sizes", async () => {
    for (const compact of [false, true]) {
      const view = await atsView(await renderResumePdf({ ...FULL, compact }));
      expect(view?.checks.filter((c) => c.status !== "pass")).toEqual([]);
      expect(view?.fields).toEqual({
        name: "Asha Rao", email: "asha.rao@example.com", phone: "+91 98765 43210",
        links: ["github.com/asharao", "linkedin.com/in/asharao", "github.com/asharao/campuscart"],
      });
      expect(view?.sections.map((s) => s.name)).toEqual(["Education", "Experience", "Projects", "Skills", "Achievements"]);
      // Ligatures and hyphenation would break these words for a machine.
      expect(view?.text).toContain("Reduced failed refunds from 4% to 0.5% by making retries idempotent and efficient.");
      expect(view?.text).toContain("Won ₹50,000");
    }
  });
  it("can be uploaded back as a resume, and copes with an empty draft", async () => {
    expect((await extractResume(await renderResumePdf(FULL))).text).toContain("Backend Intern, Acme Labs");
    expect((await renderResumePdf(emptyDraft())).length).toBeGreaterThan(500);
  });
  it("is named after its owner", () => {
    expect([pdfName(FULL), pdfName({ ...FULL, name: '../"x' }), pdfName(emptyDraft())]).toEqual(["Asha Rao Resume.pdf", "..x Resume.pdf", "Resume.pdf"]);
  });
});
