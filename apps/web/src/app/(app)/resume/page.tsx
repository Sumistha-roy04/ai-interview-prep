import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChevronRight, FileText, PenLine } from "lucide-react";
import { StartDraft } from "@/components/builder/StartDraft";
import { ResumeUploader } from "@/components/resume/ResumeUploader";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { dayFormatter } from "@/lib/dashboard/time-zone";
import { getDb } from "@/lib/db";
import { requireOwner } from "@/lib/resume/store";

export const metadata = { title: "Resume · Interview Room" };

async function Resumes() {
  await connection();
  const owner = await requireOwner();
  if (owner instanceof Response) {
    if (owner.status === 401) redirect("/login?next=/resume");
    const { error } = (await owner.json()) as { error: string };
    return (
      <EmptyState icon={<FileText />} title="Resumes aren't available yet">
        {error}
      </EmptyState>
    );
  }
  const db = getDb();
  const day = await dayFormatter();
  const [resumes, drafts] = await Promise.all([
    db.resume.findMany({
      where: { userId: owner.id },
      orderBy: { version: "desc" },
      select: { id: true, fileName: true, createdAt: true, _count: { select: { questions: true, sessions: true } } },
    }),
    db.resumeDraft.findMany({ where: { userId: owner.id }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, updatedAt: true } }),
  ]);
  return (
    <>
      <ResumeUploader />
      {resumes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your resumes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {resumes.map((r) => (
                <Row key={r.id} href={`/resume/${r.id}`} icon={FileText} title={r.fileName}>
                  Added {day(r.createdAt)} · {count(r._count.questions, "question")} · {count(r._count.sessions, "interview")}
                </Row>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Resume builder</CardTitle>
          <CardDescription>Write a clean, one-column resume that tracking systems can read, and download it as a PDF.</CardDescription>
          <CardAction className="static mt-2 w-fit sm:absolute sm:mt-0">
            <StartDraft label="Start a new one" />
          </CardAction>
        </CardHeader>
        {drafts.length > 0 && (
          <CardContent>
            <ul className="divide-y">
              {drafts.map((d) => (
                <Row key={d.id} href={`/resume/builder/${d.id}`} icon={PenLine} title={d.title}>
                  Edited {day(d.updatedAt)}
                </Row>
              ))}
            </ul>
          </CardContent>
        )}
      </Card>
    </>
  );
}

function Row({ href, icon: Icon, title, children }: { href: string; icon: typeof FileText; title: string; children: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
      >
        <Icon aria-hidden className="size-5 shrink-0 text-link" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{title}</span>
          <span className="text-sm text-muted-foreground">{children}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </Link>
    </li>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function ResumePage() {
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Resume" description="Get interviewed on your resume project by project, score it, and build a better version." />
      <Suspense fallback={<Skeleton className="h-44" />}>
        <Resumes />
      </Suspense>
    </Page>
  );
}
