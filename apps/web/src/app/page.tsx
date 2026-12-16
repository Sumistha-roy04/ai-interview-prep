import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FEATURES = [
  {
    title: "A real interviewer, in a real room",
    body: "A lip-synced 3D interviewer across the desk who greets you, listens, nods and follows up, by voice.",
  },
  {
    title: "FAANG-style loops",
    body: "Google, Microsoft, Amazon and startup modes with behavioral, coding and system design rounds.",
  },
  {
    title: "Scored report after every interview",
    body: "Per-answer scores, strengths, what to change and model answers, plus pace and filler-word analytics.",
  },
  {
    title: "Resume analyzer",
    body: "Section-by-section fixes, one-click bullet rewrites, and interview questions about your own projects.",
  },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-12 px-4 py-16">
        <section className="flex flex-col gap-6">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Practice the interview before the interview.
          </h1>
          <p className="max-w-2xl text-lg text-muted-foreground">
            Sit down with an AI interviewer in a virtual office, answer out loud, and walk away with a scored
            report and a plan for what to fix.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/interview/room" className={buttonVariants({ size: "lg" })}>
              Try the interview room
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Sign in
            </Link>
          </div>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <CardHeader>
                <CardTitle>{f.title}</CardTitle>
                <CardDescription>{f.body}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </section>
        <Card className="bg-muted/40">
          <CardContent className="text-sm text-muted-foreground">
            Early build (week 3 of 14): live voice interviews in the interview room and sign-in work today; question banks and company modes arrive in
            week 4.
          </CardContent>
        </Card>
      </main>
    </>
  );
}
