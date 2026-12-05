export interface IHotelCurrency {
  code: string;
  name: string;
  symbol: string;
  isDefault: boolean;
  exchangeRate: number;
  isActive: boolean;
  useOfficialRate?: boolean;
}

export interface ITenantContext {
  tenantId: string;
  hotelId: string;
  hotelCode: string;
  hotelName: string;
  databaseUrl: string;
  companyId?: string;
  companyName?: string;
  companyRuc?: string;
  hotelRuc?: string;
  address?: string;
  sunatSeries?: {
    factura: string;
    boleta: string;
  };
  currency?: string;
  defaultCurrency?: string;
  supportedCurrencies?: string[];
  currencies?: IHotelCurrency[];
  timezone?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  statusCode: number;
  message?: string;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    tenantId?: string;
    hotelId?: string;
    path?: string;
  };
  timestamp: string;
}

export type GlobalUserRole = 'SUPERADMIN' | 'SUPER_ADMIN' | 'GLOBAL_ADMIN' | 'ENTERPRISE_ADMIN';
export type CompanyUserRole = 'COMPANY_SUPERADMIN' | 'COMPANY_ADMIN';
export type TenantUserRole = 'GERENTE' | 'RECEPCIONISTA' | 'HOUSEKEEPING' | 'AUDITOR' | 'HOTEL_MANAGER' | 'GUEST';
export type UserRole = GlobalUserRole | CompanyUserRole | TenantUserRole | string;

export interface ICompanyHotelSummary {
  id: string;
  code: string;
  name: string;
  city: string;
}

export interface IUserPayload {
  userId: string;
  id?: string;
  email: string;
  role: UserRole;
  fullName?: string;
  isGlobal?: boolean;
  isCompanyAdmin?: boolean;
  tokenScope?: 'HQ' | 'HOTEL';
  isActive?: boolean;
  hotel_id?: string;
  hotelCode?: string;
  hotelName?: string;
  companyId?: string;
  companyName?: string;
  assignedHotelIds: string[];
  companyHotels?: ICompanyHotelSummary[];
  roleId?: string | null;
  roleName?: string | null;
  profileId?: string | null;
  profileName?: string | null;
  profileScope?: 'GLOBAL' | 'HOLDING' | 'HOTEL' | string | null;
  allowedModules?: string[];
  permissions?: string[];
  /** Legacy base role (GERENTE | RECEPCIONISTA | HOUSEKEEPING | AUDITOR) backing a dynamic/custom hotel role */
  baseRole?: string | null;
}
