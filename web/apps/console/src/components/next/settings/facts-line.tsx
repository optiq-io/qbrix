export function FactsLine({ facts }: { facts: string[] }) {
  const [lead, ...rest] = facts;
  return (
    <p className="n-body flex flex-wrap items-center gap-x-2 pb-2 text-n-text-2">
      <span className="font-medium text-n-text-1">{lead}</span>
      {rest.map((fact) => (
        <span key={fact} className="flex items-center gap-2">
          <span aria-hidden className="text-n-text-3">
            ·
          </span>
          {fact}
        </span>
      ))}
    </p>
  );
}

export function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[160px_minmax(0,1fr)] items-start gap-4 border-t border-n-line-2 py-4">
      <span className="n-body pt-1.5 font-medium text-n-text-1">{label}</span>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}
