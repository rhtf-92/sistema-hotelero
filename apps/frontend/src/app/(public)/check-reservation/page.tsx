'use client';

import React, { useState, useEffect } from 'react';
import { PublicHeader } from '../../../components/layouts/public-header';
import { PublicFooter } from '../../../components/layouts/public-footer';
import { Card, CardHeader, CardTitle, CardContent } from '../../../components/ui/card';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Badge } from '../../../components/ui/badge';
import { apiClient } from '../../../lib/api-client';
import { ReceiptText, CheckCircle2, Search, AlertCircle, Loader2, Building2 } from 'lucide-react';

interface PublicHotelOption {
  id: string;
  code: string;
  name: string;
  city: string;
  currency?: string;
}

export default function CheckReservationPage() {
  const [hotels, setHotels] = useState<PublicHotelOption[]>([]);
  const [selectedHotelCode, setSelectedHotelCode] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [foundBooking, setFoundBooking] = useState<any | null>(null);

  useEffect(() => {
    apiClient
      .get<PublicHotelOption[]>('/hotels/directory')
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setHotels(list);
          setSelectedHotelCode(list[0].code);
        }
      })
      .catch(() => setHotels([]));
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;
    if (!selectedHotelCode) {
      setError('Seleccione una sede hotelera para consultar su reserva.');
      return;
    }

    setLoading(true);
    setError(null);
    setFoundBooking(null);
    try {
      const data = await apiClient.get<any>(`/bookings/lookup/${encodeURIComponent(cleanCode)}`, {
        hotelId: selectedHotelCode,
      });
      if (!data) {
        setError('No se encontró ninguna reserva con ese código en la sede seleccionada.');
      } else {
        setFoundBooking(data);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          'No se encontró la reserva solicitada. Verifica el código y la sede seleccionada.',
      );
    } finally {
      setLoading(false);
    }
  };

  const selectedHotel = hotels.find((h) => h.code === selectedHotelCode);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground transition-colors duration-200">
      <PublicHeader />

      <main className="max-w-3xl mx-auto px-4 py-12 flex-1 w-full space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">
            Autogestión de Reservas y Comprobantes
          </h1>
          <p className="text-muted-foreground text-sm">
            Consulte el estado de su reserva, folio y comprobantes electrónicos en tiempo real.
          </p>
        </div>

        <Card className="border-border bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Search className="w-4 h-4 text-amber-500" />
              <span>Buscar Mi Reserva</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSearch} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">
                    Sede Hotelera
                  </label>
                  <select
                    value={selectedHotelCode}
                    onChange={(e) => setSelectedHotelCode(e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold focus:outline-none"
                  >
                    {hotels.length === 0 ? (
                      <option value="">Sin sedes disponibles</option>
                    ) : (
                      hotels.map((h) => (
                        <option key={h.id} value={h.code}>
                          {h.name} ({h.code}) · {h.city}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-7">
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">
                    Código de Reserva
                  </label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Ej. RES-2026-0042"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="flex-1 h-10 font-mono uppercase text-xs"
                    />
                    <Button
                      type="submit"
                      disabled={loading || !code.trim() || !selectedHotelCode}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-10 px-4 gap-1.5"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                      <span>Buscar</span>
                    </Button>
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </form>
          </CardContent>
        </Card>

        {foundBooking && (
          <Card className="border-border bg-card shadow-md overflow-hidden">
            <CardHeader className="bg-muted/30 border-b border-border flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-500" />
                  <span>{selectedHotel?.name || selectedHotelCode}</span>
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                  Reserva {foundBooking.code || code.toUpperCase()}
                </p>
              </div>
              <Badge variant="success" className="text-xs gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {foundBooking.status || 'CONFIRMED'}
              </Badge>
            </CardHeader>

            <CardContent className="p-6 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm pb-5 border-b border-border">
                <div>
                  <span className="text-xs text-muted-foreground block">Titular</span>
                  <strong className="text-foreground">
                    {foundBooking.guest
                      ? `${foundBooking.guest.first_name || ''} ${foundBooking.guest.last_name || ''}`.trim()
                      : foundBooking.guestName || 'Huésped'}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Check-in</span>
                  <strong className="text-foreground font-mono text-xs">
                    {foundBooking.check_in_date
                      ? String(foundBooking.check_in_date).slice(0, 10)
                      : '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Check-out</span>
                  <strong className="text-foreground font-mono text-xs">
                    {foundBooking.check_out_date
                      ? String(foundBooking.check_out_date).slice(0, 10)
                      : '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Monto Total</span>
                  <strong className="text-amber-600 dark:text-amber-400 font-mono">
                    {foundBooking.currency || selectedHotel?.currency || 'PEN'}{' '}
                    {Number(foundBooking.total_amount ?? foundBooking.total ?? 0).toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-muted/30 border border-border flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ReceiptText className="w-5 h-5" />
                </div>
                <div className="text-xs">
                  <strong className="text-foreground block">Comprobante Electrónico SUNAT</strong>
                  <span className="text-muted-foreground">
                    Disponible en recepción al concluir el check-in / check-out de su estadía.
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
