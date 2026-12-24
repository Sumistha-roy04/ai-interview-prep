import { cache, Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Check } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Page, Skeleton } from "@/components/ui/page";
import { ProgressBar, ScoreRing } from "@/components/ui/progress";
import { cardDate, cardStyle, cardTitle, DIFFICULTY_LABEL } from "@/lib/share/card";
import { loadCard } from "@/lib/share/store";

const load = cache(loadCard);

export async function generateMetadata({ params }: PageProps<"/share/[slug]">): Promise<Metadata> {
  await connection();
  const card = await load((await params).slug);
  if (!card) return { title: "Not shared · Interview Room", robots: { index: false } };
  const title = `${card.name ? `${card.name}: ` : ""}${card.overall}/100 in a ${cardTitle(card).toLowerCase().replace(/^hr\b/, "HR")}`;
  const description = `${cardStyle(card.company)} mock interview on ${cardDate(card.date)}, scored by Interview Room.`;
  return {
    title: `${title} · Interview Room`,
    description,
    // For people who are given the link, not for search results.
    robots: { index: false },
    openGraph: { title, description, type: "article", siteName: "Interview Room" },
    twitter: { card: "summary_large_image", title, description },
  };
}

async function SharedCard({ params }: { params: PageProps<"/share/[slug]">["params"] }) {
  await connection(); // per request, so a card goes away the moment its owner stops sharing
  const card = await load((await params).slug);
  if (!card) notFound();
  const facts = [cardStyle(card.company), DIFFICULTY_LABEL[card.difficulty - 1], cardDate(card.date)].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        {card.name && <p className="text-lg font-semibold text-link">{card.name}</p>}
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{cardTitle(card)}</h1>
        <p className="text-muted-foreground">{facts}</p>
      </header>
      <Card>
        <CardContent className="grid items-center gap-x-10 gap-y-6 md:grid-cols-[auto_minmax(0,1fr)]">
          <ScoreRing value={card.overall} label="Overall score" size={176} className="justify-self-center" />
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {card.parts.map((p) => (
              <ProgressBar key={p.label} label={p.label} value={p.value} tone="score" valueText={`${p.value} / 100`} />
            ))}
          </div>
        </CardContent>
      </Card>
      {card.strengths.length > 0 && (
        <section aria-labelledby="well" className="flex flex-col gap-3">
          <h2 id="well" className="font-display text-xl font-semibold">What went well</h2>
          <ul className="flex max-w-[65ch] flex-col gap-2">
            {card.strengths.map((s) => (
              <li key={s} className="flex gap-3">
                <Check aria-hidden className="mt-1 size-4 shrink-0 text-good" />
                {s}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-col items-start gap-4 border-t pt-6">
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          This was a mock interview with an AI interviewer, taken for practice. The scores come from Interview Room, and the
          interview wasn&apos;t given by or linked to any company.
        </p>
        <Link href="/interview/room" className={buttonVariants()}>
          Try an interview yourself
        </Link>
      </div>
    </div>
  );
}

export default function SharePage(props: PageProps<"/share/[slug]">) {
  return (
    <>
      <SiteHeader />
      <Page className="max-w-4xl">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <SharedCard params={props.params} />
        </Suspense>
      </Page>
      <SiteFooter />
    </>
  );
}
