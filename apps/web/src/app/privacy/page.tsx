import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { DeleteButton } from "@/components/resume/ResumeActions";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { sentryDsn } from "@/lib/monitoring/options";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Privacy · Interview Room",
  description: "What Interview Room saves, what it sends to other services, and how to delete it.",
};

/** Keep this in step with the code: every service that receives something a person said, wrote or uploaded is listed. */
const SENT = [
  {
    what: "Your voice, during a live interview or a peer interview",
    who: "Deepgram",
    href: "https://deepgram.com/privacy",
    why: "Turns speech into text as you talk, in English or Hindi. We don't keep the sound unless you choose to record.",
  },
  {
    what: "The conversation, your code and your whiteboard",
    who: "Groq",
    href: "https://groq.com/privacy-policy",
    why: "Runs the AI models that write the interviewer's replies, the notes in a peer interview and your analysis.",
  },
  {
    what: "The text of your resume, and job descriptions you paste",
    who: "Groq",
    href: "https://groq.com/privacy-policy",
    why: "Reads and scores them, and writes questions. Email addresses, phone numbers and links are taken out first. Your name isn't.",
  },
  {
    what: "Code you run in Java or C++, and your final code in any language",
    who: "Judge0",
    href: "https://judge0.com",
    why: "Runs it against the tests. Python and JavaScript run in your own browser while you practise.",
  },
];

const KEPT = [
  "Your email address and account id, for signing in.",
  "Interviews: what was said, when, your code and drawings, the scores and the analysis. For peer interviews, also the names you both joined with, the notes and the ratings.",
  "Resumes you upload or build, the questions written from them, and jobs you save.",
  "Your study plan, ticked tasks and the placement drives you track.",
  "Recordings, only of interviews where you ticked “Record this interview”.",
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="flex max-w-[68ch] flex-col gap-3">{children}</div>
    </section>
  );
}

async function DeleteMyData() {
  await connection(); // per request: the Supabase client reads the clock
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) {
    return (
      <Link href="/login?next=/privacy" className={buttonVariants({ variant: "outline", className: "w-fit" })}>
        Sign in to delete your data
      </Link>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <p>
        Signed in as <strong>{user.email}</strong>.
      </p>
      <DeleteButton
        path="/api/account"
        label="Delete all my data"
        question="Delete every interview, resume, recording and plan? This can't be undone."
        next="/dashboard"
      />
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <Page className="max-w-4xl gap-10 py-10 lg:py-14">
        <PageHeader
          title="Privacy"
          description="An interview is personal. This is what happens to yours, and how to remove it."
        />

        <Section title="Your camera stays with you">
          <p>
            Eye contact, posture, stillness and smiling are measured in your browser, and so is the pitch of your voice. The video
            isn&apos;t sent anywhere for this; only the numbers in your report are saved. You can turn the camera off and the interview works the same.
          </p>
          <p>
            Recording is separate and off by default. A recording is stored privately in your account, only you can watch it,
            and it stays until you delete it.
          </p>
        </Section>

        <Section title="Interviews with a friend">
          <p>
            In a peer interview the video goes from your browser to the other person&apos;s, so they see and hear you, and their
            browser learns your internet address. On networks that block direct calls it may pass through a relay, which
            can&apos;t watch it. We don&apos;t record it.
          </p>
          <p>
            Both voices are turned into text, and AI notes are taken for the candidate. The transcript, notes and analysis are
            saved in the candidate&apos;s account. The interviewer&apos;s private notes are never shown to the candidate.
          </p>
        </Section>

        <Section title="What we send to other services">
          <p>These services do part of the work. Each handles what it receives under its own privacy policy.</p>
          <dl className="border-b">
            {SENT.map((s) => (
              <div key={s.what} className="flex flex-col gap-1 border-t py-4">
                <dt className="font-semibold">
                  {s.what}, to{" "}
                  <a href={s.href} rel="noreferrer" target="_blank" className="text-link underline underline-offset-4">
                    {s.who}
                  </a>
                </dt>
                <dd className="text-muted-foreground">{s.why}</dd>
              </div>
            ))}
          </dl>
          {sentryDsn && (
            <p>
              When something breaks, an error report goes to Sentry. It holds the error and where in our code it happened, not
              what you said, wrote or uploaded.
            </p>
          )}
          <p>There are no ads and no tracking, and nothing is sold.</p>
        </Section>

        <Section title="What we keep">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {KEPT.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          <p>
            All of it is stored with Supabase and shown only to you, with two exceptions. If you turn on a share card for an
            interview, anyone with its link can see the scores until you stop sharing. And in a peer interview, the rating the
            interviewer gives is seen by both of you.
          </p>
          <p>
            If you practise without signing in, the transcript is saved with no account attached, so the analysis can be made. To
            stop misuse we count requests per account or internet address for up to a day, in a scrambled form.
          </p>
          <p>Cookies are used to keep you signed in and to know your time zone.</p>
        </Section>

        <Section title="Delete your data">
          <p>
            You can delete a single resume, job or recording from its own page. This removes everything at once. Your sign-in
            stays, so you can start again with an empty account.
          </p>
          <Suspense fallback={<Skeleton className="h-10 w-56" />}>
            <DeleteMyData />
          </Suspense>
        </Section>
      </Page>
      <SiteFooter />
    </>
  );
}
