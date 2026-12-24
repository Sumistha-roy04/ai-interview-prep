"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Download, LoaderCircle, Mic, Plus, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { draftProblems, SECTIONS, type Draft, type SectionKey } from "@/lib/builder/draft";
import { api, postJson } from "@/lib/resume/client";
import { lineTip } from "@/lib/resume/lines";
import { lineKey } from "@/lib/resume/review";
import { WithBlanks } from "@/components/resume/ReviewView";
import { PdfPreview } from "./PdfPreview";

const SAVE_AFTER_MS = 700;
type Saving = "saved" | "waiting" | "saving" | "failed";

/** The resume as a form on the left and the finished PDF on the right. Saves itself a moment after each change. */
export function ResumeBuilder({ id, initial, initialTitle, rewrites }: {
  id: string;
  initial: Draft;
  initialTitle: string;
  /** Better wording from the resume score, by the line it replaces. */
  rewrites: Record<string, string>;
}) {
  const [draft, setDraft] = useState(initial);
  const [title, setTitle] = useState(initialTitle);
  const [saving, setSaving] = useState<Saving>("saved");
  const [version, setVersion] = useState(0);
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ draft: initial, title: initialTitle });
  const dirty = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Saves until nothing is left unsaved. One request at a time, so an older draft can't land on a newer one. */
  function save(): Promise<boolean> {
    clearTimeout(timer.current);
    running.current ??= (async () => {
      while (dirty.current) {
        dirty.current = false;
        setSaving("saving");
        const { draft: content, title: name } = latest.current;
        const got = await api(`/api/resume-drafts/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: name, content }),
        });
        if ("error" in got) {
          dirty.current = true;
          setError(got.error);
          setSaving("failed");
          return false;
        }
      }
      setError(null);
      setSaving("saved");
      setVersion((v) => v + 1);
      return true;
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }

  function change(next: Partial<Draft>, name = title) {
    const merged = { ...latest.current.draft, ...next };
    latest.current = { draft: merged, title: name };
    dirty.current = true;
    setDraft(merged);
    setTitle(name);
    setSaving("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  }

  useEffect(() => {
    // Last chance for a change made within the last moment before leaving, by link or by closing the tab.
    const flush = () => {
      clearTimeout(timer.current);
      if (!dirty.current) return;
      dirty.current = false;
      const { draft: content, title: name } = latest.current;
      void fetch(`/api/resume-drafts/${id}`, {
        method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: name, content }),
      }).catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [id]);

  const move = (key: SectionKey, by: -1 | 1) => {
    const order = [...draft.order];
    const from = order.indexOf(key);
    order.splice(from, 1);
    order.splice(from + by, 0, key);
    change({ order });
  };

  const problems = draftProblems(draft);

  const editors: Record<SectionKey, React.ReactNode> = {
    summary: (
      <Field label="Summary" hint="Optional. One or two sentences on who you are and what you're looking for.">
        <Textarea value={draft.summary} maxLength={800} onChange={(e) => change({ summary: e.target.value })} className="min-h-20" />
      </Field>
    ),
    education: (
      <Entries
        items={draft.education} max={6} add="Add education" name={(e) => e.institution || "this entry"}
        empty={{ institution: "", degree: "", dates: "", details: "" }} onChange={(education) => change({ education })}
      >
        {(e, set) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <Text label="College or school" value={e.institution} onChange={(institution) => set({ institution })} />
            <Text label="Degree" value={e.degree} onChange={(degree) => set({ degree })} />
            <Text label="Dates" value={e.dates} max={40} placeholder="2023 – 2027" onChange={(dates) => set({ dates })} />
            <Text label="CGPA or details" value={e.details} max={200} onChange={(details) => set({ details })} />
          </div>
        )}
      </Entries>
    ),
    experience: (
      <Entries
        items={draft.experience} max={10} add="Add a job or internship" name={(e) => e.role || e.organisation || "this job"}
        empty={{ role: "", organisation: "", dates: "", points: [""] }} onChange={(experience) => change({ experience })}
      >
        {(e, set) => (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Role" value={e.role} onChange={(role) => set({ role })} />
              <Text label="Company" value={e.organisation} onChange={(organisation) => set({ organisation })} />
              <Text label="Dates" value={e.dates} max={40} placeholder="May 2026 – Jul 2026" onChange={(dates) => set({ dates })} />
            </div>
            <Lines points={e.points} onChange={(points) => set({ points })} what="What you did" rewrites={rewrites} />
          </>
        )}
      </Entries>
    ),
    projects: (
      <Entries
        items={draft.projects} max={10} add="Add a project" name={(e) => e.name || "this project"}
        empty={{ name: "", tech: "", link: "", dates: "", points: [""] }} onChange={(projects) => change({ projects })}
      >
        {(e, set) => (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Project" value={e.name} onChange={(name) => set({ name })} />
              <Text label="Built with" value={e.tech} max={200} placeholder="React, Node.js, Redis" onChange={(tech) => set({ tech })} />
              <Text label="Link" value={e.link} max={200} placeholder="github.com/you/project" onChange={(link) => set({ link })} />
              <Text label="Dates" value={e.dates} max={40} onChange={(dates) => set({ dates })} />
            </div>
            <Lines points={e.points} onChange={(points) => set({ points })} what="What you built" rewrites={rewrites} />
          </>
        )}
      </Entries>
    ),
    skills: (
      <Entries
        items={draft.skills} max={10} add="Add a group" name={(e) => e.category || "this group"}
        empty={{ category: "", items: "" }} onChange={(skills) => change({ skills })}
      >
        {(e, set) => (
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Text label="Group" value={e.category} max={60} placeholder="Languages" onChange={(category) => set({ category })} />
            <Text label="Skills" value={e.items} max={500} placeholder="Python, Java, SQL" onChange={(items) => set({ items })} />
          </div>
        )}
      </Entries>
    ),
    achievements: <Lines points={draft.achievements} onChange={(achievements) => change({ achievements })} what="Achievement" rewrites={rewrites} />,
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardContent className="flex flex-col gap-4">
            <Text label="Name of this version" hint="Only you see this, such as “Backend roles”." value={title} max={80} onChange={(name) => change({}, name)} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Your name" value={draft.name} autoComplete="name" onChange={(name) => change({ name })} />
              <Text label="Email" type="email" value={draft.email} autoComplete="email" onChange={(email) => change({ email })} />
              <Text label="Phone" type="tel" value={draft.phone} max={40} autoComplete="tel" onChange={(phone) => change({ phone })} />
              <Text label="City" value={draft.location} onChange={(location) => change({ location })} />
            </div>
            <Field label="Links" hint="Separate them with commas: LinkedIn, GitHub, portfolio.">
              <LinksInput value={draft.links} onChange={(links) => change({ links })} />
            </Field>
          </CardContent>
        </Card>

        {draft.order.map((key, i) => (
          <SectionCard
            key={key}
            label={SECTIONS.find((s) => s.key === key)!.label}
            count={key === "summary" ? null : draft[key].length}
            up={i > 0 ? () => move(key, -1) : undefined}
            down={i < draft.order.length - 1 ? () => move(key, 1) : undefined}
          >
            {editors[key]}
          </SectionCard>
        ))}
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
        <Card className="py-4">
          <CardContent className="flex flex-col gap-3 px-4">
            <div className="flex flex-wrap items-center gap-2">
              <DownloadButton id={id} save={save} />
              <PractiseButton id={id} save={save} ready={problems.length === 0} />
              <SaveNote state={saving} retry={() => void save()} />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={draft.compact} onChange={(e) => change({ compact: e.target.checked })} className="size-4 accent-primary" />
              Tighter spacing
              {pages !== null && (
                <span className="ml-auto font-normal text-muted-foreground">
                  {pages === 1 ? "1 page" : `${pages} pages. ${draft.compact ? "Cut your weakest lines" : "Try tighter spacing"} to fit one.`}
                </span>
              )}
            </label>
            {error && (
              <p role="alert" className="text-sm font-medium text-bad">
                {error}
              </p>
            )}
            {problems.length > 0 && (
              <div className="flex gap-2.5 text-sm">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
                <div>
                  <p className="font-semibold">Before you send it</p>
                  <ul className="text-muted-foreground">
                    {problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        <div className="lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto">
          <PdfPreview src={`/api/resume-drafts/${id}/pdf?v=${version}`} onPages={setPages} />
        </div>
      </div>
    </div>
  );
}

function Text({ label, hint, value, onChange, max = 120, ...props }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; max?: number;
} & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  return (
    <Field label={label} hint={hint}>
      <Input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} {...props} />
    </Field>
  );
}

/** Keeps what's typed as it is, commas and all, and passes on the separate links. */
function LinksInput({ value, onChange }: { value: string[]; onChange: (links: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <Input
      value={text}
      placeholder="linkedin.com/in/you, github.com/you"
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(",").map((l) => l.trim()).filter(Boolean).slice(0, 5));
      }}
    />
  );
}

function SectionCard({ label, count, up, down, children }: {
  label: string; count: number | null; up?: () => void; down?: () => void; children: React.ReactNode;
}) {
  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-1">
          <h2 className="mr-auto font-display text-lg font-semibold">
            {label}
            {count === 0 && <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">Left out while empty</span>}
          </h2>
          <Button variant="ghost" size="icon" aria-label={`Move ${label} up`} disabled={!up} onClick={up}>
            <ArrowUp aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Move ${label} down`} disabled={!down} onClick={down}>
            <ArrowDown aria-hidden />
          </Button>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

/** Any number of similar entries, each removable. */
function Entries<T extends object>({ items, empty, max, add, name, onChange, children }: {
  items: T[];
  empty: T;
  max: number;
  add: string;
  name: (item: T) => string;
  onChange: (items: T[]) => void;
  children: (item: T, set: (change: Partial<T>) => void) => React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
          {children(item, (change) => onChange(items.map((x, j) => (j === i ? { ...x, ...change } : x))))}
          <Button variant="ghost" size="sm" className="self-end text-muted-foreground" onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Trash2 aria-hidden /> Remove {name(item)}
          </Button>
        </div>
      ))}
      {items.length < max && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => onChange([...items, empty])}>
          <Plus aria-hidden /> {add}
        </Button>
      )}
    </div>
  );
}

/** Bullet points, each with one tip and, when the resume was scored, a better version to swap in. */
function Lines({ points, onChange, what, rewrites }: { points: string[]; onChange: (points: string[]) => void; what: string; rewrites: Record<string, string> }) {
  const set = (i: number, text: string) => onChange(points.map((p, j) => (j === i ? text : p)));
  return (
    <div className="flex flex-col gap-3">
      {points.map((point, i) => {
        const tip = lineTip(point);
        const better = point.trim() ? rewrites[lineKey(point)] : undefined;
        return (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="flex items-start gap-1">
              <Textarea
                value={point}
                aria-label={`${what}, line ${i + 1}`}
                maxLength={400}
                rows={2}
                className="field-sizing-content min-h-0"
                // One line of the resume, so Enter starts the next one.
                onChange={(e) => set(i, e.target.value.replace(/\n/g, " "))}
              />
              <Button variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} className="shrink-0 text-muted-foreground" onClick={() => onChange(points.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
            {better ? (
              <div className="flex flex-col items-start gap-2 rounded-lg bg-good/10 p-3 text-sm">
                <p>
                  <WithBlanks text={better} />
                </p>
                <Button size="sm" variant="outline" onClick={() => set(i, better)}>
                  <Sparkles aria-hidden /> Use this version
                </Button>
              </div>
            ) : (
              tip && <p className="text-sm text-muted-foreground">{tip}</p>
            )}
          </div>
        );
      })}
      {points.length < 10 && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange([...points, ""])}>
          <Plus aria-hidden /> Add a line
        </Button>
      )}
    </div>
  );
}

function SaveNote({ state, retry }: { state: Saving; retry: () => void }) {
  if (state === "failed") {
    return (
      <Button variant="link" size="sm" className="ml-auto" onClick={retry}>
        Not saved. Try again
      </Button>
    );
  }
  return (
    <span role="status" className="ml-auto flex items-center gap-1.5 text-sm text-muted-foreground">
      {state === "saved" ? <Check aria-hidden className="size-4 text-good" /> : <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {state === "saved" ? "Saved" : "Saving…"}
    </span>
  );
}

function DownloadButton({ id, save }: { id: string; save: () => Promise<boolean> }) {
  const link = useRef<HTMLAnchorElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          if (await save()) link.current?.click();
          setBusy(false);
        }}
      >
        <Download aria-hidden /> Download PDF
      </Button>
      <a ref={link} href={`/api/resume-drafts/${id}/pdf?download`} download hidden>
        Download
      </a>
    </>
  );
}

/** Files the finished PDF with the uploaded resumes, reads it, and opens it there. */
function PractiseButton({ id, save, ready }: { id: string; save: () => Promise<boolean>; ready: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const got = (await save()) ? await postJson<{ id: string }>(`/api/resume-drafts/${id}/publish`) : { error: "" };
    if ("error" in got) {
      setError(got.error);
      setBusy(false);
      return;
    }
    // If reading fails, the resume's page offers to try again.
    await postJson(`/api/resumes/${got.data.id}/analyze`);
    router.push(`/resume/${got.data.id}`);
  }
  return (
    <>
      <Button variant="outline" disabled={busy || !ready} title={ready ? undefined : "Finish the points below first"} onClick={go}>
        {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <Mic aria-hidden />} {busy ? "Reading it…" : "Practise with it"}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </>
  );
}
