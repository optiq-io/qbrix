import { StagedEditsProvider } from "@/components/loop/staged-edits";

export default async function Layout({ params, children }: { params: Promise<{ loop: string }>; children: React.ReactNode }) {
  const { loop } = await params;
  return <StagedEditsProvider loopKey={decodeURIComponent(loop)}>{children}</StagedEditsProvider>;
}
