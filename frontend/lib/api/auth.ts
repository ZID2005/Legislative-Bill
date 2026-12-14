/**
 * lib/api/auth.ts
 * ===============
 * Authentication & Tenant Management API module.
 * Task 1.20B-D2: Persists backend-issued Bearer JWTs via sessionStorage/memory
 * and ensures server-side token revocation occurs before local session clearing.
 */

import apiClient from "@/lib/api/client";
import {
  clearSession,
  getAccessToken,
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
  setSessionToken,
} from "@/lib/auth/session";

export {
  clearSession,
  getAccessToken,
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
  setSessionToken,
};

export interface UserSession {
  user_id?: string;
  id?: string;
  email?: string;
  name?: string;
  display_name?: string;
  role?: string;
  roles?: string[];
  is_owner?: boolean;
  is_admin?: boolean;
  is_member?: boolean;
  is_viewer?: boolean;
  is_authenticated?: boolean;
  auth_mode?: string;
  token_issuer?: string | null;
  tenant_id?: string;
  plan_tier?: string;
  billing_status?: string;
  [key: string]: any;
}

export interface LoginResponse {
  token?: string;
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  user_id?: string;
  tenant_id?: string;
  role?: string;
  display_name?: string;
  auth_status?: string;
  [key: string]: any;
}

export interface OrganizationDetails {
  tenant_id?: string;
  name?: string;
  tier?: string;
  created_at?: string;
  [key: string]: any;
}

export interface MemberItem {
  user_id: string;
  email: string;
  name?: string;
  role: "ADMIN" | "MEMBER" | "VIEWER" | string;
  created_at?: string;
  [key: string]: any;
}

export interface AuthStatus {
  status?: string;
  mode?: string;
  auth_mode?: string;
  sso_status?: string;
  external_idp?: boolean;
  AUTH_IMPLEMENTED?: string;
  AUTH_PROVIDER_REQUIRED?: string;
  AUTH_PROVIDER_CONFIGURED?: string;
  AUTH_PROVIDER_NOT_CONFIGURED?: string;
  ENVIRONMENT?: string;
  ACTIVE_PROVIDER?: string;
  [key: string]: any;
}

export const authApi = {
  async login(data: FormData | Record<string, any>): Promise<LoginResponse> {
    let payload: Record<string, any>;
    if (data instanceof FormData) {
      const email = data.get("username") || data.get("email");
      const password = data.get("password");
      const tenant_id = data.get("tenant_id");
      payload = {
        email: email ? String(email) : "",
        password: password ? String(password) : undefined,
        tenant_id: tenant_id ? String(tenant_id) : undefined,
      };
    } else {
      payload = data;
    }

    const resp = await apiClient.post<LoginResponse>("/api/v1/auth/login", payload);
    const issuedToken = resp?.access_token || resp?.token;
    if (issuedToken) {
      setSessionToken(issuedToken);
    } else {
      clearSession();
    }
    return resp;
  },

  registerTenant(data: any): Promise<any> {
    return apiClient.post<any>("/api/v1/account/register", data);
  },

  async logout(): Promise<any> {
    try {
      // Send logout BEFORE clearing token so the backend revokes the active JWT
      return await apiClient.post<any>("/api/v1/auth/logout").catch(() => undefined);
    } finally {
      clearSession();
    }
  },

  getMe(): Promise<UserSession> {
    return apiClient.get<UserSession>("/api/v1/auth/me");
  },

  getStatus(): Promise<AuthStatus> {
    return apiClient.get<AuthStatus>("/api/v1/auth/status");
  },

  getOrganization(): Promise<OrganizationDetails> {
    return apiClient.get<OrganizationDetails>("/api/v1/account/organization");
  },

  updateOrganization(data: { name?: string; metadata?: Record<string, any> }): Promise<OrganizationDetails> {
    return apiClient.patch<OrganizationDetails>("/api/v1/account/organization", data);
  },

  listMembers(): Promise<{ items: MemberItem[]; total_members?: number }> {
    return apiClient.get<{ items: MemberItem[]; total_members?: number }>("/api/v1/account/members");
  },

  inviteMember(data: any): Promise<any> {
    return apiClient.post<any>("/api/v1/account/invite", data);
  },

  changeMemberRole(userId: string, role: string): Promise<any> {
    return apiClient.patch<any>(`/api/v1/account/members/${userId}/role`, { role });
  },

  removeMember(userId: string): Promise<any> {
    return apiClient.delete<any>(`/api/v1/account/members/${userId}`);
  },

  exportTenantData(): Promise<any> {
    return apiClient.get<any>("/api/v1/account/export");
  },

  softDeleteTenant(): Promise<any> {
    return apiClient.delete<any>("/api/v1/account/tenant");
  },
};

export default authApi;
