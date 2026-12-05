'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Badge } from '../../../../components/ui/badge';
import { Input } from '../../../../components/ui/input';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { useTenantStore } from '../../../../stores/tenant-store';
import { useActiveSession } from '../../../../hooks/use-active-session';
import { getHotelSessionToken } from '../../../../lib/hotel-session';
import { apiClient } from '../../../../lib/api-client';
import {
  FileText,
  Download,
  RefreshCw,
  Loader2,
  ShieldCheck,
  Plus,
  Search,
  QrCode,
} from 'lucide-react';

interface SunatInvoiceItem {
  id: string;
  serie: string;
  correlativo: number;
  tipoComprobante: string;
  cliente: string;
  clienteDoc: string;
  fechaEmision: string;
  total: number;
  moneda: string;
  cdrStatus: string;
  hashDigest?: string;
  qrPayload?: string;
}

interface FolioOption {
  id: string;
  code: string;
  guestName: string;
  docType: string;
  docNumber: string;
  totalCharges: number;
  balance: number;
}

export default function SunatPage() {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const { hotelCode } = useActiveSession();

  const [invoices, setInvoices] = useState<SunatInvoiceItem[]>([]);
  const [folios, setFolios] = useState<FolioOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<SunatInvoiceItem | null>(null);

  // Emit Modal
  const [emitOpen, setEmitOpen] = useState(false);
  const [emitting, setEmitting] = useState(false);
  const [lookingUpRuc, setLookingUpRuc] = useState(false);
  const [selectedFolioId, setSelectedFolioId] = useState('');
  const [tipoComprobante, setTipoComprobante] = useState<'BOLETA_03' | 'FACTURA_01'>('BOLETA_03');
  const [serie, setSerie] = useState('B001');
  const [clienteDocTipo, setClienteDocTipo] = useState<'1' | '6' | '4' | '7'>('1');
  const [clienteDocNumero, setClienteDocNumero] = useState('');
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteDireccion, setClienteDireccion] = useState('');

  const defaultBoletaSerie = activeHotel?.sunatSeries?.boleta || 'B001';
  const defaultFacturaSerie = activeHotel?.sunatSeries?.factura || 'F001';

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [invData, bookingsData] = await Promise.all([
        apiClient.get<any[]>('/sunat/invoices').catch(() => []),
        apiClient.get<any[]>('/bookings').catch(() => []),
      ]);

      setInvoices(
        Array.isArray(invData)
          ? invData.map((inv: any) => ({
              id: inv.id,
              serie: inv.serie || 'B001',
              correlativo: Number(inv.correlativo ?? 0),
              tipoComprobante: inv.tipoComprobante || inv.tipo_comprobante || 'BOLETA_03',
              cliente: inv.cliente || inv.cliente_nombre || 'Cliente',
              clienteDoc: inv.clienteDoc || inv.cliente_doc_numero || '—',
              fechaEmision: String(inv.fechaEmision || inv.fecha_emision || '').slice(0, 10),
              total: Number(inv.total ?? inv.monto_total ?? 0),
              moneda: inv.moneda || 'PEN',
              cdrStatus: inv.cdrStatus || inv.cdr_status || 'PENDING',
              hashDigest: inv.hash_digest || inv.hashDigest,
              qrPayload: inv.qr_payload || inv.qrPayload,
            }))
          : [],
      );

      const extractedFolios: FolioOption[] = [];
      if (Array.isArray(bookingsData)) {
        for (const b of bookingsData) {
          const guestName = b.guest
            ? `${b.guest.first_name || ''} ${b.guest.last_name || ''}`.trim()
            : 'Huésped';
          for (const f of b.folios || []) {
            extractedFolios.push({
              id: f.id,
              code: b.code || b.id.slice(0, 8),
              guestName,
              docType: b.guest?.document_type || 'DNI',
              docNumber: b.guest?.document_number || '',
              totalCharges: Number(f.total_charges ?? 0),
              balance: Number(f.balance ?? 0),
            });
          }
        }
      }
      setFolios(extractedFolios);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const applyFolioToForm = useCallback(
    (folioId: string, folioList: FolioOption[]) => {
      setSelectedFolioId(folioId);
      const match = folioList.find((f) => f.id === folioId);
      if (match) {
        setClienteNombre(match.guestName);
        setClienteDocNumero(match.docNumber);
        if (match.docType === 'RUC' || match.docNumber.length === 11) {
          setTipoComprobante('FACTURA_01');
          setSerie(defaultFacturaSerie);
          setClienteDocTipo('6');
        } else {
          setTipoComprobante('BOLETA_03');
          setSerie(defaultBoletaSerie);
          setClienteDocTipo(match.docType === 'PASSPORT' ? '7' : match.docType === 'CE' ? '4' : '1');
        }
      }
    },
    [defaultBoletaSerie, defaultFacturaSerie],
  );

  // Auto-open modal when ?folioId=... is present in URL
  useEffect(() => {
    if (typeof window === 'undefined' || folios.length === 0) return;
    const qp = new URLSearchParams(window.location.search).get('folioId');
    if (qp) {
      applyFolioToForm(qp, folios);
      setEmitOpen(true);
    }
  }, [folios, applyFolioToForm]);

  const handleLookupRuc = async () => {
    const clean = clienteDocNumero.trim();
    if (!/^\d{11}$/.test(clean)) {
      toast.error('RUC inválido', 'Ingresa un RUC válido de 11 dígitos.');
      return;
    }
    setLookingUpRuc(true);
    try {
      const res = await apiClient.get<any>(`/sunat/ruc/${encodeURIComponent(clean)}`);
      const razon = res?.razonSocial || res?.nombre || res?.name || '';
      const dir = res?.direccion || res?.address || '';
      if (razon) setClienteNombre(razon);
      if (dir) setClienteDireccion(dir);
      toast.success('RUC validado en SUNAT', razon || clean);
    } catch (err: any) {
      toast.error('Consulta RUC sin resultado', err?.message || 'Ingresa la razón social manualmente.');
    } finally {
      setLookingUpRuc(false);
    }
  };

  const handleEmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolioId) {
      toast.error('Folio requerido', 'Selecciona un folio de huésped para facturar.');
      return;
    }
    setEmitting(true);
    try {
      await apiClient.post('/sunat/emit', {
        folioId: selectedFolioId,
        tipoComprobante,
        serie: serie.trim().toUpperCase(),
        customerRucOrDni: clienteDocNumero.trim() || undefined,
        customerName: clienteNombre.trim() || undefined,
        customerAddress: clienteDireccion.trim() || undefined,
      });
      toast.success('Comprobante UBL 2.1 Emitido', `${tipoComprobante} (${serie}) enviado y firmado.`);
      setEmitOpen(false);
      await fetchAll();
    } catch (err: any) {
      toast.error('Error al emitir comprobante', err?.message || 'Verifica los datos del cliente y folio.');
    } finally {
      setEmitting(false);
    }
  };

  const handleDownloadXml = async (inv: SunatInvoiceItem) => {
    setDownloadingId(inv.id);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const code = hotelCode || activeHotel?.code || currentTenant.code;
      const token = code ? getHotelSessionToken(code) : null;
      const res = await fetch(`${apiUrl}/sunat/invoices/${encodeURIComponent(inv.id)}/xml`, {
        method: 'GET',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(code ? { 'X-Hotel-ID': code } : {}),
        },
      });
      if (!res.ok) throw new Error('No se pudo descargar el XML UBL 2.1.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.serie}-${String(inv.correlativo).padStart(8, '0')}.xml`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('XML Descargado', `Comprobante ${inv.serie}-${inv.correlativo} descargado.`);
    } catch (err: any) {
      toast.error('Error al descargar XML', err?.message || 'Error de descarga.');
    } finally {
      setDownloadingId(null);
    }
  };

  const hotelName = activeHotel?.name || currentTenant.name;
  const hotelRuc = activeHotel?.ruc || currentTenant.ruc || 'RUC no configurado';
  const hotelAddress = activeHotel?.address || currentTenant.address || 'Dirección no registrada';
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
              Facturación Electrónica SUNAT UBL 2.1
            </h1>
            <Badge variant="gold">CPE</Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Emisor: <strong className="text-foreground">{hotelName}</strong> · RUC{' '}
            <span className="font-mono">{hotelRuc}</span> · {hotelAddress}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setSerie(tipoComprobante === 'FACTURA_01' ? defaultFacturaSerie : defaultBoletaSerie);
              setEmitOpen(true);
            }}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold h-9 text-xs gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>+ Emitir Comprobante UBL 2.1</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchAll()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </Button>
        </div>
      </div>

      {loading ? (
        <Card className="border-border bg-card">
          <CardContent className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>Consultando comprobantes electrónicos...</span>
          </CardContent>
        </Card>
      ) : invoices.length === 0 ? (
        <Card className="border border-dashed border-border bg-card rounded-2xl">
          <CardContent className="p-12 text-center space-y-3 max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-foreground">
              Aún no se han emitido comprobantes electrónicos en esta sede
            </h2>
            <p className="text-xs text-muted-foreground">
              Emite Facturas o Boletas UBL 2.1 con firma XAdES-BES directamente desde cualquier folio de huésped.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setEmitOpen(true)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Emitir Primer Comprobante</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border bg-card overflow-hidden">
          <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Comprobantes Emitidos ({invoices.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr>
                  <th className="p-3">Número</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">Fecha</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3">CDR</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-muted/20">
                    <td className="p-3 font-mono font-bold text-foreground">
                      {inv.serie}-{String(inv.correlativo).padStart(8, '0')}
                    </td>
                    <td className="p-3 text-muted-foreground">{inv.tipoComprobante}</td>
                    <td className="p-3">
                      <div className="font-semibold text-foreground">{inv.cliente}</div>
                      <div className="text-[10px] font-mono text-muted-foreground">{inv.clienteDoc}</div>
                    </td>
                    <td className="p-3 font-mono text-muted-foreground">{inv.fechaEmision}</td>
                    <td className="p-3 text-right font-mono font-bold text-foreground">
                      {inv.moneda} {inv.total.toFixed(2)}
                    </td>
                    <td className="p-3">
                      <Badge variant={inv.cdrStatus === 'ACCEPTED' ? 'success' : 'warning'} className="text-[10px]">
                        {inv.cdrStatus}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedInvoice(inv)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <QrCode className="w-3 h-3" />
                          <span>QR</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={downloadingId === inv.id}
                          onClick={() => void handleDownloadXml(inv)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>XML</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Emit Comprobante Modal */}
      <Modal
        isOpen={emitOpen}
        onClose={() => setEmitOpen(false)}
        title="Emitir Comprobante Electrónico UBL 2.1"
        description="Genera XML firmado XAdES-BES y registra CDR SUNAT desde un folio."
        maxWidth="lg"
      >
        <form onSubmit={handleEmit} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Folio de Huésped *</label>
            <select
              required
              value={selectedFolioId}
              onChange={(e) => applyFolioToForm(e.target.value, folios)}
              className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
            >
              <option value="">Selecciona un folio...</option>
              {folios.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} · {f.guestName} — Total {currency} {f.totalCharges.toFixed(2)} (Saldo{' '}
                  {f.balance.toFixed(2)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Tipo Comprobante *</label>
              <select
                value={tipoComprobante}
                onChange={(e) => {
                  const next = e.target.value as 'BOLETA_03' | 'FACTURA_01';
                  setTipoComprobante(next);
                  setSerie(next === 'FACTURA_01' ? defaultFacturaSerie : defaultBoletaSerie);
                  if (next === 'FACTURA_01') setClienteDocTipo('6');
                }}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
              >
                <option value="BOLETA_03">Boleta de Venta (03)</option>
                <option value="FACTURA_01">Factura Electrónica (01)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Serie *</label>
              <Input
                required
                value={serie}
                onChange={(e) => setSerie(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-3">
              <label className="font-semibold text-muted-foreground block mb-1">Tipo Doc</label>
              <select
                value={clienteDocTipo}
                onChange={(e) => setClienteDocTipo(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2 text-xs"
              >
                <option value="1">1 - DNI</option>
                <option value="6">6 - RUC</option>
                <option value="4">4 - CE</option>
                <option value="7">7 - Pasaporte</option>
              </select>
            </div>
            <div className="sm:col-span-5">
              <label className="font-semibold text-muted-foreground block mb-1">N° Documento *</label>
              <Input
                required
                placeholder="DNI o RUC (11 dígitos)"
                value={clienteDocNumero}
                onChange={(e) => setClienteDocNumero(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-4 flex items-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={lookingUpRuc}
                onClick={() => void handleLookupRuc()}
                className="w-full h-9 text-xs gap-1"
              >
                {lookingUpRuc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Consultar SUNAT RUC</span>
              </Button>
            </div>
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Nombre / Razón Social *</label>
            <Input
              required
              placeholder="Razón social o nombre completo del cliente"
              value={clienteNombre}
              onChange={(e) => setClienteNombre(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label className="font-semibold text-muted-foreground block mb-1">Dirección Fiscal</label>
            <Input
              placeholder="Dirección del adquirente (opcional)"
              value={clienteDireccion}
              onChange={(e) => setClienteDireccion(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setEmitOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={emitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {emitting ? 'Emitiendo UBL 2.1...' : 'Emitir Comprobante'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* QR RS 185-2015 Detail Modal */}
      <Modal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={
          selectedInvoice
            ? `Detalle CPE · ${selectedInvoice.serie}-${String(selectedInvoice.correlativo).padStart(8, '0')}`
            : 'Detalle CPE'
        }
        maxWidth="md"
      >
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Emisor:</span>
                <span className="font-bold text-foreground">{hotelName} (RUC {hotelRuc})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Cliente:</span>
                <span className="font-bold text-foreground">{selectedInvoice.cliente}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Documento:</span>
                <span className="font-mono text-foreground">{selectedInvoice.clienteDoc}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total:</span>
                <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400">
                  {selectedInvoice.moneda} {selectedInvoice.total.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Estado CDR:</span>
                <Badge variant={selectedInvoice.cdrStatus === 'ACCEPTED' ? 'success' : 'warning'} className="text-[10px]">
                  {selectedInvoice.cdrStatus}
                </Badge>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-border bg-background space-y-1.5">
              <div className="font-bold text-foreground flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-amber-500" />
                <span>Trama QR SUNAT (RS 185-2015)</span>
              </div>
              <p className="font-mono text-[11px] break-all text-muted-foreground bg-muted/40 p-2.5 rounded-lg">
                {selectedInvoice.qrPayload ||
                  `${hotelRuc}|${selectedInvoice.tipoComprobante === 'FACTURA_01' ? '01' : '03'}|${selectedInvoice.serie}|${selectedInvoice.correlativo}|0.00|${selectedInvoice.total.toFixed(2)}|${selectedInvoice.fechaEmision}|-|${selectedInvoice.clienteDoc}|`}
              </p>
              {selectedInvoice.hashDigest && (
                <p className="text-[10px] font-mono text-muted-foreground truncate">
                  DigestValue: {selectedInvoice.hashDigest}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setSelectedInvoice(null)}>
                Cerrar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleDownloadXml(selectedInvoice)}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar XML</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
