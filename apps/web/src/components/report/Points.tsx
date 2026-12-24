import { cn } from "@/lib/utils";

/** A titled bullet list; nothing when it's empty. */
export function Points({ title, items, className }: { title: string; items: string[]; className?: string }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className={cn("text-sm font-semibold", className)}>{title}</h3>
      <ul className="flex max-w-[65ch] list-disc flex-col gap-1.5 pl-5 text-sm marker:text-muted-foreground">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
