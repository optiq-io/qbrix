import { cn } from "@qbrix/ui/lib/utils";

export function Part({
  title,
  note,
  className,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-baseline gap-3">
        <h2 className="n-body font-semibold text-n-text-1">{title}</h2>
        {note && <span className="n-meta ml-auto text-n-text-3">{note}</span>}
      </div>
      {children}
    </section>
  );
}
