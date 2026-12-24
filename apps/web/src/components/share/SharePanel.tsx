"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, ExternalLink, LoaderCircle, Share2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/lib/resume/client";
import { linkedInUrl, type ShareState } from "@/lib/share/card";

const isLocal = () => /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(window.location.hostname);

/** Turns the public report card on and off, and hands over the link and picture. */
export function SharePanel({ sessionId, initial, strengths }: { sessionId: string; initial: ShareState; /** What "what went well" would show. */ strengths: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shared, setShared] = useState(initial);
  const [name, setName] = useState(initial.name);
  const [withStrengths, setWithStrengths] = useState(initial.strengths);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Changes with every save, so the preview isn't an old picture from the cache.
  const [version, setVersion] = useState(0);
  const [origin, setOrigin] = useState({ base: "", local: false });

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  function open() {
    setOrigin({ base: window.location.origin, local: isLocal() });
    dialog.current?.showModal();
  }

  const url = shared.path ? origin.base + shared.path : "";
  const image = shared.path ? `${shared.path}/opengraph-image?v=${version}` : "";
  const changed = shared.path !== null && (name.trim() !== shared.name || withStrengths !== shared.strengths);

  async function send(method: "PUT" | "DELETE") {
    setBusy(true);
    setError(null);
    const got = await api<ShareState>(`/api/interviews/${sessionId}/share`, {
      method,
      ...(method === "PUT" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, strengths: withStrengths }) } : {}),
    });
    if ("error" in got) setError(got.error);
    else if (method === "DELETE") setShared((s) => ({ ...s, path: null }));
    else {
      setShared(got.data);
      setName(got.data.name);
      setVersion(Date.now());
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Copying didn't work here. Select the link and copy it by hand.");
    }
  }

  return (
    <>
      <Button variant="outline" onClick={open}>
        <Share2 aria-hidden /> Share
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="share-title"
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border bg-card p-0 text-card-foreground shadow-elevate backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="share-title" className="font-display text-xl font-semibold">Share your report card</h2>
              <p className="text-sm text-muted-foreground">
                Anyone with the link sees your scores, the round, its style and the date. Your answers, transcript and advice stay private.
              </p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close" className="-mt-2 -mr-2 shrink-0" onClick={() => dialog.current?.close()}>
              <X aria-hidden />
            </Button>
          </div>

          {shared.path && (
            // eslint-disable-next-line @next/next/no-img-element -- made per card, so there is nothing to optimise
            <img src={image} alt="Your report card as it appears in a post" width={1200} height={630} className="h-auto w-full rounded-lg border bg-muted" />
          )}

          <Field label="Name on the card" hint="Leave it empty to share without your name.">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
          </Field>
          {strengths.length > 0 && (
            <div className="flex flex-col gap-1.5 text-sm">
              <label className="flex items-start gap-2.5 font-medium">
                <input type="checkbox" checked={withStrengths} onChange={(e) => setWithStrengths(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
                Also show what went well
              </label>
              <ul className="ml-6.5 list-disc pl-4 text-muted-foreground">
                {strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {shared.path && (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <Input readOnly value={url} aria-label="Link to your report card" onFocus={(e) => e.target.select()} />
                <Button variant="outline" onClick={copy} className="h-11">
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />} <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              {origin.local && (
                <p className="text-sm text-warn">
                  This link only works on this computer. Once the app is on the web, LinkedIn can open it and show the picture. Until then, download the picture and post that.
                </p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-bad">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {(!shared.path || changed) && (
              <Button onClick={() => send("PUT")} disabled={busy}>
                {busy && <LoaderCircle aria-hidden className="animate-spin" />}
                {shared.path ? "Update the card" : "Create a public link"}
              </Button>
            )}
            {shared.path && !changed && (
              <>
                <a href={linkedInUrl(url)} target="_blank" rel="noopener noreferrer" className={buttonVariants()}>
                  <ExternalLink aria-hidden /> Post on LinkedIn
                </a>
                <a href={image} download="interview-report-card.png" className={buttonVariants({ variant: "outline" })}>
                  <Download aria-hidden /> Download picture
                </a>
              </>
            )}
            {shared.path && (
              <Button variant="ghost" onClick={() => send("DELETE")} disabled={busy}>
                Stop sharing
              </Button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
