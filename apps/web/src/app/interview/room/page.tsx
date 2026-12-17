import { SiteHeader } from "@/components/site-header";
import { InterviewRoom } from "@/components/room/InterviewRoom";

export const metadata = { title: "Interview room · Interview Room" };

export default function InterviewRoomPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Mock interview</h1>
          <p className="text-sm text-muted-foreground">
            Pick a company and round, then talk it through out loud. If the voice service is offline, a scripted demo plays instead.
          </p>
        </div>
        <InterviewRoom />
      </main>
    </>
  );
}
