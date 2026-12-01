import { MetricPage } from "@/components/next/metric/metric-page";

export default async function Page({ params }: { params: Promise<{ metric: string }> }) {
  const { metric } = await params;
  return <MetricPage name={decodeURIComponent(metric)} />;
}
