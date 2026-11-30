import { StagedEditsProvider } from "@/components/next/loop/staged-edits";

export default async function Layout({ params, children }: { params: Promise<{ loop: string }>; children: React.ReactNode }) {
  const { loop } = await params;
  return <StagedEditsProvider loopKey={decodeURIComponent(loop)}>{children}</StagedEditsProvider>;
}
