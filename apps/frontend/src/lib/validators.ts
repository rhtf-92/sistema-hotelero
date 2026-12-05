import { z } from 'zod';

export const bookingFormSchema = z.object({
  hotelId: z.string().min(1, 'Debe seleccionar un hotel'),
  roomId: z.string().min(1, 'Debe seleccionar una habitación'),
  guestName: z.string().min(3, 'El nombre debe tener al menos 3 caracteres'),
  guestEmail: z.string().email('Correo electrónico inválido'),
  guestPhone: z.string().min(6, 'Teléfono de contacto requerido'),
  documentType: z.enum(['DNI', 'RUC', 'PASSPORT']),
  documentNumber: z.string().min(8, 'Número de documento inválido'),
  isForeigner: z.boolean(),
  checkInDate: z.string().min(10, 'Fecha de check-in requerida'),
  checkOutDate: z.string().min(10, 'Fecha de check-out requerida'),
});

export type BookingFormData = z.infer<typeof bookingFormSchema>;

export const invoiceEmissionSchema = z.object({
  bookingId: z.string(),
  documentType: z.enum(['01', '03']), // 01=Factura, 03=Boleta
  serie: z.string().regex(/^[FB][0-9]{3}$/, 'Serie inválida (ej. F001 o B001)'),
  customerRucOrDni: z.string().min(8).max(11),
  customerName: z.string().min(3),
  customerAddress: z.string().optional(),
  currency: z.enum(['PEN', 'USD']),
});
