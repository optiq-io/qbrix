import { Button } from "@qbrix/ui/components/button";
import type { AutonomyLevel, ConnectionRequest, User } from "@/lib/api/types";
import { consentList, LEVEL_LABEL } from "@/lib/connection/level";
import { AuthorizeFrame, AuthorizeTitle } from "./frame";

const CONSENT_ORDER: AutonomyLevel[] = ["ask", "notify", "own"];

function webUri(uri: string | null): string | null {
  if (!uri) return null;
  try {
    const { protocol } = new URL(uri);
    return protocol === "https:" || protocol === "http:" ? uri : null;
  } catch {
    return null;
  }
}

export function ApprovalCard({
  request,
  workspace,
  role,
  pending,
  onDecide,
}: {
  request: ConnectionRequest;
  workspace: string;
  role: User["role"];
  pending: boolean;
  onDecide: (approve: boolean) => void;
}) {
  const client = request.client.name;
  const person = request.acts_for.name;
  const uri = webUri(request.client.uri);
  const viewer = role === "viewer";

  return (
    <AuthorizeFrame
      workspace={workspace}
      footnote={`After connecting, go back to ${client}. This tab can be closed.`}
    >
      <div className="flex flex-col gap-1.5">
        <AuthorizeTitle>
          {uri ? (
            <a href={uri} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {client}
            </a>
          ) : (
            client
          )}{" "}
          wants to act for you in {workspace}
        </AuthorizeTitle>
        <div className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="flex size-4 items-center justify-center rounded-full bg-n-viz-3 text-[9px] font-medium text-n-text-1"
          >
            {person.charAt(0).toUpperCase()}
          </span>
          <span className="n-meta text-n-text-2">
            Signed in as {person} · {role}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="n-body text-n-text-2">
          {viewer
            ? "It can read what you can read as a viewer, and can't make changes."
            : `It can do what you can do as ${role === "admin" ? "an" : "a"} ${role}, never more, and every change it makes shows as ${person} via ${client}. It reads what you can read without asking. ${request.renews ? "It keeps the levels you set for it:" : "It starts with these levels:"}`}
        </p>
        {!viewer && (
          <dl className="flex flex-col">
            {CONSENT_ORDER.filter((level) => request.autonomy[level].length > 0).map((level) => (
              <div key={level} className="flex gap-4 border-t border-n-line-2 py-2 first:border-t-0">
                <dt className="w-[76px] shrink-0 n-meta font-medium text-n-text-1">{LEVEL_LABEL[level]}</dt>
                <dd className="n-meta text-n-text-2">{consentList(request.autonomy[level])}</dd>
              </div>
            ))}
          </dl>
        )}
        {request.client.registered_by_itself && (
          <p className="n-meta text-n-text-3">
            {client} registered itself, so its name is the one it gave.
          </p>
        )}
      </div>

      <p className="n-meta text-n-text-3">
        {viewer ? "Revoke it" : "Change these levels or revoke it"} any time in Your connections, without signing out
        anywhere else. Access renews on its own while you use it, and ends after 90 days unused.
      </p>

      <div className="flex items-center gap-2">
        <Button disabled={pending} onClick={() => onDecide(true)}>
          Connect {client}
        </Button>
        <Button variant="quiet" disabled={pending} onClick={() => onDecide(false)}>
          Cancel
        </Button>
      </div>
    </AuthorizeFrame>
  );
}
