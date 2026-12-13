"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { useWorkspace } from "@/components/shell/data";
import { auth } from "@/lib/api/auth";
import { queryKeys } from "@/lib/api/query-keys";
import type { Workspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { day } from "@/lib/member/member";
import { FactsLine, SettingRow } from "../facts-line";
import { SettingsTitle } from "../settings-frame";

export function GeneralPage() {
  const { user } = useAuth();
  const { data: workspace } = useWorkspace();
  const admin = user?.role === "admin";

  return (
    <>
      <SettingsTitle title="General">What everyone in the workspace shares.</SettingsTitle>
      {workspace && (
        <div className="flex flex-col">
          <FactsLine
            facts={[
              workspace.name,
              `${workspace.member_count} ${workspace.member_count === 1 ? "member" : "members"}`,
              `created ${day(workspace.created_at, Date.now())}`,
            ]}
          />
          <SettingRow label="Name">
            {admin ? (
              <Rename key={workspace.name} workspace={workspace} />
            ) : (
              <span className="n-body pt-1.5 text-n-text-1">{workspace.name}</span>
            )}
          </SettingRow>
        </div>
      )}
    </>
  );
}

function Rename({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(workspace.name);
  const changed = name.trim() !== "" && name.trim() !== workspace.name;

  const save = useMutation({
    mutationFn: () => auth.updateWorkspace({ name: name.trim() }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(queryKeys.workspace.current, saved);
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all });
      toast.success(`The workspace is now ${saved.name}`);
    },
  });

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) save.mutate();
      }}
    >
      <div className="flex items-start gap-2">
        <TextField
          label="Name"
          hideLabel
          className="w-72"
          value={name}
          maxLength={64}
          disabled={save.isPending}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!changed || save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
      <p className="n-meta text-n-text-3">Shown in the sidebar, in invites and on the sign-in page of an invite.</p>
    </form>
  );
}
