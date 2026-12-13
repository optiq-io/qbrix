import { GitHubReference } from "@qbrix/ui/components/github";

const PULL_REQUEST = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\S*/g;

export function SemanticText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(PULL_REQUEST)) {
    const start = match.index ?? 0;
    parts.push(text.slice(at, start));
    parts.push(<GitHubReference key={start} label={`${match[1]}#${match[2]}`} url={match[0]} />);
    at = start + match[0].length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}
