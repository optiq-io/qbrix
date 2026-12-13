"use client";

import { Check, ChevronDown } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { PANEL } from "@qbrix/ui/components/overlay";
import { usePopover } from "@qbrix/ui/components/popover";
import { ROLES, roleLabel, type Role } from "@/lib/member/member";

export function RoleMenu({
  role,
  who,
  pending,
  onPick,
}: {
  role: Role;
  who: string;
  pending: boolean;
  onPick: (role: Role) => void;
}) {
  const { open, setOpen, close, wrapperRef, triggerRef, contentRef, onContentKeyDown, onTriggerKeyDown } =
    usePopover("menuitem");

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${who}'s role: ${roleLabel(role)}`}
        disabled={pending}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={onTriggerKeyDown}
        className="n-meta -ml-1.5 flex items-center gap-1 rounded-n-chip px-1.5 py-0.5 text-n-text-1 outline-none hover:bg-n-fill-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink disabled:text-n-text-3"
      >
        {roleLabel(role)}
        <ChevronDown size={12} className="text-n-text-3" />
      </button>

      {open && (
        <div
          ref={contentRef}
          role="menu"
          aria-label={`${who}'s role`}
          onKeyDown={onContentKeyDown}
          className={cn(PANEL, "absolute left-0 top-[calc(100%+4px)] z-30 flex w-64 flex-col p-1 shadow-[0_8px_24px_#0000001f]")}
        >
          {ROLES.map((option) => {
            const checked = option.value === role;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                tabIndex={-1}
                onClick={() => {
                  close();
                  if (!checked) onPick(option.value);
                }}
                className="flex w-full items-start gap-2 rounded-n-chip px-2.5 py-1.5 text-left outline-none hover:bg-n-fill-1 focus:bg-n-fill-1"
              >
                <span className="flex w-4 shrink-0 pt-0.5">{checked && <Check size={14} className="text-n-text-1" />}</span>
                <span className="flex min-w-0 flex-col">
                  <span className="n-body text-n-text-1">{option.label}</span>
                  <span className="n-meta text-n-text-3">{option.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
