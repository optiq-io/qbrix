"use client";

import Link from "next/link";
import { QbrixMark } from "@qbrix/ui/components/mark";
import { cn } from "@qbrix/ui/lib/utils";
import { useDeployment } from "@/lib/deployment";

const DOCS = { label: "Docs", href: "https://qbrix.io/docs" };
const CLOUD_LINKS = [
  { label: "Privacy", href: "https://qbrix.io/privacy" },
  { label: "Terms", href: "https://qbrix.io/terms" },
];

function Brand() {
  return (
    <Link href="/" className="flex w-fit items-center gap-2 text-n-text-1">
      <QbrixMark size={22} className="text-n-ink" />
      <span className="text-[17px] font-semibold leading-[1.45]">qbrix</span>
    </Link>
  );
}

function Foot() {
  const { isCloud } = useDeployment();
  const links = isCloud ? [DOCS, ...CLOUD_LINKS] : [DOCS];
  return (
    <nav className="flex gap-4">
      {links.map((link) => (
        <a key={link.label} href={link.href} className="n-meta text-n-text-3 hover:text-n-text-1">
          {link.label}
        </a>
      ))}
    </nav>
  );
}

/** the dawn: a ground of three colours, two glows and the mark's ring and stem. decoration only */
function Dawn({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div
      className={cn(
        "relative isolate overflow-hidden bg-linear-160 from-n-dawn-from via-n-dawn-via via-55% to-n-dawn-to",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Glows({ big = false }: { big?: boolean }) {
  return big ? (
    <>
      <span aria-hidden className="absolute -top-40 left-[61%] -z-10 size-[640px] rounded-full bg-n-dawn-glow-1 opacity-70 blur-[140px]" />
      <span aria-hidden className="absolute top-[58%] -left-40 -z-10 h-[480px] w-[640px] rounded-full bg-n-dawn-glow-2 opacity-60 blur-[150px]" />
      <span aria-hidden className="absolute -top-30 left-[58%] -z-10 size-[560px] rounded-full border-[52px] border-n-dawn-mark opacity-85" />
      <span aria-hidden className="absolute -top-5 left-[calc(58%+508px)] -z-10 h-[700px] w-[52px] bg-n-dawn-mark opacity-85" />
    </>
  ) : (
    <>
      <span aria-hidden className="absolute -top-30 left-[300px] -z-10 size-[520px] rounded-full bg-n-dawn-glow-1 opacity-70 blur-[120px]" />
      <span aria-hidden className="absolute top-[560px] -left-35 -z-10 h-[420px] w-[520px] rounded-full bg-n-dawn-glow-2 opacity-60 blur-[130px]" />
      <span aria-hidden className="absolute -top-15 left-[290px] -z-10 size-[300px] rounded-full border-[30px] border-n-dawn-mark opacity-90" />
      <span aria-hidden className="absolute -top-1.5 left-[560px] -z-10 h-[390px] w-[30px] bg-n-dawn-mark opacity-90" />
    </>
  );
}

/** every signed-out page: the form on the left, the dawn on the right. `line` is the one line,
    shown on sign in and register only */
export function AuthPage({ line = false, children }: { line?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <main className="flex min-w-0 flex-1 flex-col justify-between gap-12 px-6 py-8 sm:px-12 sm:py-10">
        <Brand />
        <div className="flex justify-center">
          <div className="flex w-full max-w-[360px] flex-col">{children}</div>
        </div>
        <Foot />
      </main>
      <Dawn className="hidden w-[640px] shrink-0 lg:block">
        <Glows />
        {line && (
          <div className="absolute inset-x-14 bottom-[136px] flex flex-col gap-2">
            <p className="text-[26px] font-semibold leading-[1.45] text-n-text-1">
              Ship every idea, let your product grow.
            </p>
            <p className="text-[14px] leading-[1.45] text-n-text-2">
              qbrix tests and deploys what you try, and tells you when something needs you.
            </p>
          </div>
        )}
      </Dawn>
    </div>
  );
}

/** the editorial page: the whole page on the dawn */
export function AuthEditorial({ children }: { children: React.ReactNode }) {
  return (
    <Dawn className="flex min-h-screen flex-col gap-16 px-6 py-10 sm:px-24 sm:py-12">
      <Glows big />
      <Brand />
      <main className="flex flex-1 flex-col justify-between gap-16">{children}</main>
    </Dawn>
  );
}

export function AuthTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold leading-[1.45] text-n-text-1">{title}</h1>
      {children && <p className="text-[14px] leading-[1.5] text-n-text-2">{children}</p>}
    </div>
  );
}

/** the page's own content under its title */
export function AuthBody({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 flex flex-col gap-3">{children}</div>;
}

/** a line under the actions, such as "No account yet? Register" */
export function AuthAside({ children }: { children: React.ReactNode }) {
  return <p className="n-body mt-1 text-center text-n-text-2">{children}</p>;
}

export function AsideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-medium text-n-text-1 hover:underline">
      {children}
    </Link>
  );
}

export function AsideButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="font-medium text-n-text-1 hover:underline disabled:opacity-50">
      {children}
    </button>
  );
}
