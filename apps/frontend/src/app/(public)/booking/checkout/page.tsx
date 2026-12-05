'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CreditCard,
  ShieldCheck,
  Clock,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Search,
  Loader2,
  Building2,
} from 'lucide-react';
import { useBookingStore } from '../../../../stores/booking-store';
import { useTenantStore } from '../../../../stores/tenant-store';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Card, CardHeader, CardTitle, CardContent } from '../../../../components/ui/card';
import { Badge } from '../../../../components/ui/badge';
import { useToast } from '../../../../components/ui/toast';
import { apiClient } from '../../../../lib/api-client';
import { formatCurrency } from '../../../../lib/utils';

type DocType = 'DNI' | 'PASSPORT' | 'CE' | 'RUC';

function sanitizeCheckoutDocNumber(docType: DocType, raw: string): string {
  if (docType === 'DNI') return raw.replace(/\D/g, '').slice(0, 8);
  if (docType === 'RUC') return raw.replace(/\D/g, '').slice(0, 11);
  if (docType === 'CE') return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
}

export default function CheckoutPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { currentTenant } = useTenantStore();
  const {
    checkInDate,
    checkOutDate,
    adults,
    children,
    selectedRoomTypeName,
    quote,
    isForeigner,
    guestData,
    setGuestData,
    setConfirmedBookingCode,
  } = useBookingStore();

  const [paymentProvider, setPaymentProvider] = useState<'MERCADO_PAGO' | 'CULQI' | 'NIUBIZ'>('MERCADO_PAGO');
  const [selectedCurrency, setSelectedCurrency] = useState<string>(currentTenant.defaultCurrency || currentTenant.currency || 'PEN');
  const [loading, setLoading] = useState(false);
  const [lookingUpDoc, setLookingUpDoc] = useState(false);
  const [reniecVerified, setReniecVerified] = useState(false);
  const [sunatBadge, setSunatBadge] = useState<{ estado: string; condicion: string } | null>(null);
  const [contactName, setContactName] = useState('');
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(900); // 15 minutes default

  const availableCurrencies =
    Array.isArray(currentTenant.currencies) && currentTenant.currencies.length > 0
      ? currentTenant.currencies.filter((c) => c.isActive !== false)
      : [
          {
            code: currentTenant.currency || 'PEN',
            name: currentTenant.currency === 'USD' ? 'Dólar Estadounidense' : 'Sol Peruano',
            symbol: currentTenant.currency === 'USD' ? '$' : 'S/',
            isDefault: true,
            exchangeRate: 1,
            isActive: true,
          },
        ];

  const baseCurrency = currentTenant.defaultCurrency || currentTenant.currency || 'PEN';
  const activeCurrencyObj = availableCurrencies.find((c) => c.code === selectedCurrency) || availableCurrencies[0];
  const exchangeRateToBase = activeCurrencyObj?.isDefault ? 1 : Number(activeCurrencyObj?.exchangeRate) || 1;
  const convertFromBase = (amountInBase: number) =>
    activeCurrencyObj?.isDefault ? amountInBase : Number((amountInBase / exchangeRateToBase).toFixed(2));

  // HoldTimer countdown effect
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeftSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const docType = guestData.documentType;
  const isDniOrRuc = docType === 'DNI' || docType === 'RUC';

  const handleDocumentTypeChange = (nextType: DocType) => {
    setReniecVerified(false);
    setSunatBadge(null);
    setGuestData({
      documentType: nextType,
      documentNumber: sanitizeCheckoutDocNumber(nextType, guestData.documentNumber),
    });
  };

  const handleDocumentLookup = async () => {
    const clean = guestData.documentNumber.trim();
    if (!clean) {
      toast.error('Documento vacío', 'Ingresa el número de documento antes de consultar.');
      return;
    }

    if (docType === 'DNI' && !/^\d{8}$/.test(clean)) {
      toast.error('DNI inválido', 'El DNI debe tener exactamente 8 dígitos numéricos.');
      return;
    }

    if (docType === 'RUC' && !/^\d{11}$/.test(clean)) {
      toast.error('RUC inválido', 'El RUC debe tener exactamente 11 dígitos numéricos.');
      return;
    }

    setLookingUpDoc(true);
    setReniecVerified(false);
    setSunatBadge(null);
    try {
      if (docType === 'DNI') {
        const res = await apiClient.get<any>(`/sunat/dni/${encodeURIComponent(clean)}`);
        const firstName = res?.nombres || '';
        const paternalLastName = res?.apellidoPaterno || '';
        const maternalLastName = res?.apellidoMaterno || '';
        const composedLast = [paternalLastName, maternalLastName].filter(Boolean).join(' ');
        setGuestData({
          firstName,
          paternalLastName,
          maternalLastName,
          lastName: composedLast,
        });
        setReniecVerified(true);
        toast.success('DNI verificado en RENIEC', [firstName, composedLast].filter(Boolean).join(' '));
      } else if (docType === 'RUC') {
        const res = await apiClient.get<any>(`/sunat/ruc/${encodeURIComponent(clean)}`);
        const companyName = res?.razonSocial || res?.nombre || res?.name || '';
        const tradeName = res?.tradeName || res?.nombreComercial || '';
        const address = res?.address || res?.direccion || '';
        setGuestData({
          companyName,
          tradeName,
          address,
          firstName: companyName,
          lastName: tradeName || contactName.trim() || '-',
        });
        setSunatBadge({
          estado: String(res?.estado || 'ACTIVO').toUpperCase(),
          condicion: String(res?.condicion || 'HABIDO').toUpperCase(),
        });
        toast.success('RUC validado en SUNAT', companyName || clean);
      }
    } catch (err: any) {
      toast.info('Consulta sin resultado', err?.message || 'Completa los datos manualmente.');
    } finally {
      setLookingUpDoc(false);
    }
  };

  const hasQuote = Boolean(quote && Number(quote.totalAmount) > 0);
  const totalAmount = hasQuote ? Number(quote!.totalAmount) : 0;
  const subtotal = hasQuote ? Number(quote!.subtotal) : 0;
  const igvAmount = hasQuote ? Number(quote!.igvAmount) : 0;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasQuote) {
      toast.warning('No hay una cotización activa en sesión. Elige una habitación en /booking.');
      return;
    }
    const hasIdentity =
      docType === 'RUC'
        ? Boolean(guestData.companyName.trim() && guestData.documentNumber.trim())
        : Boolean(
            guestData.firstName.trim() &&
              (guestData.paternalLastName.trim() || guestData.lastName.trim()) &&
              guestData.documentNumber.trim(),
          );
    if (!hasIdentity) {
      toast.warning('Complete sus datos personales para continuar');
      return;
    }

    setLoading(true);

    // Simulate payment transaction with gateway adapter
    setTimeout(() => {
      const generatedCode = `RES-${new Date().getFullYear()}-${currentTenant.code.replace(/[^A-Z0-9]/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      setConfirmedBookingCode(generatedCode);
      toast.success('Pago procesado exitosamente', `Código de reserva: ${generatedCode}`);
      setLoading(false);
      router.push('/booking/confirmation');
    }, 800);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Return button & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <Link
          href="/booking"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a selección de habitaciones
        </Link>

        {/* 15-Minute Redis Lock Timer Badge */}
        <div
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${
            timeLeftSeconds < 120
              ? 'border-rose-500 bg-rose-500/10 text-rose-500 animate-pulse'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-500'
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>Bloqueo atómico reservado: {formatTimer(timeLeftSeconds)} min</span>
        </div>
      </div>

      {!hasQuote && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground">
                No hay una cotización o habitación seleccionada en esta sesión
              </p>
              <p className="text-xs text-muted-foreground">
                Elige una habitación para calcular la tarifa real o consulta una reserva existente.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link href="/booking">
                <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold">
                  Elegir Habitación
                </Button>
              </Link>
              <Link href="/check-reservation">
                <Button size="sm" variant="outline" className="text-xs font-semibold">
                  Consultar Reserva
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols: Guest Form & Payment Gateways */}
        <form onSubmit={handlePay} className="lg:col-span-2 space-y-6">
          {/* Guest Personal Data */}
          <Card className="border-border/80 shadow-lg">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  {docType === 'RUC' ? (
                    <Building2 className="h-5 w-5 text-amber-500" />
                  ) : (
                    <ShieldCheck className="h-5 w-5 text-emerald-500" />
                  )}
                  {docType === 'RUC' ? 'Datos de Empresa / Facturación' : 'Datos del Huésped Titular'}
                </CardTitle>
                <div className="flex items-center gap-2">
                  {reniecVerified && (
                    <Badge variant="success" className="text-[11px] px-2.5 py-0.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Verificado RENIEC</span>
                    </Badge>
                  )}
                  {sunatBadge && (
                    <Badge
                      variant={
                        sunatBadge.estado === 'ACTIVO' && sunatBadge.condicion === 'HABIDO'
                          ? 'success'
                          : 'warning'
                      }
                      className="text-[11px] px-2.5 py-0.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>SUNAT · {sunatBadge.estado} · {sunatBadge.condicion}</span>
                    </Badge>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className={isDniOrRuc ? 'sm:col-span-4' : 'sm:col-span-6'}>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                    Tipo de Documento
                  </label>
                  <select
                    aria-label="Tipo de documento"
                    value={docType}
                    onChange={(e) => handleDocumentTypeChange(e.target.value as DocType)}
                    className="w-full h-10 rounded-xl border border-input bg-background/80 text-foreground px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    <option value="DNI">DNI (Perú - 8 dígitos)</option>
                    <option value="RUC">RUC (Empresas - Factura)</option>
                    <option value="PASSPORT">Pasaporte (Extranjero)</option>
                    <option value="CE">Carné de Extranjería</option>
                  </select>
                </div>
                <div className={isDniOrRuc ? 'sm:col-span-4' : 'sm:col-span-6'}>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                    Número de Documento *
                  </label>
                  <Input
                    required
                    maxLength={
                      docType === 'DNI'
                        ? 8
                        : docType === 'RUC'
                          ? 11
                          : docType === 'CE'
                            ? 12
                            : 20
                    }
                    inputMode={isDniOrRuc ? 'numeric' : 'text'}
                    value={guestData.documentNumber}
                    onChange={(e) => {
                      setReniecVerified(false);
                      setSunatBadge(null);
                      setGuestData({
                        documentNumber: sanitizeCheckoutDocNumber(docType, e.target.value),
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && docType === 'DNI' && guestData.documentNumber.trim().length === 8) {
                        e.preventDefault();
                        void handleDocumentLookup();
                      }
                    }}
                    placeholder={
                      docType === 'DNI'
                        ? '8 dígitos'
                        : docType === 'RUC'
                          ? '11 dígitos'
                          : docType === 'CE'
                            ? 'Número de carné'
                            : 'Número de pasaporte'
                    }
                    className="font-mono"
                  />
                </div>
                {isDniOrRuc && (
                  <div className="sm:col-span-4 flex items-end">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleDocumentLookup()}
                      disabled={lookingUpDoc}
                      className="w-full h-10 gap-1.5 text-xs font-semibold"
                    >
                      {lookingUpDoc ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4" />
                      )}
                      <span>{docType === 'DNI' ? 'Consultar RENIEC' : 'Consultar SUNAT'}</span>
                    </Button>
                  </div>
                )}
              </div>

              {docType === 'RUC' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                        Razón Social *
                      </label>
                      <Input
                        required
                        value={guestData.companyName}
                        onChange={(e) =>
                          setGuestData({
                            companyName: e.target.value,
                            firstName: e.target.value,
                          })
                        }
                        placeholder="Razón social según SUNAT"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                        Nombre Comercial
                      </label>
                      <Input
                        value={guestData.tradeName}
                        onChange={(e) =>
                          setGuestData({
                            tradeName: e.target.value,
                            lastName: e.target.value || contactName.trim() || '-',
                          })
                        }
                        placeholder="Nombre comercial de la empresa"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                        Dirección Fiscal
                      </label>
                      <Input
                        value={guestData.address}
                        onChange={(e) => setGuestData({ address: e.target.value })}
                        placeholder="Dirección fiscal completa"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                        Huésped / Contacto (opcional)
                      </label>
                      <Input
                        value={contactName}
                        onChange={(e) => {
                          setContactName(e.target.value);
                          if (!guestData.tradeName.trim()) {
                            setGuestData({ lastName: e.target.value || '-' });
                          }
                        }}
                        placeholder="Nombre del huésped o representante"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                      Nombres *
                    </label>
                    <Input
                      required
                      value={guestData.firstName}
                      onChange={(e) => setGuestData({ firstName: e.target.value })}
                      placeholder="Ingresa tus nombres"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                      {docType === 'DNI' ? 'Apellido Paterno *' : 'Apellido Paterno / Apellido 1 *'}
                    </label>
                    <Input
                      required
                      value={guestData.paternalLastName}
                      onChange={(e) => {
                        const paternal = e.target.value;
                        setGuestData({
                          paternalLastName: paternal,
                          lastName: [paternal.trim(), guestData.maternalLastName.trim()]
                            .filter(Boolean)
                            .join(' '),
                        });
                      }}
                      placeholder="Ingresa tu apellido paterno"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                      {docType === 'DNI' ? 'Apellido Materno *' : 'Apellido Materno / Apellido 2 (opcional)'}
                    </label>
                    <Input
                      required={docType === 'DNI'}
                      value={guestData.maternalLastName}
                      onChange={(e) => {
                        const maternal = e.target.value;
                        setGuestData({
                          maternalLastName: maternal,
                          lastName: [guestData.paternalLastName.trim(), maternal.trim()]
                            .filter(Boolean)
                            .join(' '),
                        });
                      }}
                      placeholder={docType === 'DNI' ? 'Ingresa tu apellido materno' : 'Opcional'}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                    Correo Electrónico *
                  </label>
                  <Input
                    type="email"
                    required
                    value={guestData.email}
                    onChange={(e) => setGuestData({ email: e.target.value })}
                    placeholder="correo@ejemplo.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                    Teléfono Celular / WhatsApp *
                  </label>
                  <Input
                    required
                    value={guestData.phone}
                    onChange={(e) => setGuestData({ phone: e.target.value })}
                    placeholder="+51 900 000 000"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Payment Gateway Selector */}
          <Card className="border-border/80 shadow-lg">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-amber-500" />
                Seleccione Pasarela de Pago
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                {
                  id: 'MERCADO_PAGO',
                  name: 'Mercado Pago',
                  desc: 'Tarjetas de crédito, débito, PagoEfectivo y saldo en cuenta',
                  badge: 'Popular LatAm',
                },
                {
                  id: 'CULQI',
                  name: 'Culqi',
                  desc: 'Tarjetas Visa, Mastercard, AMEX, Yape y transferencias BCP',
                  badge: 'Instantáneo',
                },
                {
                  id: 'NIUBIZ',
                  name: 'Niubiz',
                  desc: 'Pasarela oficial VisaNet Perú con verificación segura 3D Secure',
                  badge: 'Visa Direct',
                },
              ].map((gw) => {
                const isSelected = paymentProvider === gw.id;
                return (
                  <label
                    key={gw.id}
                    className={`flex items-start justify-between p-3.5 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500'
                        : 'border-border/80 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="gateway"
                        value={gw.id}
                        checked={isSelected}
                        onChange={() => setPaymentProvider(gw.id as any)}
                        className="mt-1 h-4 w-4 text-amber-500 focus:ring-amber-500"
                      />
                      <div>
                        <span className="text-sm font-bold text-foreground block">{gw.name}</span>
                        <span className="text-xs text-muted-foreground block mt-0.5">{gw.desc}</span>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px]">
                      {gw.badge}
                    </Badge>
                  </label>
                );
              })}

              {/* Multi-Currency Payment Selector */}
              {availableCurrencies.length > 1 && (
                <div className="p-3.5 rounded-xl border border-border bg-muted/30 space-y-2 mb-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">Moneda de Cobro</span>
                    {!activeCurrencyObj?.isDefault && (
                      <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                        TC: 1 {selectedCurrency} = {exchangeRateToBase.toFixed(2)} {baseCurrency}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableCurrencies.map((c) => {
                      const active = selectedCurrency === c.code;
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => setSelectedCurrency(c.code)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            active
                              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'border-border bg-card text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {c.symbol} {c.code} {c.isDefault ? '★' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading || timeLeftSeconds === 0 || !hasQuote}
                className="w-full mt-4 h-12 text-base font-bold bg-amber-600 hover:bg-amber-700 text-white gap-2 shadow-lg shadow-amber-600/20"
              >
                <Lock className="h-4 w-4" />
                {loading
                  ? 'Procesando Transacción Segura...'
                  : `Confirmar y Pagar ${formatCurrency(convertFromBase(totalAmount), selectedCurrency)}`}
              </Button>
            </CardContent>
          </Card>
        </form>

        {/* Right Col: Stay Summary & Tax Breakdown */}
        <div className="space-y-6">
          <Card className="border-border/80 shadow-xl bg-card/60 backdrop-blur-md">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base">Resumen de la Estadía</CardTitle>
              <span className="text-xs text-muted-foreground">{currentTenant.name}</span>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Habitación:</span>
                  <span className="font-semibold text-foreground">{selectedRoomTypeName || 'Sin habitación seleccionada'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Check-in:</span>
                  <span className="font-semibold text-foreground">{checkInDate} (14:00)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Check-out:</span>
                  <span className="font-semibold text-foreground">{checkOutDate} (11:00)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ocupantes:</span>
                  <span className="font-semibold text-foreground">{adults} Adultos, {children} Niños</span>
                </div>
              </div>

              {/* Tax DL 919 Notice */}
              {isForeigner ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Exoneración de IGV (DL 919)</span>
                  </div>
                  <p className="text-[11px] leading-tight">
                    Aplica 0% IGV para turistas extranjeros con pasaporte y estancia menor a 60 días en Perú.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-border/60 bg-muted/30 p-2.5 text-xs text-muted-foreground">
                  <span>Base Imponible + IGV 18% (incluido en tarifa · SUNAT).</span>
                </div>
              )}

              {/* Pricing breakdown */}
              <div className="pt-3 border-t border-border/60 space-y-2 text-sm">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Base Imponible:</span>
                  <span>{formatCurrency(convertFromBase(subtotal), selectedCurrency)}</span>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{isForeigner ? 'IGV (0% - D.L. 919):' : 'IGV 18% (incluido en tarifa):'}</span>
                  <span>{formatCurrency(convertFromBase(igvAmount), selectedCurrency)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-foreground pt-2 border-t border-border/40">
                  <span>Total a Pagar:</span>
                  <span className="text-amber-500">{formatCurrency(convertFromBase(totalAmount), selectedCurrency)}</span>
                </div>
                {!activeCurrencyObj?.isDefault && (
                  <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                    <span>Equivalente base ({baseCurrency}):</span>
                    <span>{formatCurrency(totalAmount, baseCurrency)}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
