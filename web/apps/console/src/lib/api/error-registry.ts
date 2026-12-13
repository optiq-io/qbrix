import { routes } from "@/config/routes";

export type ErrorAction = {
  label: string;
  href?: string;
};

export type ErrorEntry = {
  title: string;
  description?: (detail: string, context?: Record<string, unknown>) => string;
  hint?: string;
  action?: ErrorAction;
};

export const errorRegistry: Record<string, ErrorEntry> = {
  PIN_TARGET_NOT_FOUND: {
    title: "Couldn't pin this",
    description: () => "It's no longer in this workspace.",
  },
  API_KEY_LIMIT_REACHED: {
    title: "API key limit reached",
    description: () =>
      "Your workspace has used every active API key your plan allows, across all its members. Revoke an existing key or upgrade to create more.",
    action: { label: "Manage keys", href: routes.workspaceSettings("keys") },
  },
  UNKNOWN_PRICE_ID: {
    title: "That plan can't be purchased right now",
    description: () =>
      "Checkout was refused because this deployment has no Stripe price configured for the plan. Nothing was charged.",
    hint: "This is a configuration problem, not something you did — contact support and we'll sort it.",
  },
  RATE_LIMITED: {
    title: "Rate limit exceeded",
    description: () =>
      "You're sending requests faster than your plan allows. Slow down or upgrade for a higher rate limit.",
    action: { label: "Compare plans", href: routes.onboardingBilling },
  },
  INSUFFICIENT_SCOPES: {
    title: "Not enough permissions",
    hint: "Ask a workspace admin to grant you the role or scope needed for this action.",
  },
  FORBIDDEN: {
    title: "Not enough permissions",
    description: (detail) => detail,
    hint: "Ask a workspace admin to perform this action.",
  },
  USER_ALREADY_EXISTS: {
    title: "Email already registered",
    hint: "Try logging in instead, or use a different email address.",
    action: { label: "Go to login", href: routes.login },
  },
  SIGNUP_CLOSED: {
    title: "Sign-up is closed",
    description: () => "This install joins people by invite. Ask an admin to invite you.",
  },
  INVALID_IDENTITY: {
    title: "That name can't be used",
    description: (detail) => detail,
    hint: "Names can't contain links. Slugs use lowercase letters, digits and hyphens.",
  },
  INVITE_LIMIT_EXCEEDED: {
    title: "Daily invite limit reached",
    description: (detail) => detail,
    hint: "Pending and revoked invites count toward the limit. It resets at midnight UTC.",
  },
  INVALID_TOKEN: {
    title: "Session expired",
    description: () => "Your session is no longer valid. Please log in again.",
    action: { label: "Log in", href: routes.login },
  },
  EMAIL_NOT_VERIFIED: {
    title: "Email not verified",
    description: () =>
      "Verify your email address before signing in. Check your inbox for the verification link.",
    hint: "Didn't get it? Request a new link from the login screen.",
  },
  INVALID_API_KEY: {
    title: "Invalid API key",
    hint: "Check that the key is active and was copied correctly.",
  },
  CHANGE_ANSWERED: {
    title: "Already answered",
    description: () => "Someone answered this change since the page loaded. Refresh to see how.",
  },
  CHANGE_ANSWER_FORBIDDEN: {
    title: "Only its person can answer this",
    description: () => "A connection's changes are approved or declined by the person it acts for.",
  },
  CONNECTION_NOT_FOUND: {
    title: "That connection is gone",
    description: (detail) =>
      detail.includes("raise_level")
        ? "It was revoked since it asked, so its level can't be raised. Approve without raising it."
        : "It may have been revoked. Refresh to see the connections there are now.",
  },
  WEBHOOK_NOT_FOUND: {
    title: "The webhook was removed",
    description: () => "Another admin removed it since the page loaded. Add it again to send alerts outside the console.",
  },
  INVALID_WEBHOOK_URL: {
    title: "qbrix can't send to that address",
    description: (detail) => detail,
  },
  INVALID_KEY_LABEL: {
    title: "An app and an environment are 1 to 40 characters",
  },
  KEY_NOT_FOUND: {
    title: "That key is gone",
    description: () => "Another admin may have revoked it. The list shows the keys there are now.",
  },
  GITHUB_ALREADY_CONNECTED: {
    title: "GitHub is already connected",
    description: () => "Another admin connected it since the page loaded. The page shows the connection now.",
  },
  GITHUB_NOT_CONNECTED: {
    title: "GitHub isn't connected",
    description: () => "Another admin disconnected it since the page loaded.",
  },
  GITHUB_UNAVAILABLE: {
    title: "GitHub didn't answer",
    description: () => "Nothing changed. Try again in a minute.",
  },
  OWN_MEMBERSHIP_UNCHANGEABLE: {
    title: "You can't change your own role or status",
    hint: "Another admin can change it for you.",
  },
  RESET_LINK_UNAVAILABLE: {
    title: "This install sends email",
    description: () => "People reset their own password from the sign-in page.",
  },
  MEMBER_DEACTIVATED: {
    title: "This person is deactivated",
    description: () => "Reactivate them first, then make a reset link.",
  },
  LAST_ADMIN: {
    title: "You're the workspace's only admin",
    description: () =>
      "Make someone else an admin first, then delete your account.",
  },
  INCORRECT_PASSWORD: {
    title: "That password isn't right",
    description: () => "Nothing changed. Check it and try again.",
  },
  ALREADY_MEMBER: {
    title: "Already a member",
    description: () => "That email already belongs to someone in this workspace.",
  },
  INVITE_PENDING: {
    title: "An invite is already waiting",
    description: () => "Resend it from its row in Members, or revoke it first.",
  },
  SEAT_LIMIT_REACHED: {
    title: "No seats left",
    description: () => "Everyone in the workspace, deactivated people included, and every waiting invite takes a seat. Revoke an invite to free one.",
  },
  EMAIL_CHANGE_UNAVAILABLE: {
    title: "Your email can't be changed yet",
    description: () =>
      "Changing it will ask for your password and check the new address. Until then, an admin can invite your new address.",
  },
};
