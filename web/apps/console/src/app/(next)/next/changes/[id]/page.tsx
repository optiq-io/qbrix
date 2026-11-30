import { ChangePageView } from "@/components/next/change/change-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChangePageView id={decodeURIComponent(id)} />;
}
