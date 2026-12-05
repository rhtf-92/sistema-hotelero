'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Badge } from '../../../../components/ui/badge';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { apiClient } from '../../../../lib/api-client';
import { Receipt, Search, FileText, ArrowRight, RefreshCw, Loader2 } from 'lucide-react';

interface FolioSummary {
  id: string;
  code: string;
  guestName: string;
  docNumber: string;
  roomNumber: string;
  status: 'OPEN' | 'CLOSED' | string;
  totalCharges: number;
  totalPaid: number;
  balance: number;
  openDate: string;
}

function formatGuestName(guest: any, fallback = 'Huésped'): string {
  if (!guest) return fallback;
  const company = String(guest.company_name || guest.companyName || '').trim();
  const docType = String(guest.document_type || guest.documentType || '').toUpperCase();
  if (docType === 'RUC' && company) {
    return company;
  }
  const first = String(guest.first_name || guest.firstName || '').trim();
  const last = String(guest.last_name || guest.lastName || '').trim();
  if (!last || last === '-' || last.toLowerCase() === first.toLowerCase()) {
    return first || fallback;
  }
  return `${first} ${last}`.trim() || fallback;
}

export default function BillingPage() {
  const { currentTenant, activeHotel } = useTenantStore();
  const { basePath } = useActiveSession();
  const [searchTerm, setSearchTerm] = useState('');
  const [folios, setFolios] = useState<FolioSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchFolios = useCallback(async () => {
    setLoading(true);
    try {
      const bookings = await apiClient.get<any[]>('/bookings');
      if (Array.isArray(bookings)) {
        const extracted: FolioSummary[] = [];
        for (const b of bookings) {
          const guestName = formatGuestName(b.guest, b.guestName || 'Huésped');
          const docNumber = b.guest?.document_number
            ? `${b.guest.document_type || 'DOC'} ${b.guest.document_number}`
            : '—';
          const roomNumber =
            b.reservation_rooms?.[0]?.room?.room_number || b.room?.room_number || '—';
          const folioList = Array.isArray(b.folios) ? b.folios : [];
          for (const f of folioList) {
            extracted.push({
              id: f.id,
              code: b.code || b.id,
              guestName,
              docNumber,
              roomNumber,
              status: f.status || 'OPEN',
              totalCharges: Number(f.total_charges ?? 0),
              totalPaid: Number(f.total_payments ?? 0),
              balance: Number(f.balance ?? 0),
              openDate: f.created_at ? String(f.created_at).slice(0, 10) : String(b.check_in_date || '').slice(0, 10),
            });
          }
        }
        setFolios(extracted);
      } else {
        setFolios([]);
      }
    } catch {
      setFolios([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFolios();
  }, [fetchFolios]);

  const filteredFolios = folios.filter(
    (f) =>
      f.guestName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.roomNumber.includes(searchTerm),
  );

  const hotelName = activeHotel?.name || currentTenant.name;
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Cuentas de Huéspedes & Folios
            </h1>
            <Badge variant="gold">Facturación PMS</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Gestión de consumos, cuentas corrientes y cargos de minibar para {hotelName}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchFolios()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
          <Link href={`${basePath}/sunat`}>
            <Button variant="outline" size="sm" className="h-9 text-xs flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-primary" /> Ir a Facturación SUNAT UBL 2.1
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando folios de la sede...</span>
          </CardContent>
        </Card>
      ) : folios.length === 0 ? (
        <Card className="border border-dashed border-border bg-card rounded-2xl">
          <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <Receipt className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-foreground">Sin folios ni consumos registrados</h2>
            <p className="text-xs text-muted-foreground">
              Los folios de cuenta corriente se generan automáticamente al registrar reservas en esta sede.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="border border-border bg-card shadow-sm">
          <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base sm:text-lg">Folios Activos del Hotel</CardTitle>
              <Badge variant="outline" className="text-xs">
                {filteredFolios.length} folios
              </Badge>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Buscar por folio, huésped o hab..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>
          </CardHeader>

          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-muted-foreground font-semibold">
                  <th className="p-4">N° Folio</th>
                  <th className="p-4">Huésped Titular</th>
                  <th className="p-4">Habitación</th>
                  <th className="p-4">Apertura</th>
                  <th className="p-4 text-right">Total Cargos</th>
                  <th className="p-4 text-right">Abonos</th>
                  <th className="p-4 text-right">Saldo</th>
                  <th className="p-4">Estado</th>
                  <th className="p-4 text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredFolios.map((f) => (
                  <tr key={f.id} className="hover:bg-muted/20 transition-colors">
                    <td className="p-4 font-mono font-bold text-foreground">
                      <span className="block text-primary">{f.id.slice(0, 12)}</span>
                      <span className="text-[10px] text-muted-foreground">{f.code}</span>
                    </td>
                    <td className="p-4">
                      <span className="font-semibold text-foreground block">{f.guestName}</span>
                      <span className="text-[11px] text-muted-foreground">{f.docNumber}</span>
                    </td>
                    <td className="p-4 font-semibold text-foreground">Hab. {f.roomNumber}</td>
                    <td className="p-4 text-muted-foreground font-mono text-xs">{f.openDate || '—'}</td>
                    <td className="p-4 text-right font-mono font-bold text-foreground">
                      {currency} {f.totalCharges.toFixed(2)}
                    </td>
                    <td className="p-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {currency} {f.totalPaid.toFixed(2)}
                    </td>
                    <td
                      className={`p-4 text-right font-mono font-bold ${
                        f.balance > 0.01 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {currency} {f.balance.toFixed(2)}
                    </td>
                    <td className="p-4">
                      <Badge variant={f.status === 'OPEN' ? 'warning' : 'outline'}>
                        {f.status === 'OPEN' ? 'Abierto' : 'Cerrado'}
                      </Badge>
                    </td>
                    <td className="p-4 text-right">
                      <Link href={`${basePath}/billing/${f.id}`}>
                        <Button variant="gold" size="sm" className="text-xs h-8">
                          Ver Cuenta <ArrowRight className="w-3.5 h-3.5 ml-1" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
