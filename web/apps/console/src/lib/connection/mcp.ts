import type { Connection } from "@/lib/api/types";

export type ClientId = "claude-code" | "cursor" | "codex" | "vscode" | "other";

export interface ClientLine {
  id: ClientId;
  label: string;
  /** what to copy */
  line: string;
  /** what to do with it, and what the client does next */
  next: string;
}

/** where this install serves MCP, from the address the console talks to */
export function mcpUrl(): string {
  return `${new URL(process.env.NEXT_PUBLIC_API_URL || "/", window.location.origin).origin}/mcp`;
}

export function claudeCodeLine(url: string): string {
  return `claude mcp add --transport http qbrix ${url}`;
}

export function clientLines(url: string): ClientLine[] {
  return [
    {
      id: "claude-code",
      label: "Claude Code",
      line: claudeCodeLine(url),
      next: "Run it in your project's terminal, then run /mcp in Claude Code and choose qbrix to sign in. This install's address is filled in.",
    },
    {
      id: "cursor",
      label: "Cursor",
      line: `{ "mcpServers": { "qbrix": { "url": "${url}" } } }`,
      next: "Add it to ~/.cursor/mcp.json and reload Cursor. Cursor opens this console to sign in the first time it uses qbrix.",
    },
    {
      id: "codex",
      label: "Codex",
      line: `codex mcp add qbrix --url ${url}\ncodex mcp login qbrix`,
      next: "Run both in any terminal. The first adds the server; the second opens this console to sign in.",
    },
    {
      id: "vscode",
      label: "VS Code",
      line: `code --add-mcp '{"name": "qbrix", "type": "http", "url": "${url}"}'`,
      next: "Run it in any terminal. VS Code adds qbrix to your user settings and opens this console to sign in when it starts the server.",
    },
    {
      id: "other",
      label: "Other",
      line: url,
      next: "Any client that connects to MCP over HTTP takes this address, Claude Desktop's connectors included. It signs in through this console the same way.",
    },
  ];
}

/** the first connection that wasn't there when the page opened; a renewal keeps its id, so it is never one */
export function arrivedConnection(before: ReadonlySet<string>, now: Connection[]): Connection | undefined {
  return now.find((connection) => !before.has(connection.id));
}
