"use client";

import { Captions, CaptionsOff, Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/interview/format";
import { cn } from "@/lib/utils";

/** Everything you press during the interview. Sits under the stage so it never covers the interviewer. */
export function CallBar({
  elapsed,
  remaining,
  micOn,
  camOn,
  captionsOn,
  onMic,
  onCam,
  onCaptions,
  onLeave,
}: {
  elapsed: number;
  /** Time left when the interview has a set length, otherwise null and the bar counts up. */
  remaining: number | null;
  micOn: boolean;
  camOn: boolean;
  captionsOn: boolean;
  onMic: () => void;
  onCam: () => void;
  onCaptions: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="flex animate-rise items-center justify-between gap-3 rounded-xl border bg-card p-2.5 shadow-elevate sm:px-4">
      <span
        role="timer"
        aria-label={remaining === null ? "Time in interview" : "Time left"}
        className={cn("min-w-14 text-lg leading-tight font-semibold tabular-nums", remaining !== null && remaining < 60_000 && "text-bad")}
      >
        {formatDuration(remaining ?? elapsed)}
        {remaining !== null && <span className="block text-xs font-normal sm:ml-1.5 sm:inline sm:text-sm">left</span>}
      </span>
      <div className="flex items-center gap-2">
        <Toggle on={micOn} label={micOn ? "Mute" : "Unmute"} onClick={onMic}>
          {micOn ? <Mic /> : <MicOff />}
        </Toggle>
        <Toggle on={camOn} label={camOn ? "Turn camera off" : "Turn camera on"} onClick={onCam}>
          {camOn ? <Video /> : <VideoOff />}
        </Toggle>
        <Toggle on={captionsOn} quiet label={captionsOn ? "Hide captions" : "Show captions"} onClick={onCaptions}>
          {captionsOn ? <Captions /> : <CaptionsOff />}
        </Toggle>
      </div>
      <Button variant="destructive" className="h-11" onClick={onLeave}>
        <PhoneOff /> Leave
      </Button>
    </div>
  );
}

function Toggle({
  on,
  quiet = false,
  label,
  onClick,
  children,
}: {
  on: boolean;
  /** Off is an ordinary state (captions), not something to be warned about (mic, camera). */
  quiet?: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid size-11 place-items-center rounded-full outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/60 [&_svg]:size-5",
        on ? "bg-secondary hover:bg-accent" : quiet ? "border border-input text-muted-foreground hover:bg-accent" : "bg-bad/15 text-bad hover:bg-bad/25",
      )}
    >
      {children}
    </button>
  );
}
