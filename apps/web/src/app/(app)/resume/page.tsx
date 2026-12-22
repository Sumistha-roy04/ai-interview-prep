import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChevronRight, FileText } from "lucide-react";
import { ResumeUploader } from "@/components/resume/ResumeUploader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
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
  const resumes = await getDb().resume.findMany({
    where: { userId: owner.id },
    orderBy: { version: "desc" },
    select: { id: true, fileName: true, createdAt: true, _count: { select: { questions: true, sessions: true } } },
  });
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
                <li key={r.id}>
                  <Link
                    href={`/resume/${r.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
                  >
                    <FileText aria-hidden className="size-5 shrink-0 text-link" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.fileName}</span>
                      <span className="text-sm text-muted-foreground">
                        Added {r.createdAt.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })} ·{" "}
                        {count(r._count.questions, "question")} · {count(r._count.sessions, "interview")}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function ResumePage() {
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Resume interview" description="Upload your resume and get interviewed on what you wrote in it, project by project." />
      <Suspense fallback={<Skeleton className="h-44" />}>
        <Resumes />
      </Suspense>
    </Page>
  );
}
