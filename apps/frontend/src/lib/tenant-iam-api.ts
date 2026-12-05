import { apiClient } from './api-client';

export type PermissionEffect = 'ALLOW' | 'DENY';

export interface HotelPermissionDto {
  id: string;
  code: string;
  module: string;
  action: string;
  name: string;
  description?: string | null;
  isSystem?: boolean;
}

export interface GroupedHotelPermissionsDto {
  items: HotelPermissionDto[];
  byModule: Record<string, HotelPermissionDto[]>;
}

export interface HotelRoleDto {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  baseRole: 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR' | string;
  hierarchyLevel: number;
  color: string;
  isSystem: boolean;
  isActive: boolean;
  usersCount: number;
  permissionIds: string[];
  permissionCodes: string[];
  allowedModules: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface DirectPermissionOverrideDto {
  permissionId: string;
  permissionCode?: string;
  permissionName?: string;
  module?: string;
  effect: PermissionEffect;
}

export interface TenantUserIamDto {
  id: string;
  email: string;
  fullName: string;
  role: string;
  roleId?: string | null;
  roleCode?: string | null;
  roleName?: string | null;
  roleColor?: string | null;
  hierarchyLevel?: number;
  phone?: string | null;
  documentNumber?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  shiftSchedule?: string | null;
  isActive: boolean;
  lastLoginAt?: string | null;
  lastLoginIp?: string | null;
  effectivePermissions: string[];
  allowedModules: string[];
  directPermissions: DirectPermissionOverrideDto[];
  createdAt?: string;
}

export interface TenantUsersListResponse {
  items: TenantUserIamDto[];
  summary?: {
    total?: number;
    active?: number;
    inactive?: number;
  };
}

export interface TenantIamSummaryDto {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalRoles: number;
  activeRoles: number;
  totalPermissions: number;
  auditEventsCount: number;
  byRole?: Record<string, number>;
  byDepartment?: Record<string, number>;
}

export interface TenantAuditLogDto {
  id: string;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  userId?: string | null;
  ipAddress?: string | null;
  details?: any;
  createdAt: string;
}

export interface CreateTenantUserPayload {
  fullName: string;
  email: string;
  password: string;
  roleId?: string;
  role?: string;
  phone?: string;
  documentNumber?: string;
  jobTitle?: string;
  department?: string;
  shiftSchedule?: string;
  isActive?: boolean;
  directPermissions?: Array<{ permissionId: string; effect: PermissionEffect }>;
}

export interface UpdateTenantUserPayload {
  fullName?: string;
  email?: string;
  roleId?: string | null;
  role?: string;
  phone?: string | null;
  documentNumber?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  shiftSchedule?: string | null;
  isActive?: boolean;
  directPermissions?: Array<{ permissionId: string; effect: PermissionEffect }>;
}

export interface CreateHotelRolePayload {
  code: string;
  name: string;
  description?: string;
  baseRole?: 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR';
  hierarchyLevel?: number;
  color?: string;
  isActive?: boolean;
  permissionIds?: string[];
  permissionCodes?: string[];
}

export interface UpdateHotelRolePayload {
  name?: string;
  description?: string | null;
  baseRole?: 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR';
  hierarchyLevel?: number;
  color?: string;
  isActive?: boolean;
}

export const tenantIamApi = {
  getSummary: () => apiClient.get<TenantIamSummaryDto>('/tenant-users/summary'),

  getUsers: () => apiClient.get<TenantUsersListResponse>('/tenant-users'),

  createUser: (payload: CreateTenantUserPayload) =>
    apiClient.post<TenantUserIamDto>('/tenant-users', payload),

  updateUser: (id: string, payload: UpdateTenantUserPayload) =>
    apiClient.patch<TenantUserIamDto>(`/tenant-users/${id}`, payload),

  changePassword: (id: string, newPassword: string) =>
    apiClient.patch<{ updated: boolean }>(`/tenant-users/${id}/password`, { newPassword }),

  deleteUser: (id: string) => apiClient.delete<{ deleted: boolean }>(`/tenant-users/${id}`),

  getRoles: () => apiClient.get<HotelRoleDto[]>('/tenant-users/roles'),

  createRole: (payload: CreateHotelRolePayload) =>
    apiClient.post<HotelRoleDto>('/tenant-users/roles', payload),

  updateRole: (id: string, payload: UpdateHotelRolePayload) =>
    apiClient.patch<HotelRoleDto>(`/tenant-users/roles/${id}`, payload),

  updateRolePermissions: (id: string, permissionIds: string[]) =>
    apiClient.put<HotelRoleDto>(`/tenant-users/roles/${id}/permissions`, { permissionIds }),

  deleteRole: (id: string) => apiClient.delete<{ deleted: boolean }>(`/tenant-users/roles/${id}`),

  getPermissions: () => apiClient.get<GroupedHotelPermissionsDto>('/tenant-users/permissions'),

  getAudit: (params?: { limit?: number; action?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.action) qs.set('action', params.action);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return apiClient.get<{ items: TenantAuditLogDto[]; total: number }>(
      `/tenant-users/audit${query ? `?${query}` : ''}`,
    );
  },
};
