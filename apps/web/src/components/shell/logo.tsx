import { cn } from "@/lib/utils";

/** The mark: the interviewer's lamp, lit, over the desk. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="#1d4a50" />
      <path d="M12 7h8l3.5 9h-15z" fill="#f5b041" />
      <path d="M16 16v7" stroke="#f3efe6" strokeWidth="2" />
      <path d="M7 24h18" stroke="#f3efe6" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
