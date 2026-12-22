import { Suspense } from "react";
import { InterviewRoom } from "@/components/room/InterviewRoom";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { configFromSearchParams } from "@/lib/interview/modes";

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
  for (const key of ["company", "round", "difficulty"]) {
    const v = sp[key];
    if (typeof v === "string") params.set(key, v);
  }
  return <InterviewRoom initialConfig={configFromSearchParams(params)} />;
}
