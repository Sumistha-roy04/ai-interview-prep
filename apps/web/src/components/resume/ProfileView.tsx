import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Claim, ResumeProfile } from "@/lib/resume/types";

const CLAIM_LABEL: Record<Claim["kind"], string> = {
  possibly_exaggerated: "Sounds inflated",
  unclear: "Unclear",
  no_evidence: "Nothing backs it up",
};

/** Resume lines that wouldn't survive a follow-up question, each with a way to make it hold up. */
export function WeakLines({ claims }: { claims: Claim[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lines an interviewer will push on</CardTitle>
        <CardDescription>
          {claims.length ? "Fix the wording, or be ready to explain each one." : "None stood out. Your lines are specific enough to defend."}
        </CardDescription>
      </CardHeader>
      {claims.length > 0 && (
        <CardContent>
          <ul className="divide-y">
            {claims.map((c) => (
              <li key={c.quote} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant="warn">{CLAIM_LABEL[c.kind]}</Badge>
                  {c.about}
                </div>
                <blockquote className="font-medium">“{c.quote}”</blockquote>
                <p className="text-sm text-muted-foreground">{c.reason}</p>
                <p className="text-sm">
                  <span className="font-semibold">Say it better: </span>
                  {c.fix}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[8.5rem_1fr] sm:gap-4">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      <div className="flex min-w-0 flex-col gap-4 text-sm">{children}</div>
    </section>
  );
}

function Entry({ title, meta, points = [], tags = [] }: { title: string; meta: string; points?: string[]; tags?: string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="font-semibold">{title}</p>
      {meta && <p className="text-muted-foreground">{meta}</p>}
      {points.length > 0 && (
        <ul className="list-disc space-y-1 pl-4 marker:text-muted-foreground">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <Tags items={tags} />
    </div>
  );
}

function Tags({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <Badge key={t} variant="secondary">
          {t}
        </Badge>
      ))}
    </div>
  );
}

const meta = (...parts: string[]) => parts.filter(Boolean).join(" · ");

/** Everything read from the resume, so mistakes in the reading are visible. */
export function ProfileView({ profile: p }: { profile: ResumeProfile }) {
  const internships = p.experience.filter((e) => e.kind === "internship");
  const experience = p.experience.filter((e) => e.kind !== "internship");
  const jobs = (list: typeof p.experience) =>
    list.map((e) => <Entry key={e.organisation + e.role + e.dates} title={e.role || e.organisation} meta={meta(e.role ? e.organisation : "", e.dates)} points={e.points} />);
  return (
    <Card>
      <CardHeader>
        <CardTitle>What your resume says</CardTitle>
        {p.headline && <CardDescription>{p.headline}</CardDescription>}
      </CardHeader>
      <CardContent className="divide-y">
        {p.education.length > 0 && (
          <Section title="Education">
            {p.education.map((e) => (
              <Entry key={e.institution + e.degree} title={e.institution || e.degree} meta={meta(e.institution ? e.degree : "", e.dates, e.details)} />
            ))}
          </Section>
        )}
        {p.skills.length > 0 && (
          <Section title="Skills">
            {p.skills.map((s) => (
              <div key={s.category} className="flex flex-col gap-1.5">
                <p className="text-muted-foreground">{s.category}</p>
                <Tags items={s.items} />
              </div>
            ))}
          </Section>
        )}
        {p.projects.length > 0 && (
          <Section title="Projects">
            {p.projects.map((x) => (
              <Entry key={x.name} title={x.name} meta={x.dates} points={x.points} tags={x.tech} />
            ))}
          </Section>
        )}
        {internships.length > 0 && <Section title="Internships">{jobs(internships)}</Section>}
        {experience.length > 0 && <Section title="Experience">{jobs(experience)}</Section>}
        {p.achievements.length > 0 && (
          <Section title="Achievements">
            <ul className="list-disc space-y-1 pl-4 marker:text-muted-foreground">
              {p.achievements.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Section>
        )}
      </CardContent>
    </Card>
  );
}
