import { apiClient } from './api-client';

// ----------------------------------------------------------------------------
// IAM Interfaces & Types
// ----------------------------------------------------------------------------

export interface IamSummaryDto {
  users: number;
  activeUsers: number;
  inactiveUsers: number;
  profiles: number;
  roles: number;
  permissions: number;
  auditLogsTotal: number;
  recentAuditLogs: AuditLogDto[];
}

export interface IamPermissionDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  module: string;
  action: string;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GroupedPermissionsDto {
  permissions: IamPermissionDto[];
  groupedByModule: Record<string, IamPermissionDto[]>;
  total: number;
}

export interface IamRoleDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  color: string;
  hierarchyLevel: number;
  isSystem: boolean;
  isActive: boolean;
  permissionIds: string[];
  permissions: { id: string; code: string; name: string; module: string; action: string }[];
  permissionsCount: number;
  usersCount: number;
  profilesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface IamProfileDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  scope: 'GLOBAL' | 'HOLDING' | 'HOTEL';
  sessionTimeoutMinutes: number;
  maxConcurrentSessions: number;
  requireMfa: boolean;
  allowedModules: string[];
  isSystem: boolean;
  isActive: boolean;
  roles: { id: string; code: string; name: string; color: string; hierarchyLevel: number }[];
  roleIds: string[];
  usersCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DirectPermissionDto {
  permissionId: string;
  code: string;
  name: string;
  module: string;
  effect: 'ALLOW' | 'DENY';
}

export interface IamUserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  department: string | null;
  documentType: string | null;
  documentNumber: string | null;
  avatarUrl: string | null;
  role: string;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  roleId: string | null;
  profileId: string | null;
  rbacRole: { id: string; code: string; name: string; color: string; hierarchyLevel: number; isSystem: boolean } | null;
  profile: { id: string; code: string; name: string; scope: string; isSystem: boolean } | null;
  directPermissions: DirectPermissionDto[];
  effectivePermissionsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface EffectivePermissionsBreakdown {
  effective: string[];
  fromRole: string[];
  fromProfile: string[];
  directAllow: string[];
  directDeny: string[];
  isSuperAdmin: boolean;
}

export interface IamUserDetailDto extends IamUserDto {
  effectivePermissions: EffectivePermissionsBreakdown;
}

export interface AuditLogDto {
  id: string;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  ipAddress: string | null;
  details: any;
  createdAt: string;
}

export interface PaginatedAuditDto {
  items: AuditLogDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ----------------------------------------------------------------------------
// Request Payloads
// ----------------------------------------------------------------------------

export interface CreateUserDto {
  email: string;
  password?: string;
  fullName: string;
  phone?: string;
  jobTitle?: string;
  department?: string;
  documentType?: string;
  documentNumber?: string;
  avatarUrl?: string;
  mfaEnabled?: boolean;
  isActive?: boolean;
  role?: string;
  roleId?: string;
  profileId?: string;
  directPermissions?: { permissionId: string; effect: 'ALLOW' | 'DENY' }[];
}

export type UpdateUserDto = Partial<Omit<CreateUserDto, 'password'>>;

export interface CreateRoleDto {
  code: string;
  name: string;
  description?: string;
  color?: string;
  hierarchyLevel?: number;
  isActive?: boolean;
  permissionIds?: string[];
}

export type UpdateRoleDto = Partial<CreateRoleDto>;

export interface CreateProfileDto {
  code: string;
  name: string;
  description?: string;
  scope?: 'GLOBAL' | 'HOLDING' | 'HOTEL';
  sessionTimeoutMinutes?: number;
  maxConcurrentSessions?: number;
  requireMfa?: boolean;
  allowedModules?: string[];
  isActive?: boolean;
  roleIds?: string[];
}

export type UpdateProfileDto = Partial<CreateProfileDto>;

export interface CreatePermissionDto {
  code: string;
  name: string;
  description?: string;
  module: string;
  action: string;
}

export type UpdatePermissionDto = Partial<CreatePermissionDto>;

// ----------------------------------------------------------------------------
// IAM API Client Functions
// ----------------------------------------------------------------------------

export const iamApi = {
  // Summary
  getSummary: () => apiClient.get<IamSummaryDto>('/iam/summary'),

  // Users
  getUsers: (params?: { search?: string; roleId?: string; profileId?: string; isActive?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.roleId) query.append('roleId', params.roleId);
    if (params?.profileId) query.append('profileId', params.profileId);
    if (params?.isActive !== undefined) query.append('isActive', String(params.isActive));
    const qs = query.toString();
    return apiClient.get<IamUserDto[]>(`/iam/users${qs ? `?${qs}` : ''}`);
  },
  getUserById: (id: string) => apiClient.get<IamUserDetailDto>(`/iam/users/${id}`),
  createUser: (data: CreateUserDto) => apiClient.post<IamUserDetailDto>('/iam/users', data),
  updateUser: (id: string, data: UpdateUserDto) => apiClient.patch<IamUserDetailDto>(`/iam/users/${id}`, data),
  updateUserStatus: (id: string, isActive: boolean) =>
    apiClient.patch<IamUserDetailDto>(`/iam/users/${id}/status`, { isActive }),
  updateUserPassword: (id: string, newPassword: string) =>
    apiClient.patch<{ id: string; email: string; updatedAt: string }>(`/iam/users/${id}/password`, { newPassword }),
  deleteUser: (id: string) => apiClient.delete<{ deleted: boolean; id: string }>(`/iam/users/${id}`),

  // Profiles
  getProfiles: () => apiClient.get<IamProfileDto[]>('/iam/profiles'),
  getProfileById: (id: string) =>
    apiClient.get<IamProfileDto & { users: { id: string; email: string; fullName: string; isActive: boolean }[] }>(
      `/iam/profiles/${id}`
    ),
  createProfile: (data: CreateProfileDto) => apiClient.post<IamProfileDto>('/iam/profiles', data),
  updateProfile: (id: string, data: UpdateProfileDto) => apiClient.patch<IamProfileDto>(`/iam/profiles/${id}`, data),
  deleteProfile: (id: string) => apiClient.delete<{ deleted: boolean; id: string }>(`/iam/profiles/${id}`),

  // Roles
  getRoles: () => apiClient.get<IamRoleDto[]>('/iam/roles'),
  getRoleById: (id: string) =>
    apiClient.get<IamRoleDto & { users: { id: string; email: string; fullName: string; isActive: boolean }[] }>(
      `/iam/roles/${id}`
    ),
  createRole: (data: CreateRoleDto) => apiClient.post<IamRoleDto>('/iam/roles', data),
  updateRole: (id: string, data: UpdateRoleDto) => apiClient.patch<IamRoleDto>(`/iam/roles/${id}`, data),
  deleteRole: (id: string) => apiClient.delete<{ deleted: boolean; id: string }>(`/iam/roles/${id}`),

  // Permissions
  getPermissions: () => apiClient.get<GroupedPermissionsDto>('/iam/permissions'),
  createPermission: (data: CreatePermissionDto) => apiClient.post<IamPermissionDto>('/iam/permissions', data),
  updatePermission: (id: string, data: UpdatePermissionDto) =>
    apiClient.patch<IamPermissionDto>(`/iam/permissions/${id}`, data),
  deletePermission: (id: string) => apiClient.delete<{ deleted: boolean; id: string }>(`/iam/permissions/${id}`),

  // Audit
  getAuditLogs: (params?: { limit?: number; page?: number; entity?: string; action?: string }) => {
    const query = new URLSearchParams();
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.page) query.append('page', String(params.page));
    if (params?.entity) query.append('entity', params.entity);
    if (params?.action) query.append('action', params.action);
    const qs = query.toString();
    return apiClient.get<PaginatedAuditDto>(`/iam/audit${qs ? `?${qs}` : ''}`);
  },
};
