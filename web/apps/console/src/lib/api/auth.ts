import { clearTokens, storeTokens } from "../auth/tokens";
import { apiFetch, buildQueryString } from "./client";
import type {
  AuthConfig,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
  UpdateProfileRequest,
  ChangePasswordRequest,
  ChangePasswordResponse,
  DeleteAccountRequest,
  Workspace,
  UpdateWorkspaceRequest,
  UpdateUserStatusRequest,
  UserListResponse,
  Invite,
  InviteCreateRequest,
  InviteListResponse,
  InviteAcceptRequest,
  InviteValidationResponse,
  ResetLink,
} from "./types";

export function redirectToLogin(): void {
  if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
}

export const auth = {
  async config(): Promise<AuthConfig> {
    return apiFetch<AuthConfig>("/auth/config");
  },

  async login(data: LoginRequest): Promise<LoginResponse> {
    const res = await apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    });
    storeTokens(res.access_token, res.refresh_token);
    return res;
  },

  async register(data: RegisterRequest): Promise<User> {
    return apiFetch<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async logout(): Promise<void> {
    try {
      await apiFetch<void>("/auth/logout", { method: "POST" });
    } catch {
    } finally {
      clearTokens();
    }
  },

  async profile(): Promise<User> {
    return apiFetch<User>("/auth/profile");
  },

  async updateProfile(data: UpdateProfileRequest): Promise<User> {
    return apiFetch<User>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  async changePassword(data: ChangePasswordRequest): Promise<void> {
    const res = await apiFetch<ChangePasswordResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(data),
    });
    storeTokens(res.access_token, res.refresh_token);
  },

  async deleteAccount(data: DeleteAccountRequest): Promise<void> {
    return apiFetch<void>("/auth/account", {
      method: "DELETE",
      body: JSON.stringify(data),
    });
  },

  async getWorkspace(): Promise<Workspace> {
    return apiFetch<Workspace>("/auth/workspace");
  },

  async updateWorkspace(data: UpdateWorkspaceRequest): Promise<Workspace> {
    return apiFetch<Workspace>("/auth/workspace", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  async listMembers(params?: { limit?: number; offset?: number }): Promise<UserListResponse> {
    return apiFetch<UserListResponse>(`/auth/workspace/members${buildQueryString(params ?? {})}`);
  },

  async updateUserRole(userId: string, role: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>(`/auth/users/${userId}/role`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    });
  },

  async updateUserStatus(userId: string, data: UpdateUserStatusRequest): Promise<User> {
    return apiFetch<User>(`/auth/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  async makeResetLink(userId: string): Promise<ResetLink> {
    return apiFetch<ResetLink>(`/auth/users/${userId}/reset-link`, {
      method: "POST",
    });
  },

  // invite methods

  async createInvite(data: InviteCreateRequest): Promise<Invite> {
    return apiFetch<Invite>("/auth/workspace/invites", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async listInvites(params?: {
    invite_status?: string;
    limit?: number;
    offset?: number;
  }): Promise<InviteListResponse> {
    return apiFetch<InviteListResponse>(
      `/auth/workspace/invites${buildQueryString(params ?? {})}`
    );
  },

  async resendInvite(id: string): Promise<Invite> {
    return apiFetch<Invite>(`/auth/workspace/invites/${id}/resend`, {
      method: "POST",
    });
  },

  async revokeInvite(id: string): Promise<void> {
    return apiFetch<void>(`/auth/workspace/invites/${id}`, {
      method: "DELETE",
    });
  },

  async validateInvite(token: string): Promise<InviteValidationResponse> {
    return apiFetch<InviteValidationResponse>(`/auth/invites/${token}`);
  },

  async acceptInvite(token: string, data: InviteAcceptRequest): Promise<User> {
    return apiFetch<User>(`/auth/invites/${token}/accept`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    });
  },

  async verifyEmail(token: string, password: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
  },

  async resendVerification(email: string, redirect?: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>("/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email, redirect }),
    });
  },
};
