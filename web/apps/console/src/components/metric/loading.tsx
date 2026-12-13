import { ObjectPage } from "@qbrix/ui/components/object-page";
import { SkeletonBlock, SkeletonHeader, SkeletonList, SkeletonRail } from "@qbrix/ui/components/skeleton";
import { routes } from "@/config/routes";

const COLUMNS = [{ lines: [140, 260, 160] }, { width: 252, lines: [120] }];

export function MetricsLoading() {
  return (
    <ObjectPage crumbs={[{ label: "Metrics" }]} rail={<SkeletonRail groups={[1, 5]} />}>
      <div aria-busy className="flex flex-col gap-10">
        <SkeletonHeader item={false} facts={3} />
        <SkeletonList columns={COLUMNS} rows={4} />
      </div>
    </ObjectPage>
  );
}

export function MetricLoading() {
  return (
    <ObjectPage crumbs={[{ label: "Metrics", href: routes.metrics }]} rail={<SkeletonRail groups={[4, 3, 3]} />}>
      <div aria-busy className="flex max-w-[860px] flex-col gap-10">
        <SkeletonHeader facts={4} />
        <SkeletonBlock height={64} />
        <SkeletonBlock height={160} />
        <SkeletonBlock height={120} />
      </div>
    </ObjectPage>
  );
}
