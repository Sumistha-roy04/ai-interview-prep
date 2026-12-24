"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";

const never = () => () => {};

/** The link to send to the other person. */
export function InviteLink({ code }: { code: string }) {
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const [copied, setCopied] = useState(false);
  const link = `${origin}/peer/${code}`;
  return (
    <div className="flex max-w-lg gap-2">
      <Input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1" />
      <Button
        variant="outline"
        className="h-11"
        onClick={() =>
          navigator.clipboard?.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
        }
      >
        {copied ? <Check /> : <Copy />} <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </Button>
    </div>
  );
}
