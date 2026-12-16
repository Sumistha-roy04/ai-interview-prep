import { SiteHeader } from "@/components/site-header";
import { AvatarStage } from "@/components/avatar/AvatarStage";

export const metadata = { title: "Meet the interviewer · Interview Room" };

export default function AvatarSpikePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Meet your interviewer</h1>
          <p className="text-muted-foreground">
            Week 1 spike: a 3D avatar that speaks one sentence with lip-sync. With the voice service running it
            uses Kokoro TTS; without it, your browser&apos;s voice.
          </p>
        </div>
        <AvatarStage />
      </main>
    </>
  );
}
