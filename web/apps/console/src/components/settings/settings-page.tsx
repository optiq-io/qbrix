"use client";

import { notFound } from "next/navigation";
import { useAuth } from "@/lib/auth/context";
import { AlertsPage } from "./alerts/alerts-page";
import { ConnectionPage } from "./connection-page";
import { GeneralPage } from "./general/general-page";
import { GitHubPage } from "./github/github-page";
import { KeysPage } from "./keys/keys-page";
import { MembersPage } from "./members/members-page";
import { ProfilePage } from "./profile/profile-page";
import { findSection, isSettingsScope, type SettingsScope } from "./section";
import { SettingsTitle } from "./settings-frame";
import { ThemeSwitch } from "./theme-switch";
import { WorkspaceConnections } from "./workspace-connections";
import { YourConnections } from "./your-connections";

function useSection(scope: string, slug: string) {
  const { user } = useAuth();
  const section = isSettingsScope(scope) ? findSection(scope, slug, user?.role) : undefined;
  if (!section) notFound();
  return { scope: scope as SettingsScope, section };
}

export function SettingsPage({ scope: rawScope, slug }: { scope: string; slug: string }) {
  const { scope, section } = useSection(rawScope, slug);

  if (slug === "connections") return scope === "you" ? <YourConnections /> : <WorkspaceConnections />;
  if (scope === "you" && slug === "profile") return <ProfilePage />;
  if (scope === "workspace" && slug === "general") return <GeneralPage />;
  if (scope === "workspace" && slug === "members") return <MembersPage />;
  if (scope === "workspace" && slug === "keys") return <KeysPage />;
  if (scope === "workspace" && slug === "alerts") return <AlertsPage />;
  if (scope === "workspace" && slug === "github") return <GitHubPage />;
  if (scope === "you" && slug === "appearance") {
    return (
      <>
        <SettingsTitle title="Appearance">Light, dark, or follow the system. Only this browser keeps it.</SettingsTitle>
        <div>
          <ThemeSwitch />
        </div>
      </>
    );
  }
  return <SettingsTitle title={section.label} />;
}

export function SettingsDetailPage({ scope: rawScope, slug, id }: { scope: string; slug: string; id: string }) {
  const { scope } = useSection(rawScope, slug);
  if (slug !== "connections") notFound();
  return <ConnectionPage scope={scope} id={id} />;
}
