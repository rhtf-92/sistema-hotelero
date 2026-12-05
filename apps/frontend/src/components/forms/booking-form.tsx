'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { bookingFormSchema, BookingFormData } from '../../lib/validators';
import { useTenantStore } from '../../stores/tenant-store';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { ShieldAlert } from 'lucide-react';

export function BookingForm({
  hotelId,
  roomId,
  roomName,
  pricePerNight,
  currency = 'PEN',
  onSuccess,
}: {
  hotelId?: string;
  roomId: string;
  roomName: string;
  pricePerNight: number;
  currency?: string;
  onSuccess?: (booking: any) => void;
}) {
  const { activeHotelCode, activeHotel } = useTenantStore();
  const resolvedHotelId = hotelId || activeHotel?.code || activeHotelCode || '';
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BookingFormData>({
    resolver: zodResolver(bookingFormSchema),
    defaultValues: {
      hotelId: resolvedHotelId,
      roomId,
      documentType: 'DNI',
      isForeigner: false,
      checkInDate: new Date().toISOString().split('T')[0],
      checkOutDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    },
  });

  const onSubmit = async (data: BookingFormData) => {
    setSubmitting(true);
    setError(null);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const targetHotel = data.hotelId || resolvedHotelId;
      const res = await fetch(`${apiUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(targetHotel ? { 'X-Hotel-ID': targetHotel } : {}),
        },
        body: JSON.stringify({
          ...data,
          hotelId: targetHotel,
          totalNights: 1,
          totalAmount: pricePerNight,
        }),
      });

      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.message || 'Error al procesar la reserva');
      }

      const booking = await res.json();
      if (onSuccess) onSuccess(booking.data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="max-w-xl mx-auto">
      <CardHeader>
        <CardTitle>Completar Reserva: {roomName}</CardTitle>
        <p className="text-sm text-muted-foreground">
          Tarifa: {currency} {pricePerNight.toFixed(2)} por noche
        </p>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)}>
        <CardContent className="space-y-4">
          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-sm rounded-lg flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Check-in</label>
              <Input type="date" {...register('checkInDate')} />
              {errors.checkInDate && <p className="text-xs text-destructive mt-1">{errors.checkInDate.message}</p>}
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Check-out</label>
              <Input type="date" {...register('checkOutDate')} />
              {errors.checkOutDate && <p className="text-xs text-destructive mt-1">{errors.checkOutDate.message}</p>}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Nombre Completo del Huésped</label>
            <Input placeholder="Ej. Carlos Rodriguez Mendoza" {...register('guestName')} />
            {errors.guestName && <p className="text-xs text-destructive mt-1">{errors.guestName.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Tipo de Documento</label>
              <select
                {...register('documentType')}
                aria-label="Tipo de documento de identidad"
                className="w-full h-10 px-3 py-2 border border-input rounded-md text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="DNI">DNI (Perú)</option>
                <option value="RUC">RUC (Empresa)</option>
                <option value="PASSPORT">Pasaporte (Extranjero)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Número de Documento</label>
              <Input placeholder="Ej. 45678912" {...register('documentNumber')} />
              {errors.documentNumber && <p className="text-xs text-destructive mt-1">{errors.documentNumber.message}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="isForeigner"
              {...register('isForeigner')}
              className="w-4 h-4 rounded border-border accent-amber-500"
            />
            <label htmlFor="isForeigner" className="text-xs text-foreground">
              Huésped extranjero no domiciliado (Aplica exoneración 18% IGV según ley)
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Correo Electrónico</label>
              <Input type="email" placeholder="carlos@correo.pe" {...register('guestEmail')} />
              {errors.guestEmail && <p className="text-xs text-destructive mt-1">{errors.guestEmail.message}</p>}
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Teléfono / WhatsApp</label>
              <Input placeholder="+51 987 654 321" {...register('guestPhone')} />
              {errors.guestPhone && <p className="text-xs text-destructive mt-1">{errors.guestPhone.message}</p>}
            </div>
          </div>
        </CardContent>
        <CardFooter className="justify-end gap-3">
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Bloqueando Habitación...' : 'Confirmar y Proceder al Pago'}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
