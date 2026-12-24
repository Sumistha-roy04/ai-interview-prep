import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { InterviewRoom } from "@/components/room/InterviewRoom";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { RESUME_ROUND, configFromSearchParams } from "@/lib/interview/modes";
import { resumeForInterview } from "@/lib/resume/store";

export const metadata = { title: "Mock interview · Interview Room" };

export default function InterviewRoomPage(props: PageProps<"/interview/room">) {
  return (
    <Page className="max-w-[100rem] gap-4">
      <PageHeader title="Mock interview" />
      <Suspense fallback={<Skeleton className="aspect-video lg:mr-[25rem]" />}>
        <RoomFromLink searchParams={props.searchParams} />
      </Suspense>
    </Page>
  );
}

/** Links such as /interview/room?round=coding&company=google&difficulty=3 preselect the setup. */
async function RoomFromLink({ searchParams }: { searchParams: PageProps<"/interview/room">["searchParams"] }) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["company", "round", "difficulty", "persona"]) {
    const v = sp[key];
    if (typeof v === "string") params.set(key, v);
  }
  const config = configFromSearchParams(params);
  // /resume/<id> links here with ?resume=<id>&q=<question ids>.
  if (typeof sp.resume === "string") {
    await connection(); // per request: the Supabase client reads the clock
    const resume = await resumeForInterview(sp.resume, typeof sp.q === "string" ? sp.q.split(",") : []);
    if (!resume) redirect("/resume");
    return <InterviewRoom initialConfig={{ ...config, round: RESUME_ROUND.id, resume }} />;
  }
  return <InterviewRoom initialConfig={config} />;
}
