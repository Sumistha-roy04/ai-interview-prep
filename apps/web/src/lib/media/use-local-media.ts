"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type MediaStatus = "idle" | "requesting" | "ready" | "denied" | "unavailable";

/** Camera + mic for the self-view tile and voice detection. Echo cancellation keeps the avatar's voice out. */
export function useLocalMedia({ cameraOptional = false }: { /** Carry on with only a mic when there's no camera. */ cameraOptional?: boolean } = {}) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<MediaStatus>("idle");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const streamRef = useRef<MediaStream | null>(null);

  const request = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return null;
    }
    setStatus("requesting");
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    try {
      const s = await navigator.mediaDevices
        .getUserMedia({ audio, video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } })
        .catch((e: unknown) => {
          const noCamera = e instanceof DOMException && (e.name === "NotFoundError" || e.name === "NotReadableError");
          if (!cameraOptional || !noCamera) throw e;
          setCamOn(false);
          return navigator.mediaDevices.getUserMedia({ audio });
        });
      streamRef.current = s;
      setStream(s);
      setStatus("ready");
      return s;
    } catch (e) {
      setStatus(e instanceof DOMException && e.name === "NotAllowedError" ? "denied" : "unavailable");
      return null;
    }
  }, [cameraOptional]);

  const toggleMic = useCallback(() => {
    setMicOn((on) => {
      streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !on));
      return !on;
    });
  }, []);

  const toggleCam = useCallback(() => {
    setCamOn((on) => {
      streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !on));
      return !on;
    });
  }, []);

  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
    setStatus("idle");
  }, []);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  return { stream, status, micOn, camOn, request, toggleMic, toggleCam, release };
}
