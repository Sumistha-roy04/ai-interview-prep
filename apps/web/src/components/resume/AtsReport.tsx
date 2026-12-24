import { Check, TriangleAlert, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AtsCheck, AtsView } from "@/lib/resume/ats";
import { cn } from "@/lib/utils";

const ICON = {
  fail: { icon: X, tone: "text-bad", word: "Problem" },
  warn: { icon: TriangleAlert, tone: "text-warn", word: "Check" },
  pass: { icon: Check, tone: "text-good", word: "Fine" },
} as const;

const ORDER: AtsCheck["status"][] = ["fail", "warn", "pass"];

/** What to fix, then the form the system filled in, beside the raw text it worked from. */
export function AtsReport({ view }: { view: AtsView }) {
  const checks = [...view.checks].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const passed = checks.filter((c) => c.status === "pass").length;
  const { name, email, phone, links } = view.fields;
  const fields = [
    ["Name", name],
    ["Email", email],
    ["Phone", phone],
    ["Links", links.join(", ")],
    ["Sections", [...new Set(view.sections.map((s) => s.name))].join(", ")],
  ];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>
              {passed === checks.length ? "Nothing gets in the way" : `${passed} of ${checks.length} checks passed`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {checks.map((c) => {
                const { icon: Icon, tone, word } = ICON[c.status];
                return (
                  <li key={c.label} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    <Icon aria-label={word} className={cn("mt-0.5 size-4 shrink-0", tone)} />
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">{c.label}</p>
                      <p className="text-muted-foreground">{c.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>The form it would fill in</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
              {fields.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className={cn("break-words", value ? "font-medium" : "text-bad")}>{value || "Nothing found"}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>The text it reads</CardTitle>
          <CardDescription>Your design is gone, and lines run straight across the page. It should still make sense from top to bottom.</CardDescription>
        </CardHeader>
        <CardContent>
          <pre
            tabIndex={0}
            aria-label="Resume as plain text"
            className="max-h-[75vh] overflow-auto rounded-md border bg-background p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            {view.text}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
