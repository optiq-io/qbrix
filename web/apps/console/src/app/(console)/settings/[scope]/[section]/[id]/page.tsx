import { SettingsDetailPage } from "@/components/settings/settings-page";

export default async function Page({ params }: { params: Promise<{ scope: string; section: string; id: string }> }) {
  const { scope, section, id } = await params;
  return <SettingsDetailPage scope={scope} slug={section} id={decodeURIComponent(id)} />;
}
