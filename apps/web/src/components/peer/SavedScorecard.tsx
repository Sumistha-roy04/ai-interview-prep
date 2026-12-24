"use client";

import { useEffect, useState } from "react";
import type { Scorecard } from "@/lib/peer/types";
import { ScorecardForm } from "./Scorecard";

/** The scorecard on the page of a finished interview, with any private notes still waiting on this device. */
export function SavedScorecard({ code, candidate, initial, privateNotes }: { code: string; candidate: string; initial: Scorecard | null; privateNotes: string | null }) {
  const [notes, setNotes] = useState(privateNotes ?? "");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage can't be read while rendering on the server
    if (privateNotes === null) setNotes(sessionStorage.getItem(`peer-notes-${code}`) ?? "");
  }, [code, privateNotes]);
  return <ScorecardForm code={code} candidate={candidate} initial={initial} notes={notes} onNotes={setNotes} />;
}
