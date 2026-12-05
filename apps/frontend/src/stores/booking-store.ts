import { create } from 'zustand';

export interface BookingGuestData {
  firstName: string;
  lastName: string;
  paternalLastName: string;
  maternalLastName: string;
  companyName: string;
  tradeName: string;
  address: string;
  email: string;
  phone: string;
  documentType: 'DNI' | 'PASSPORT' | 'CE' | 'RUC';
  documentNumber: string;
}

export interface QuoteBreakdown {
  subtotal: number;
  igvRate: number;
  igvAmount: number;
  totalAmount: number;
  isIgvExempt: boolean;
  currency: 'PEN' | 'USD';
  nightlyRates: { date: string; rate: number }[];
}

interface BookingState {
  hotelId: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  isForeigner: boolean;
  selectedRoomTypeId?: string;
  selectedRoomTypeName?: string;
  selectedRoomId?: string;
  quote?: QuoteBreakdown;
  lockToken?: string;
  lockExpiresAt?: number;
  guestData: BookingGuestData;
  confirmedBookingCode?: string;

  setHotelId: (id: string) => void;
  setDates: (checkIn: string, checkOut: string) => void;
  setGuests: (adults: number, children: number) => void;
  setIsForeigner: (isForeign: boolean) => void;
  selectRoom: (roomTypeId: string, roomTypeName: string, roomId?: string) => void;
  setQuote: (quote: QuoteBreakdown) => void;
  setLock: (token: string, expiresAt: number) => void;
  clearLock: () => void;
  setGuestData: (data: Partial<BookingGuestData>) => void;
  setConfirmedBookingCode: (code: string) => void;
  resetBooking: () => void;
}

const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
const threeDaysLater = new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0];

export const useBookingStore = create<BookingState>((set) => ({
  hotelId: '',
  checkInDate: tomorrow,
  checkOutDate: threeDaysLater,
  adults: 2,
  children: 0,
  isForeigner: false,
  guestData: {
    firstName: '',
    lastName: '',
    paternalLastName: '',
    maternalLastName: '',
    companyName: '',
    tradeName: '',
    address: '',
    email: '',
    phone: '',
    documentType: 'DNI',
    documentNumber: '',
  },

  setHotelId: (hotelId) => set({ hotelId }),
  setDates: (checkInDate, checkOutDate) => set({ checkInDate, checkOutDate }),
  setGuests: (adults, children) => set({ adults, children }),
  setIsForeigner: (isForeigner) => set({ isForeigner }),
  selectRoom: (selectedRoomTypeId, selectedRoomTypeName, selectedRoomId) =>
    set({ selectedRoomTypeId, selectedRoomTypeName, selectedRoomId }),
  setQuote: (quote) => set({ quote }),
  setLock: (lockToken, lockExpiresAt) => set({ lockToken, lockExpiresAt }),
  clearLock: () => set({ lockToken: undefined, lockExpiresAt: undefined }),
  setGuestData: (partial) =>
    set((state) => ({ guestData: { ...state.guestData, ...partial } })),
  setConfirmedBookingCode: (confirmedBookingCode) => set({ confirmedBookingCode }),
  resetBooking: () =>
    set({
      checkInDate: tomorrow,
      checkOutDate: threeDaysLater,
      adults: 2,
      children: 0,
      isForeigner: false,
      selectedRoomTypeId: undefined,
      selectedRoomTypeName: undefined,
      selectedRoomId: undefined,
      quote: undefined,
      lockToken: undefined,
      lockExpiresAt: undefined,
      confirmedBookingCode: undefined,
      guestData: {
        firstName: '',
        lastName: '',
        paternalLastName: '',
        maternalLastName: '',
        companyName: '',
        tradeName: '',
        address: '',
        email: '',
        phone: '',
        documentType: 'DNI',
        documentNumber: '',
      },
    }),
}));
