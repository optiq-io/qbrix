import { describe, expect, it } from "vitest";
import type { Connection } from "@/lib/api/types";
import { arrivedConnection, claudeCodeLine, clientLines } from "./mcp";

const URL = "https://qbrix.acme.dev/mcp";

function connection(id: string): Connection {
  return {
    id,
    client: { name: "Claude Code", uri: null, identity: "claude-code" },
    user: { id: "u1", name: "Mustafa" },
    created_at: "2026-12-10T10:00:00Z",
    last_used_at: null,
    levels_changed: [],
  };
}

describe("clientLines", () => {
  it("has a tab per common client, each carrying this install's address", () => {
    const lines = clientLines(URL);
    expect(lines.map((each) => each.label)).toEqual(["Claude Code", "Cursor", "Codex", "VS Code", "Other"]);
    for (const each of lines) expect(each.line).toContain(URL);
  });

  it("saves Claude Code's line as an address, not a local command", () => {
    expect(claudeCodeLine(URL)).toBe(`claude mcp add --transport http qbrix ${URL}`);
  });

  it("gives Other the address alone", () => {
    expect(clientLines(URL).at(-1)?.line).toBe(URL);
  });
});

describe("arrivedConnection", () => {
  it("is the connection that wasn't there when the page opened", () => {
    expect(arrivedConnection(new Set(["a"]), [connection("a"), connection("b")])?.id).toBe("b");
  });

  it("is nothing for a renewal, which keeps its id", () => {
    expect(arrivedConnection(new Set(["a"]), [connection("a")])).toBeUndefined();
  });
});
