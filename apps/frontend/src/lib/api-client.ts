import { useAuthStore } from '../stores/auth-store';
import {
  extractHotelCodeFromPathname,
  getHotelSessionToken,
  clearHotelSession,
} from './hotel-session';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export class ApiError extends Error {
  statusCode: number;
  data?: any;

  constructor(message: string, statusCode: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.data = data;
  }
}

export class ConflictError extends ApiError {
  constructor(message: string, data?: any) {
    super(message, 409, data);
    this.name = 'ConflictError';
  }
}

interface FetchOptions extends RequestInit {
  hotelId?: string;
  token?: string;
}

export async function apiClient<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
  const { hotelId: explicitHotelId, token: explicitToken, headers, ...rest } = options;

  const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '';
  const hotelRouteCode = extractHotelCodeFromPathname(currentPathname);
  const isHotelRoute = Boolean(hotelRouteCode);

  let storedToken: string | null = null;
  let storedHotelIdentifier: string | null = null;

  if (typeof window !== 'undefined') {
    if (isHotelRoute && hotelRouteCode) {
      // Strict per-tab isolation: NEVER inherit localStorage.auth_token from Central HQ!
      storedToken = getHotelSessionToken(hotelRouteCode);
      storedHotelIdentifier = hotelRouteCode;
    } else {
      // Central HQ routes: use ONLY HQ token, NEVER read pms_active_hotel_code or auto-inject X-Hotel-ID
      const authState = useAuthStore.getState();
      storedToken = authState?.token || localStorage.getItem('auth_token');
      storedHotelIdentifier = null;
    }
  }

  const effectiveHotelId = explicitHotelId || storedHotelIdentifier || null;
  const effectiveToken = explicitToken || storedToken;

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  if (effectiveHotelId) {
    reqHeaders['X-Hotel-ID'] = effectiveHotelId;
  }

  if (effectiveToken) {
    reqHeaders['Authorization'] = `Bearer ${effectiveToken}`;
  }

  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  try {
    const res = await fetch(url, {
      ...rest,
      headers: reqHeaders,
    });

    if (!res.ok) {
      const errorBody = await res.json().catch(() => ({}));
      const message = errorBody.message || `Error en la solicitud HTTP (${res.status})`;

      if (res.status === 409) {
        throw new ConflictError(message, errorBody);
      }

      if (res.status === 401 && typeof window !== 'undefined') {
        if (isHotelRoute && hotelRouteCode) {
          clearHotelSession(hotelRouteCode);
        } else {
          useAuthStore.getState().logout();
        }
      }

      throw new ApiError(message, res.status, errorBody);
    }

    const json = await res.json();
    return json.data !== undefined ? json.data : json;
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err.message || 'Error de conexión con el servidor PMS', 500);
  }
}

apiClient.get = <T>(endpoint: string, options?: FetchOptions) =>
  apiClient<T>(endpoint, { ...options, method: 'GET' });

apiClient.post = <T>(endpoint: string, body?: any, options?: FetchOptions) =>
  apiClient<T>(endpoint, {
    ...options,
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
  });

apiClient.put = <T>(endpoint: string, body?: any, options?: FetchOptions) =>
  apiClient<T>(endpoint, {
    ...options,
    method: 'PUT',
    body: body ? JSON.stringify(body) : undefined,
  });

apiClient.patch = <T>(endpoint: string, body?: any, options?: FetchOptions) =>
  apiClient<T>(endpoint, {
    ...options,
    method: 'PATCH',
    body: body ? JSON.stringify(body) : undefined,
  });

apiClient.delete = <T>(endpoint: string, options?: FetchOptions) =>
  apiClient<T>(endpoint, { ...options, method: 'DELETE' });

// ----------------------------------------------------------------------------
// Shared DTO Interfaces (100% synchronized with NestJS backend)
// ----------------------------------------------------------------------------

export interface HotelDto {
  id: string;
  code: string;
  name: string;
  city: string;
  address?: string;
  ruc?: string;
  currency: 'PEN' | 'USD';
}

export interface RoomTypeDto {
  id: string;
  name: string;
  code: string;
  base_price: number;
  capacity: number;
  description?: string;
}

export interface RoomDto {
  id: string;
  room_number: string;
  floor: number;
  status: 'CLEAN' | 'DIRTY' | 'INSPECTED' | 'MAINTENANCE';
  is_occupied: boolean;
  room_type_id: string;
  room_type: RoomTypeDto;
}

export interface GuestDto {
  id: string;
  document_type: 'DNI' | 'RUC' | 'PASSPORT' | 'CE';
  document_number: string;
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  is_foreign: boolean;
  igv_exemption_status: boolean;
}

export interface FolioChargeDto {
  id: string;
  category: 'ROOM' | 'MINIBAR' | 'RESTAURANT' | 'LAUNDRY' | 'SPA' | 'OTHER';
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  igv_amount: number;
  is_exempt: boolean;
  created_at: string;
}

export interface FolioDto {
  id: string;
  status: 'OPEN' | 'CLOSED';
  balance: number;
  total_charges: number;
  total_payments: number;
  charges: FolioChargeDto[];
}

export interface ReservationDto {
  id: string;
  code: string;
  guest_id: string;
  check_in_date: string;
  check_out_date: string;
  status: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED';
  adult_count: number;
  child_count: number;
  total_amount: number;
  currency: 'PEN' | 'USD';
  igv_amount: number;
  is_igv_exempt: boolean;
  guest: GuestDto;
  folios: FolioDto[];
  reservation_rooms: {
    id: string;
    room_id?: string;
    room?: RoomDto;
    room_type: RoomTypeDto;
  }[];
}

export interface FinancialKpisDto {
  totalRooms: number;
  occupiedRooms: number;
  availableRooms: number;
  occupancyRate: number;
  adr: number;
  revpar: number;
  totalRevenue: number;
  totalInvoiced: number;
  currency: string;
}

export interface SunatDocumentDto {
  id: string;
  fullNumber: string;
  serie: string;
  correlativo: number;
  tipoComprobante: 'FACTURA_01' | 'BOLETA_03';
  cliente: string;
  clienteDoc: string;
  fechaEmision: string;
  total: number;
  moneda: string;
  cdrStatus: 'ACCEPTED' | 'REJECTED' | 'PENDING';
  cdrNotes?: string;
  xmlHash?: string;
  pdfUrl?: string;
}

export interface CashRegisterSessionDto {
  id: string;
  cashRegister: string;
  cashRegisterCode: string;
  operatorName: string;
  openedAt: string;
  openingAmount: number;
  totalCashCollected: number;
  currentBalance: number;
  status: 'OPEN' | 'CLOSED';
}
