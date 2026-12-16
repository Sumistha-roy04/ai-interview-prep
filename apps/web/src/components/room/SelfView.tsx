"use client";

import { useEffect, useRef } from "react";
import { VideoOff } from "lucide-react";
import { cn } from "@/lib/utils";

export function SelfView({
  stream,
  camOn,
  speaking,
  className,
}: {
  stream: MediaStream | null;
  camOn: boolean;
  speaking: boolean;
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
      <span className="absolute bottom-1.5 left-2 rounded bg-black/50 px-1.5 py-0.5 text-[11px] text-white">You</span>
    </div>
  );
}
