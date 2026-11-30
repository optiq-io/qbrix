import type { Engine } from "@/lib/api/types";

type EngineSpec = { name: string; major: number | null; minor: number | null };

/** "spinoza" is the latest, "spinoza:1" follows the major, "spinoza:1.3" stays on that minor */
export function parseSpec(spec: string): EngineSpec {
  const [name, version] = spec.split(":");
  if (!version) return { name, major: null, minor: null };
  const [major, minor] = version.split(".");
  return { name, major: Number(major), minor: minor === undefined ? null : Number(minor) };
}

function title(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function engineLabel(spec: string, version?: string): string {
  const { name } = parseSpec(spec);
  return version ? `${title(name)} ${version}` : title(name);
}

/** a cycle's spec read as the version it keeps: it follows its major, or stays on a minor */
export function versionLine(spec: string, running: string): string {
  const { major, minor } = parseSpec(spec);
  if (minor !== null) return `stays on ${major}.${minor}`;
  return `follows ${major ?? running.split(".")[0]}.x`;
}

/** whether `next` only switches the cycle between following its major and staying on the
    minor it runs, which keeps what it learned. the server applies it the same way */
export function isVersionSwitch(cycle: { engine: string; engine_version: string }, next: string): boolean {
  const spec = parseSpec(next);
  const running = parseSpec(cycle.engine);
  return (
    spec.name === running.name &&
    spec.major !== null &&
    spec.major === running.major &&
    (spec.minor === null || `${spec.major}.${spec.minor}` === cycle.engine_version)
  );
}

/** the version a spec resolves to in the catalog: its own minor, or the newest of its major */
export function resolvedVersion(spec: string, catalog: Engine[] | undefined): string | undefined {
  const { name, major, minor } = parseSpec(spec);
  const engine = catalog?.find((candidate) => candidate.name === name);
  if (!engine) return undefined;
  if (major === null) return engine.latest;
  if (minor !== null) return `${major}.${minor}`;
  return engine.versions.filter((version) => version.split(".")[0] === String(major)).at(-1);
}

/** how a diff chip names an engine: "spinoza 1.3" */
export function engineChip(spec: string, version: string | undefined): string {
  const { name } = parseSpec(spec);
  return version ? `${name} ${version}` : name;
}
