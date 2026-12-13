import { cn } from "../lib/utils";

/** the console's scope: tokens and theme. place it inside <body>,
    never on <html> */
export function ConsoleRoot({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div data-console="" className={cn("min-h-screen bg-n-bg text-n-text-1", className)}>
      {children}
    </div>
  );
}
