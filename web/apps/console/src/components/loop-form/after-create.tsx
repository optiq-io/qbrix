import { AskYourAgent, Code } from "@qbrix/ui/components/empty";
import { RailSection } from "@qbrix/ui/components/object-page";
import { wireCalls } from "@qbrix/ui/components/wire";
import { START_LOOP } from "@/lib/loop/new-loop";

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h3 className="n-body font-medium text-n-text-1">{title}</h3>
      <p className="n-meta text-n-text-2">{children}</p>
    </div>
  );
}

export function AfterCreate({ loopKey, metricName }: { loopKey: string; metricName: string | null }) {
  const calls = wireCalls({ loopKey: loopKey || "your-loop", metricName: metricName || "your_metric" });
  return (
    <>
      <RailSection title="After you create it">
        <Step title="1  It's a draft">Calls to select already work and get the fallback, so wiring it is safe.</Step>
        <Step title="2  Wire it">Ask for the decision:</Step>
        <Code>{calls.select}</Code>
        <p className="n-meta text-n-text-2">Then send the result where it happens: in the code that called select,</p>
        <Code>{calls.outcome}</Code>
        <p className="n-meta text-n-text-2">or somewhere else, with the decisions token or the unit from a server:</p>
        <Code>{calls.track}</Code>
        <Step title="3  Launch">Starts cycle 1 at an even split.</Step>
      </RailSection>
      <div className="mt-auto flex flex-col gap-2">
        <AskYourAgent label="Or ask your agent to set it up" prompts={[START_LOOP]} />
        <p className="n-meta text-n-text-3">
          It finds the place in your code and drafts the loop. Nothing changes for your users until it launches.
        </p>
      </div>
    </>
  );
}
