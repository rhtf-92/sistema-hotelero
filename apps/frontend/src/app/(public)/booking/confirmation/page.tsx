'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Calendar,
  QrCode,
  ArrowRight,
  Printer,
} from 'lucide-react';
import { useBookingStore } from '../../../../stores/booking-store';
import { useTenantStore } from '../../../../stores/tenant-store';
import { Button } from '../../../../components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';

export default function ConfirmationPage() {
  const { currentTenant } = useTenantStore();
  const {
    confirmedBookingCode,
    checkInDate,
    checkOutDate,
    adults,
    children,
    selectedRoomTypeName,
    quote,
    guestData,
    isForeigner,
  } = useBookingStore();

  const bookingCode = confirmedBookingCode;
  const totalPaid = Number(quote?.totalAmount ?? 0);

  if (!bookingCode) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-14">
        <Card className="border-border/80 shadow-xl backdrop-blur-md">
          <CardHeader className="text-center space-y-2">
            <div className="inline-flex h-14 w-14 mx-auto items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
              <Calendar className="h-7 w-7" />
            </div>
            <CardTitle className="text-2xl font-extrabold text-foreground">
              No hay una reserva confirmada en esta sesión
            </CardTitle>
          </CardHeader>
          <CardContent className="text-center space-y-6">
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Para obtener un comprobante oficial, selecciona una habitación y completa tu reserva, o consulta el estado de una reserva existente con tu código.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/booking">
                <Button className="w-full sm:w-auto gap-2 bg-amber-600 hover:bg-amber-700 text-white font-bold">
                  Elegir Habitación
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/check-reservation">
                <Button variant="outline" className="w-full sm:w-auto gap-2 font-semibold">
                  Consultar Reserva
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const guestDisplayName = guestData.companyName
    ? guestData.companyName
    : [guestData.firstName, guestData.lastName].filter(Boolean).join(' ') || 'Huésped titular';

  return (
    <div className="max-w-3xl mx-auto px-4 py-12 space-y-8">
      {/* Success banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 ring-8 ring-emerald-500/5 animate-in zoom-in">
          <CheckCircle2 className="h-10 w-10" />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          ¡Reserva Confirmada con Éxito!
        </h1>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Su pago ha sido procesado y el bloqueo de habitación ha sido adjudicado de forma definitiva en el sistema hotelero.
        </p>
      </div>

      {/* Booking Voucher Card */}
      <Card className="border-border/80 shadow-2xl backdrop-blur-md overflow-hidden">
        {/* Voucher Header with Gold Accent */}
        <div className="bg-gradient-to-r from-amber-600 to-amber-700 p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs uppercase tracking-widest text-amber-200 font-bold block">
              Comprobante de Reserva Oficial
            </span>
            <span className="text-2xl font-black tracking-tight">{bookingCode}</span>
          </div>
          <Badge className="bg-white/20 text-white hover:bg-white/30 border-0 self-start sm:self-auto text-xs px-3 py-1">
            ESTADO: CONFIRMADA
          </Badge>
        </div>

        <CardContent className="p-6 space-y-6">
          {/* Hotel & Guest info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-border/60">
            <div className="space-y-1.5 text-xs">
              <span className="text-muted-foreground uppercase font-bold text-[10px] tracking-wider block">
                Sede Hotelera
              </span>
              <span className="text-sm font-bold text-foreground block">{currentTenant.name}</span>
              <span className="text-muted-foreground block">{currentTenant.address}</span>
              <span className="text-muted-foreground block">Moneda: {currentTenant.currency}</span>
            </div>

            <div className="space-y-1.5 text-xs">
              <span className="text-muted-foreground uppercase font-bold text-[10px] tracking-wider block">
                Huésped Principal
              </span>
              <span className="text-sm font-bold text-foreground block">
                {guestDisplayName}
              </span>
              <span className="text-muted-foreground block">
                Documento: {guestData.documentNumber ? `${guestData.documentType} ${guestData.documentNumber}` : 'No registrado'}
              </span>
              <span className="text-muted-foreground block">
                {isForeigner ? 'Régimen: Extranjero No Domiciliado (DL 919)' : 'Régimen: Residente Nacional (18% IGV)'}
              </span>
            </div>
          </div>

          {/* Stay Dates & Room */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-6 border-b border-border/60 text-xs">
            <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Check-in</span>
              <span className="text-sm font-bold text-foreground block mt-0.5">{checkInDate}</span>
              <span className="text-muted-foreground text-[10px]">A partir de las 14:00</span>
            </div>
            <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Check-out</span>
              <span className="text-sm font-bold text-foreground block mt-0.5">{checkOutDate}</span>
              <span className="text-muted-foreground text-[10px]">Hasta las 11:00</span>
            </div>
            <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Habitación</span>
              <span className="text-sm font-bold text-foreground block mt-0.5 truncate">
                {selectedRoomTypeName || 'Habitación reservada'}
              </span>
              <span className="text-muted-foreground text-[10px]">
                {adults} Adultos, {children} Niños
              </span>
            </div>
          </div>

          {/* QR Code & Total Paid */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 bg-white dark:bg-zinc-900 border border-border/80 rounded-xl flex items-center justify-center p-2 shadow-sm">
                <QrCode className="h-12 w-12 text-foreground" />
              </div>
              <div className="text-left text-xs space-y-0.5">
                <span className="font-bold text-foreground block">Código QR de Check-in Rápido</span>
                <span className="text-muted-foreground text-[11px] block">
                  Presente este código en recepción para su ingreso inmediato
                </span>
                <span className="text-[10px] text-emerald-500 font-semibold block">Folio pagado al 100%</span>
              </div>
            </div>

            <div className="text-right sm:text-right w-full sm:w-auto">
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Monto Pagado</span>
              <span className="text-2xl font-black text-amber-500 block">
                {currentTenant.currency} {totalPaid.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              variant="outline"
              onClick={() => window.print()}
              className="flex-1 gap-2"
            >
              <Printer className="h-4 w-4" />
              Imprimir Voucher
            </Button>
            <Link href={`/check-reservation?code=${bookingCode}`} className="flex-1">
              <Button className="w-full gap-2 bg-amber-600 hover:bg-amber-700 text-white">
                Ver en Mi Reserva
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
