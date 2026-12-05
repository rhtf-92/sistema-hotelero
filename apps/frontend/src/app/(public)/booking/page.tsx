'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublicHeader } from '../../../components/layouts/public-header';
import { BookingForm } from '../../../components/forms/booking-form';
import { Card, CardHeader, CardTitle, CardContent } from '../../../components/ui/card';
import { useTenantStore } from '../../../stores/tenant-store';
import { useBookingStore } from '../../../stores/booking-store';
import { CheckCircle2, ArrowRight, ShieldCheck, Percent, MapPin } from 'lucide-react';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';

export default function BookingPage() {
  const router = useRouter();
  const { currentTenant } = useTenantStore();
  const { selectRoom } = useBookingStore();
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<any | null>(null);

  const roomsList = currentTenant.roomTypes.map((rt, idx) => ({
    id: `rm-${currentTenant.code.toLowerCase()}-${101 + idx}`,
    number: String(101 + idx),
    floor: Math.floor(idx / 2) + 1,
    type: rt.name,
    pricePerNight: rt.basePrice,
    capacity: rt.capacity,
    bedType: rt.bedType,
    amenities: rt.amenities,
    imageUrl: rt.imageUrl,
    description: rt.description,
    status: 'AVAILABLE',
    cleaningStatus: 'CLEAN',
  }));

  const handleSelectRoomAndCheckout = (room: any) => {
    selectRoom(room.id, room.type, room.id);
    setSelectedRoom(room);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full space-y-8">
        {/* Hotel Identity Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl bg-card border border-border/80 shadow-md">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30 text-xs">
                MOTOR DE RESERVAS DIRECTO · {currentTenant.code}
              </Badge>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 text-amber-500" />
                <span>{currentTenant.city}, Perú</span>
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              {currentTenant.name}
            </h1>
            <p className="text-xs text-muted-foreground max-w-xl">
              {currentTenant.tagline}. Mejor tarifa directa garantizada sin comisiones de intermediarios.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-semibold">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Percent className="h-4 w-4" />
              <span>D.L. 919: 0% IGV Extranjeros</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <ShieldCheck className="h-4 w-4" />
              <span>Bloqueo Redis 15 min</span>
            </div>
          </div>
        </div>

        {confirmedBooking ? (
          <Card className="max-w-xl mx-auto border-emerald-500/30 bg-emerald-500/5">
            <CardHeader className="text-center">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-2" />
              <CardTitle className="text-emerald-700 dark:text-emerald-400">¡Reserva Registrada Exitosamente!</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-foreground">
              <p>
                <strong>Código de Reserva:</strong> {confirmedBooking.code}
              </p>
              <p>
                <strong>Huésped:</strong> {confirmedBooking.guestName}
              </p>
              <p>
                <strong>Monto Total:</strong> {currentTenant.currency} {confirmedBooking.totalAmount?.toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground pt-2 border-t border-border/60">
                La habitación ha sido bloqueada temporalmente en Redis durante 15 minutos mientras se realiza el pago.
              </p>
              <Button
                onClick={() => router.push('/booking/checkout')}
                className="w-full mt-4 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold"
              >
                Proceder al Pago
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </CardContent>
          </Card>
        ) : selectedRoom ? (
          <div>
            <button
              onClick={() => setSelectedRoom(null)}
              className="text-xs text-amber-500 font-semibold mb-4 hover:underline"
            >
              &larr; Volver al listado de habitaciones
            </button>
            <BookingForm
              roomId={selectedRoom.id}
              roomName={`Hab. ${selectedRoom.number} (${selectedRoom.type})`}
              pricePerNight={selectedRoom.pricePerNight}
              currency={currentTenant.currency}
              onSuccess={(bkg) => setConfirmedBooking(bkg)}
            />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-foreground">Habitaciones Disponibles para Reserva Inmediata</h2>
                <p className="text-xs text-muted-foreground">Inventario en tiempo real en la sede de {currentTenant.city}</p>
              </div>
            </div>

            {/* Room Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {roomsList.map((room) => (
                <div
                  key={room.id}
                  className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-md hover:border-amber-500/40 transition-all flex flex-col justify-between"
                >
                  <div className="relative h-44 w-full bg-zinc-800 overflow-hidden">
                    <img
                      src={room.imageUrl}
                      alt={room.type}
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 right-3 bg-zinc-950/80 backdrop-blur-md px-2.5 py-1 rounded-lg text-xs font-bold text-amber-400">
                      {currentTenant.currency} {room.pricePerNight.toFixed(2)} / noche
                    </div>
                  </div>

                  <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>Hab. {room.number} · Piso {room.floor}</span>
                        <span>{room.bedType}</span>
                      </div>
                      <h3 className="font-bold text-base text-foreground leading-snug">{room.type}</h3>
                      <p className="text-xs text-muted-foreground line-clamp-2">{room.description}</p>
                      
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(room.amenities || []).slice(0, 3).map((a, i) => (
                          <span key={i} className="text-[10px] bg-muted/60 text-muted-foreground px-2 py-0.5 rounded-md">
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border/60">
                      <Button
                        onClick={() => handleSelectRoomAndCheckout(room)}
                        className="w-full text-xs font-bold bg-amber-500 hover:bg-amber-600 text-zinc-950 gap-1.5"
                      >
                        Reservar Hab. {room.number}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
