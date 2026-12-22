import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { InterviewRoom } from "@/components/room/InterviewRoom";
import { configFromSearchParams } from "@/lib/interview/modes";

export const metadata = { title: "Interview room · Interview Room" };

export default function InterviewRoomPage(props: PageProps<"/interview/room">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Mock interview</h1>
          <p className="text-sm text-muted-foreground">
            Pick a company and round, then talk it through out loud or type your answers. If the voice service is
            offline, a scripted demo plays instead.
          </p>
        </div>
        <Suspense fallback={<div className="aspect-video w-full rounded-xl border bg-muted" />}>
          <RoomFromLink searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}

/** Links such as /interview/room?round=coding&company=google&difficulty=3 preselect the setup. */
async function RoomFromLink({ searchParams }: { searchParams: PageProps<"/interview/room">["searchParams"] }) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["company", "round", "difficulty"]) {
    const v = sp[key];
    if (typeof v === "string") params.set(key, v);
  }
  return <InterviewRoom initialConfig={configFromSearchParams(params)} />;
}
