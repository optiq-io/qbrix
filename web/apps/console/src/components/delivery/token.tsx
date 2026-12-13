"use client";

import { Check, ChevronDown } from "lucide-react";
import { PANEL } from "@qbrix/ui/components/overlay";
import { usePopover } from "@qbrix/ui/components/popover";
import { cn } from "@qbrix/ui/lib/utils";

export type TokenTone = "plain" | "staged" | "outline";

const TONE: Record<TokenTone, string> = {
  plain: "bg-n-fill-2 text-n-text-1",
  staged: "bg-n-new-bg text-n-new-fg",
  outline: "border border-n-line bg-n-fill-1 text-n-text-1",
};

const CHIP = "n-support inline-flex items-center rounded-n-chip px-2 py-px font-medium";

/** a value inside a delivery rule's sentence */
export function Token({
  tone = "plain",
  mono = false,
  className,
  children,
}: {
  tone?: TokenTone;
  /** for a property's name, which is a key */
  mono?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return <span className={cn(CHIP, TONE[tone], mono && "font-n-mono", className)}>{children}</span>;
}

/** a token you type into; it grows with what it holds */
export function TokenInput({
  label,
  tone = "plain",
  mono = false,
  invalid = false,
  className,
  value,
  placeholder,
  ...props
}: Omit<React.ComponentProps<"input">, "aria-label" | "value"> & {
  label: string;
  value: string;
  tone?: TokenTone;
  mono?: boolean;
  invalid?: boolean;
}) {
  return (
    <input
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={value}
      placeholder={placeholder}
      size={Math.max(value.length, placeholder?.length ?? 0, 2)}
      spellCheck={false}
      autoComplete="off"
      className={cn(
        CHIP,
        TONE[tone],
        mono && "font-n-mono",
        "min-w-8 [field-sizing:content] outline-none placeholder:font-normal placeholder:text-n-text-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-n-ink aria-invalid:outline-1 aria-invalid:outline-n-no-fg",
        className,
      )}
      {...props}
    />
  );
}

export type TokenChoice<T extends string> = { value: T; label: string };

/** a token that opens a list of choices: an operator, an option */
export function TokenSelect<T extends string>({
  label,
  value,
  choices,
  tone = "plain",
  onChange,
}: {
  label: string;
  value: T;
  choices: TokenChoice<T>[];
  tone?: TokenTone;
  onChange: (value: T) => void;
}) {
  const { open, setOpen, close, wrapperRef, triggerRef, contentRef, onContentKeyDown, onTriggerKeyDown } =
    usePopover("option");
  const selected = choices.find((choice) => choice.value === value);

  return (
    <div ref={wrapperRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${selected?.label ?? value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onTriggerKeyDown}
        className={cn(CHIP, TONE[tone], "gap-1 outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-n-ink")}
      >
        {selected?.label ?? value}
        <ChevronDown size={12} className="shrink-0 opacity-60" />
      </button>
      {open && (
        <div
          ref={contentRef}
          role="listbox"
          aria-label={label}
          onKeyDown={onContentKeyDown}
          className={cn(
            PANEL,
            "absolute left-0 top-[calc(100%+4px)] z-30 flex max-h-72 min-w-44 flex-col overflow-y-auto p-1 shadow-[0_8px_24px_#0000001f]",
          )}
        >
          {choices.map((choice) => (
            <button
              key={choice.value}
              type="button"
              role="option"
              aria-selected={choice.value === value}
              tabIndex={-1}
              onClick={() => {
                close();
                onChange(choice.value);
              }}
              className="n-body flex w-full items-center gap-2 rounded-n-chip px-2.5 py-1.5 text-left text-n-text-1 outline-none hover:bg-n-fill-1 focus:bg-n-fill-1"
            >
              <span className="flex-1">{choice.label}</span>
              {choice.value === value && <Check size={14} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
