import { ObjectPage } from "@qbrix/ui/components/object-page";
import { SkeletonBlock, SkeletonText } from "@qbrix/ui/components/skeleton";

export const INBOX_BODY = "flex p-0";
export const INBOX_LIST = "flex w-[364px] shrink-0 flex-col gap-4 border-r border-n-line-2 p-2 pt-4";
export const INBOX_PANE = "relative isolate min-w-0 max-w-[912px] flex-1 px-6 py-8";

const ROWS = [3, 2];

export function InboxLoading() {
  return (
    <ObjectPage crumbs={[{ label: "Inbox" }]} bodyClassName={INBOX_BODY}>
      <div aria-busy className={INBOX_LIST}>
        {ROWS.map((count, group) => (
          <div key={group} className="flex flex-col gap-1">
            <div className="px-3 pt-1">
              <SkeletonText type="label" width={120} />
            </div>
            {Array.from({ length: count }, (_, row) => (
              <div key={row} className="flex gap-2 px-3 py-2">
                <span className="size-5 shrink-0 rounded-n-control bg-n-fill-2" />
                <div className="flex flex-col gap-1.5">
                  <SkeletonText type="meta" width={140} />
                  <SkeletonText width={260} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div aria-busy className={INBOX_PANE}>
        <div className="flex flex-col gap-5">
          <SkeletonText type="label" width={160} />
          <SkeletonBlock height={64} className="max-w-[560px]" />
          <SkeletonText type="body" width={320} />
          <SkeletonBlock height={120} />
        </div>
      </div>
    </ObjectPage>
  );
}
