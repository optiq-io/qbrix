import { MetricPage } from "@/components/metric/metric-page";

export default async function Page({ params }: { params: Promise<{ metric: string }> }) {
  const { metric } = await params;
  return <MetricPage name={decodeURIComponent(metric)} />;
}
