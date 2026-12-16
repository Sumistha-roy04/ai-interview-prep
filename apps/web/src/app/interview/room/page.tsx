import { SiteHeader } from "@/components/site-header";
import { InterviewRoom } from "@/components/room/InterviewRoom";

export const metadata = { title: "Interview room · Interview Room" };

export default function InterviewRoomPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Behavioral interview · demo</h1>
          <p className="text-sm text-muted-foreground">
            A scripted 5-question demo of the room. In week 3 Maya starts listening to what you say and replying live.
          </p>
        </div>
        <InterviewRoom />
      </main>
    </>
  );
}
