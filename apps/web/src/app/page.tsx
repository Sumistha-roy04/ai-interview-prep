import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { portraitFor } from "@/components/room/interviewer-cast";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { COMPANY_MODES, ROUNDS } from "@/lib/interview/modes";
import { cn } from "@/lib/utils";

// "General" shares its interviewer with Google, so the line-up shows each person once.
const INTERVIEWERS = COMPANY_MODES.filter((c) => c.id !== "general");

const EXCHANGE = [
  { who: "Nicole", text: "Tell me about a time you disagreed with your team." },
  { who: "You", text: "We were choosing a database, and everyone had opinions. Some people liked one, some liked another, and there were a lot of meetings, and …" },
  { who: "Nicole", note: "cuts in", text: "Let me stop you there. What did you think, and what did you do about it?" },
  { who: "You", text: "I thought we were guessing, so I load-tested both over a weekend and brought the numbers." },
  { who: "Nicole", note: "follows up", text: "What did the numbers show, and who still wasn't convinced?" },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-sidebar text-sidebar-foreground">
          <div className="relative aspect-video w-full lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[72%]">
            <Image
              src="/interviewers/hero.webp"
              alt="Maya, one of the interviewers, waiting across the desk in an office"
              fill
              preload
              sizes="(min-width: 1024px) 72vw, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-linear-to-t from-sidebar to-transparent to-35% lg:bg-linear-to-r lg:to-45%" />
          </div>
          <div className="stagger relative mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 pt-4 pb-12 sm:px-6 lg:min-h-[min(44rem,calc(100dvh-4rem))] lg:justify-center lg:px-8 lg:py-20">
            <h1 className="max-w-[11ch] text-5xl leading-[1.02] font-semibold tracking-tight sm:text-6xl xl:text-7xl">
              Practice the interview before the interview.
            </h1>
            <p className="max-w-[42ch] text-lg text-sidebar-foreground/85">
              Sit down across from an interviewer who listens, asks why, and stops you when you ramble. Answer out loud,
              like you will on the day.
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/interview/room?quick=1" className={buttonVariants({ size: "lg" })}>
                Try a 5-minute interview <ArrowRight aria-hidden />
              </Link>
              <Link href="/interview/room" className="rounded-sm font-medium underline decoration-sidebar-foreground/40 underline-offset-4 outline-none hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/60">
                Set up a full one
              </Link>
            </div>
            <p className="text-sm text-sidebar-foreground/75">No account needed. Your analysis comes as soon as you finish.</p>
          </div>
        </section>

        <section className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <h2 className="max-w-[20ch] text-3xl font-semibold tracking-tight sm:text-4xl">Choose who&apos;s across the desk</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {INTERVIEWERS.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/interview/room?company=${c.id}`}
                  className="group flex h-full overflow-hidden rounded-xl border bg-card shadow-elevate outline-none transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/60 sm:flex-col"
                >
                  <span className="relative w-32 shrink-0 self-stretch overflow-hidden bg-[#2f5a5e] sm:aspect-[5/4] sm:w-full">
                    <Image
                      src={portraitFor(c.id)}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 290px, (min-width: 640px) 50vw, 128px"
                      className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </span>
                  <span className="flex flex-1 flex-col gap-1 p-4">
                    <span className="font-display text-xl font-semibold">{c.interviewer}</span>
                    <span className="text-sm font-medium text-link">{c.label} style</span>
                    <span className="mt-1 text-sm text-muted-foreground">{c.blurb}.</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t bg-card">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[2fr_3fr] lg:gap-20 lg:px-8 lg:py-24">
            <div className="flex flex-col gap-4">
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">It pushes back, like a real one</h2>
              <p className="max-w-[48ch] text-muted-foreground">
                The next question depends on what you just said. Go vague and you&apos;ll be asked for the detail. Go off track
                and you&apos;ll be stopped mid-sentence.
              </p>
            </div>
            <figure className="m-0">
              <figcaption className="mb-4 text-sm text-muted-foreground">An example from an Amazon-style behavioral round</figcaption>
              <ol className="flex flex-col gap-5">
                {EXCHANGE.map((line, i) => (
                  <li key={i} className={cn("max-w-[34rem] text-lg leading-snug", line.who === "You" && "self-end text-muted-foreground")}>
                    <span className="mb-1 flex items-center gap-2 text-sm">
                      <span className="font-semibold text-foreground">{line.who}</span>
                      {line.note && <span className="rounded-full bg-warn/10 px-2 text-xs font-medium text-warn">{line.note}</span>}
                    </span>
                    {line.text}
                  </li>
                ))}
              </ol>
            </figure>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Rounds you can sit today</h2>
          <dl className="mt-8 border-b">
            {ROUNDS.map((r) => (
              <div key={r.id} className="grid gap-1 border-t py-5 sm:grid-cols-[2fr_3fr] sm:gap-20">
                <dt className="font-display text-xl font-semibold">{r.label}</dt>
                <dd className="text-muted-foreground">{r.blurb}</dd>
              </div>
            ))}
          </dl>
          <Link href="/interview/room" className={cn(buttonVariants({ size: "lg" }), "mt-8")}>
            Start an interview <ArrowRight aria-hidden />
          </Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
