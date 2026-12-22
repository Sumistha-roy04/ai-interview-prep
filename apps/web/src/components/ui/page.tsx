import * as React from "react";
import { cn } from "@/lib/utils";

/** Page body inside the app frame: width, padding and a staggered entrance. */
export function Page({ className, ...props }: React.ComponentProps<"main">) {
  return (
    <main
      className={cn("stagger mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8", className)}
      {...props}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-[65ch] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** What a panel shows before there is anything to show: say what will appear and how to get it there. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 py-2 text-sm">
      {icon && <span className="text-link [&_svg]:size-6">{icon}</span>}
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{title}</p>
        {children && <p className="max-w-[55ch] text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}
