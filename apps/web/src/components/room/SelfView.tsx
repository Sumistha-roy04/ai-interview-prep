"use client";

import { useEffect, useRef } from "react";
import { VideoOff } from "lucide-react";
import { cn } from "@/lib/utils";

export function SelfView({
  stream,
  camOn,
  speaking,
  hidden = false,
  recording = false,
  className,
}: {
  stream: MediaStream | null;
  camOn: boolean;
  speaking: boolean;
  /** The camera is on but the candidate isn't in the picture. */
  hidden?: boolean;
  recording?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg bg-neutral-800 shadow-lg ring-2 transition-[box-shadow,ring-color]",
        speaking ? "ring-emerald-400" : "ring-white/10",
        className,
      )}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn("h-full w-full -scale-x-100 object-cover", (!stream || !camOn) && "invisible")}
      />
      {(!stream || !camOn) && (
        <div className="absolute inset-0 grid place-items-center text-neutral-400">
          <VideoOff className="size-6" />
        </div>
      )}
      {hidden && camOn && (
        <span role="status" className="absolute inset-x-1.5 top-1.5 rounded bg-black/70 px-1.5 py-1 text-center text-[11px] text-white">
          Move into the picture
        </span>
      )}
      <span className="absolute bottom-1.5 left-2 flex items-center gap-1.5 rounded bg-black/50 px-1.5 py-0.5 text-[11px] text-white">
        {recording && <span aria-hidden className="size-2 rounded-full bg-red-500" />}
        {recording ? "Recording" : "You"}
      </span>
    </div>
  );
}
