const PULL_REQUEST = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\S*/g;

export function SemanticText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(PULL_REQUEST)) {
    const start = match.index ?? 0;
    parts.push(text.slice(at, start));
    parts.push(
      <a
        key={start}
        href={match[0]}
        target="_blank"
        rel="noreferrer"
        className="font-n-mono text-n-text-1 underline decoration-n-line underline-offset-2 hover:decoration-n-text-1"
      >
        {match[1]}#{match[2]}
      </a>,
    );
    at = start + match[0].length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}
