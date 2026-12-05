'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { getHotelSessionToken } from '../../../../lib/hotel-session';
import { apiClient, FinancialKpisDto } from '../../../../lib/api-client';
import {
  BarChart3,
  RefreshCw,
  Loader2,
  FileSpreadsheet,
  BedDouble,
  TrendingUp,
  Download,
} from 'lucide-react';

const MONTHS = [
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
];

export default function ReportsPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const { hotelCode } = useActiveSession();

  const now = new Date();
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());

  const [kpis, setKpis] = useState<FinancialKpisDto | null>(null);
  const [trend, setTrend] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingSire, setDownloadingSire] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const [kpiRes, trendRes] = await Promise.all([
        apiClient.get<FinancialKpisDto>('/reports/kpis').catch(() => null),
        apiClient.get<any>('/reports/occupancy-trend').catch(() => []),
      ]);
      setKpis(kpiRes);
      const list = Array.isArray(trendRes?.trend)
        ? trendRes.trend
        : Array.isArray(trendRes?.months)
        ? trendRes.months
        : Array.isArray(trendRes)
        ? trendRes
        : [];
      setTrend(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const handleDownloadSire = async () => {
    setDownloadingSire(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const code = hotelCode || activeHotel?.code || currentTenant.code;
      const token = code ? getHotelSessionToken(code) : null;
      const res = await fetch(
        `${apiUrl}/reports/sire?year=${encodeURIComponent(String(year))}&month=${encodeURIComponent(String(month))}`,
        {
          method: 'GET',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(code ? { 'X-Hotel-ID': code } : {}),
          },
        },
      );
      if (!res.ok) throw new Error('No se pudo generar el archivo SIRE RVIE (.txt).');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ruc = activeHotel?.ruc || currentTenant.ruc || '00000000000';
      a.href = url;
      a.download = `LE${ruc}${year}${String(month).padStart(2, '0')}00140400021112.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(
        'SIRE RVIE Descargado',
        `Archivo del periodo ${year}-${String(month).padStart(2, '0')} generado correctamente.`,
      );
    } catch (err: any) {
      toast.error('Error al exportar SIRE', err?.message || 'No se pudo descargar el reporte SIRE.');
    } finally {
      setDownloadingSire(false);
    }
  };

  const hotelName = activeHotel?.name || currentTenant.name;
  const hotelRuc = activeHotel?.ruc || currentTenant.ruc || 'Sin RUC';
  const currency =
    kpis?.currency || activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Reportes Gerenciales & SIRE RVIE
            </h1>
            <Badge variant="gold">Analítica</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {hotelName} · RUC <span className="font-mono">{hotelRuc}</span> · Periodo{' '}
            <span className="font-mono">
              {year}-{String(month).padStart(2, '0')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="h-9 rounded-lg border border-input bg-background text-foreground px-3 text-xs font-semibold"
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-9 rounded-lg border border-input bg-background text-foreground px-3 text-xs font-mono font-semibold"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            disabled={downloadingSire}
            onClick={() => void handleDownloadSire()}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-9 text-xs gap-1.5"
          >
            {downloadingSire ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Descargar SIRE RVIE (.txt)</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchReports()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {/* Live KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Ocupación</span>
              <div className="text-2xl font-black font-mono text-foreground mt-1">
                {Number(kpis?.occupancyRate ?? 0).toFixed(1)}%
              </div>
              <span className="text-[10px] text-muted-foreground">
                {kpis?.occupiedRooms ?? 0} / {kpis?.totalRooms ?? 0} habitaciones
              </span>
            </div>
            <BedDouble className="w-5 h-5 text-amber-500" />
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">ADR Promedio</span>
              <div className="text-2xl font-black font-mono text-foreground mt-1">
                {currency} {Number(kpis?.adr ?? 0).toFixed(2)}
              </div>
            </div>
            <TrendingUp className="w-5 h-5 text-emerald-500" />
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">RevPAR</span>
              <div className="text-2xl font-black font-mono text-foreground mt-1">
                {currency} {Number(kpis?.revpar ?? 0).toFixed(2)}
              </div>
            </div>
            <BarChart3 className="w-5 h-5 text-sky-500" />
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase">Facturado Total</span>
              <div className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                {currency} {Number(kpis?.totalInvoiced ?? kpis?.totalRevenue ?? 0).toFixed(2)}
              </div>
            </div>
            <FileSpreadsheet className="w-5 h-5 text-indigo-500" />
          </CardContent>
        </Card>
      </div>

      {/* Monthly Occupancy Trend Table */}
      <Card className="border-border bg-card overflow-hidden">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-500" />
            <span>Tendencia Mensual de Ocupación e Ingresos ({trend.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
              <span>Consultando tendencia de ocupación...</span>
            </div>
          ) : trend.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted-foreground space-y-1">
              <p className="font-bold text-foreground">Sin histórico de tendencia aún</p>
              <p>A medida que se registren reservas y comprobantes, la tendencia mensual se actualizará automáticamente.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr>
                    <th className="p-3">Periodo</th>
                    <th className="p-3 text-right">Reservas / Noches</th>
                    <th className="p-3 text-right">Ocupación (%)</th>
                    <th className="p-3 text-right">Ingresos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {trend.map((row: any, i: number) => (
                    <tr key={row.month || row.period || row.date || i} className="hover:bg-muted/20">
                      <td className="p-3 font-mono font-bold text-foreground">
                        {row.label || row.month || row.period || row.date || `Mes ${i + 1}`}
                      </td>
                      <td className="p-3 text-right font-mono text-muted-foreground">
                        {row.bookingsCount ?? row.occupiedNights ?? row.reservations ?? 0}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-foreground">
                        {Number(row.occupancyRate ?? row.occupancy ?? 0).toFixed(1)}%
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {currency} {Number(row.revenue ?? row.totalRevenue ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
