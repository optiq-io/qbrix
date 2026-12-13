import { routes } from "../../config/routes";
import type { User } from "@/lib/api/types";

export type SettingsScope = "you" | "workspace";

/** `admin`: absent for members and viewers, and not found at its address */
export type SettingsSection = { slug: string; label: string; admin?: boolean };

export const settingsSections: Record<SettingsScope, SettingsSection[]> = {
  you: [
    { slug: "profile", label: "Profile" },
    { slug: "appearance", label: "Appearance" },
    { slug: "connections", label: "Your connections" },
  ],
  workspace: [
    { slug: "general", label: "General" },
    { slug: "members", label: "Members" },
    { slug: "connections", label: "Connections", admin: true },
    { slug: "keys", label: "Keys" },
    { slug: "alerts", label: "Alerts" },
    { slug: "github", label: "GitHub" },
  ],
};

export function isSettingsScope(value: string): value is SettingsScope {
  return value === "you" || value === "workspace";
}

/** where a settings path points: `/settings/{scope}/{section}/{id}`; no scope for any other path */
export function settingsAt(pathname: string): { scope?: SettingsScope; slug?: string; id?: string } {
  const [, root, scope, slug, id] = pathname.split("/");
  if (root !== "settings" || !scope || !isSettingsScope(scope)) return {};
  return { scope, slug, id };
}

export function visibleSections(scope: SettingsScope, role: User["role"] | undefined): SettingsSection[] {
  return settingsSections[scope].filter((section) => !section.admin || role === "admin");
}

export function findSection(scope: SettingsScope, slug: string, role: User["role"] | undefined): SettingsSection | undefined {
  return visibleSections(scope, role).find((section) => section.slug === slug);
}

export function settingsHref(scope: SettingsScope, slug: string, id?: string): string {
  const href = scope === "you" ? routes.yourSettings(slug) : routes.workspaceSettings(slug);
  return id ? `${href}/${encodeURIComponent(id)}` : href;
}

export const yourSettingsHome = settingsHref("you", settingsSections.you[0].slug);
export const workspaceSettingsHome = settingsHref("workspace", settingsSections.workspace[0].slug);

export const connectClientHref = settingsHref("you", "connections", "connect");
