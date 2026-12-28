import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("./check-docs.mjs", import.meta.url));

function check(t, text) {
  const dir = mkdtempSync(join(tmpdir(), "check-docs-"));
  t.after(() => rmSync(dir, { recursive: true }));
  writeFileSync(join(dir, "page.mdx"), text(dir));
  return { dir, ...spawnSync(process.execPath, [script, dir], { encoding: "utf-8" }) };
}

for (const language of ["js", "javascript"]) {
  test(`refuses ${language} frontmatter`, (t) => {
    const result = check(t, (dir) => {
      const marker = JSON.stringify(join(dir, "ran"));
      const order = `(process.getBuiltinModule("fs").writeFileSync(${marker}, ""), 1)`;
      return `---${language}\n{ title: "t", description: "d", order: ${order} }\n---\n\nbody\n`;
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /page\.mdx: frontmatter does not parse: write it as yaml/);
    assert.equal(existsSync(join(result.dir, "ran")), false);
  });
}

test("refuses json frontmatter", (t) => {
  const result = check(t, () => '---json\n{ "title": "t", "description": "d", "order": 1 }\n---\n\nbody\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /page\.mdx: frontmatter does not parse: write it as yaml/);
});

test("accepts yaml frontmatter", (t) => {
  const result = check(t, () => "---\ntitle: t\ndescription: d\norder: 1\n---\n\nbody\n");
  assert.equal(result.status, 0, result.stderr);
});
