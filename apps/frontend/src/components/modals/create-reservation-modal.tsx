'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Modal } from '../ui/modal';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { SearchableSelect } from '../ui/searchable-select';
import { useToast } from '../ui/toast';
import { apiClient } from '../../lib/api-client';
import { COUNTRIES_NATIONALITIES, findCountryByAny } from '../../lib/countries-nationalities';
import { useTenantStore } from '../../stores/tenant-store';
import { Search, Loader2, Calculator, Sparkles, UserPlus, CheckCircle2, Building2 } from 'lucide-react';

export interface CreateReservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialRoomId?: string;
  initialRoomTypeId?: string;
  initialCheckInDate?: string;
  initialCheckOutDate?: string;
}

interface RoomTypeOption {
  id: string;
  code: string;
  name: string;
  base_price: number;
  max_capacity: number;
}

interface PhysicalRoomOption {
  id: string;
  room_number: string;
  floor: number;
  room_type_id: string;
  status: string;
  is_occupied: boolean;
}

interface CancellationPolicyOption {
  id: string;
  name: string;
  description?: string | null;
  penalty_percentage: number;
  days_before_checkin: number;
  is_active: boolean;
}

type TaxModeOption = 'GRAVADA' | 'EXEMPT';

interface QuotePreview {
  nights: number;
  subtotal: number;
  igv: number;
  total: number;
  igvExempt: boolean;
  taxMode: TaxModeOption;
  appliedSeasons: string[];
}

interface SunatBadgeInfo {
  estado: string;
  condicion: string;
}

type DocumentTypeOption = 'DNI' | 'PASSPORT' | 'CE' | 'RUC';

function splitLegacyLastName(lastName?: string | null): { paternal: string; maternal: string } {
  const parts = (lastName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { paternal: '', maternal: '' };
  if (parts.length === 1) return { paternal: parts[0], maternal: '' };
  return { paternal: parts[0], maternal: parts.slice(1).join(' ') };
}

function sanitizeDocNumber(docType: DocumentTypeOption, raw: string): string {
  if (docType === 'DNI') return raw.replace(/\D/g, '').slice(0, 8);
  if (docType === 'RUC') return raw.replace(/\D/g, '').slice(0, 11);
  if (docType === 'CE') return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date(Date.now() + days * 86400000);
    return fallback.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function CreateReservationModal({
  isOpen,
  onClose,
  onSuccess,
  initialRoomId,
  initialRoomTypeId,
  initialCheckInDate,
  initialCheckOutDate,
}: CreateReservationModalProps) {
  const { toast } = useToast();
  const { currentTenant, activeHotel } = useTenantStore();
  const currency = activeHotel?.defaultCurrency || activeHotel?.currency || currentTenant.currency || 'PEN';

  const [roomTypes, setRoomTypes] = useState<RoomTypeOption[]>([]);
  const [availableRooms, setAvailableRooms] = useState<PhysicalRoomOption[]>([]);
  const [loadingAvailableRooms, setLoadingAvailableRooms] = useState(false);
  const [policies, setPolicies] = useState<CancellationPolicyOption[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Guest fields
  const [documentType, setDocumentType] = useState<DocumentTypeOption>('DNI');
  const [documentNumber, setDocumentNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [paternalLastName, setPaternalLastName] = useState('');
  const [maternalLastName, setMaternalLastName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [address, setAddress] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('PE');
  const [isForeignExempt, setIsForeignExempt] = useState(false);
  const [taxMode, setTaxMode] = useState<TaxModeOption>('GRAVADA');
  const [lookingUpDoc, setLookingUpDoc] = useState(false);
  const [reniecVerified, setReniecVerified] = useState(false);
  const [sunatBadge, setSunatBadge] = useState<SunatBadgeInfo | null>(null);
  const [historyFound, setHistoryFound] = useState(false);

  // Stay fields
  const todayIso = new Date().toISOString().slice(0, 10);
  const [roomTypeId, setRoomTypeId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayIso);
  const [checkOutDate, setCheckOutDate] = useState(addDaysIso(todayIso, 1));
  const [adultCount, setAdultCount] = useState('2');
  const [childCount, setChildCount] = useState('0');
  const [cancellationPolicyId, setCancellationPolicyId] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');

  // Live quote
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const availReqSeqRef = useRef(0);
  const quoteReqSeqRef = useRef(0);

  const resetForm = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    availReqSeqRef.current += 1;
    quoteReqSeqRef.current += 1;
    setDocumentType('DNI');
    setDocumentNumber('');
    setFirstName('');
    setPaternalLastName('');
    setMaternalLastName('');
    setCompanyName('');
    setTradeName('');
    setAddress('');
    setContactName('');
    setEmail('');
    setPhone('');
    setCountryCode('PE');
    setIsForeignExempt(false);
    setTaxMode('GRAVADA');
    setLookingUpDoc(false);
    setReniecVerified(false);
    setSunatBadge(null);
    setHistoryFound(false);
    setRoomTypeId('');
    setRoomId('');
    setAvailableRooms([]);
    setLoadingAvailableRooms(false);
    setCheckInDate(today);
    setCheckOutDate(addDaysIso(today, 1));
    setAdultCount('2');
    setChildCount('0');
    setCancellationPolicyId('');
    setSpecialRequests('');
    setQuote(null);
    setQuoting(false);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [resetForm, onClose]);

  // Reset on close, or reset + load catalog on open
  useEffect(() => {
    if (!isOpen) {
      resetForm();
      return;
    }

    resetForm();
    let active = true;
    setLoadingCatalog(true);

    const startIso = initialCheckInDate || new Date().toISOString().slice(0, 10);
    const endIso =
      initialCheckOutDate && initialCheckOutDate > startIso
        ? initialCheckOutDate
        : addDaysIso(startIso, 1);
    setCheckInDate(startIso);
    setCheckOutDate(endIso);
    setRoomId(initialRoomId || '');
    if (initialRoomTypeId) setRoomTypeId(initialRoomTypeId);

    Promise.all([
      apiClient.get<any[]>('/rooms/types').catch(() => []),
      apiClient.get<any[]>('/rooms/policies').catch(() => []),
      initialRoomId && !initialRoomTypeId
        ? apiClient.get<any>(`/rooms/${encodeURIComponent(initialRoomId)}`).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(async ([typesRes, policiesRes, initialRoomRes]) => {
        if (!active) return;
        const normalizedTypes: RoomTypeOption[] = Array.isArray(typesRes)
          ? typesRes.map((t: any) => ({
              id: t.id,
              code: t.code || '',
              name: t.name || '',
              base_price: Number(t.base_price ?? 0),
              max_capacity: Number(t.max_capacity ?? 2),
            }))
          : [];
        const normalizedPolicies: CancellationPolicyOption[] = Array.isArray(policiesRes)
          ? policiesRes
              .filter((p: any) => p?.is_active !== false && p?.isActive !== false)
              .map((p: any) => ({
                id: p.id,
                name: p.name || 'Política',
                description: p.description ?? null,
                penalty_percentage: Number(p.penalty_percentage ?? p.penaltyPercentage ?? 0),
                days_before_checkin: Number(p.days_before_checkin ?? p.daysBeforeCheckin ?? 0),
                is_active: true,
              }))
          : [];
        setRoomTypes(normalizedTypes);
        setPolicies(normalizedPolicies);
        setCancellationPolicyId(normalizedPolicies.length > 0 ? normalizedPolicies[0].id : '');

        if (initialRoomId && !initialRoomTypeId) {
          let resolvedTypeId =
            initialRoomRes?.room_type_id || initialRoomRes?.room_type?.id || '';
          if (!resolvedTypeId) {
            const fallbackRooms = await apiClient.get<any[]>('/rooms').catch(() => []);
            if (!active) return;
            const matchedRoom = Array.isArray(fallbackRooms)
              ? fallbackRooms.find((r: any) => r?.id === initialRoomId)
              : null;
            resolvedTypeId = matchedRoom?.room_type_id || matchedRoom?.room_type?.id || '';
          }
          if (resolvedTypeId) {
            setRoomTypeId(resolvedTypeId);
          } else if (normalizedTypes.length > 0) {
            setRoomTypeId(normalizedTypes[0].id);
          }
        } else if (!initialRoomTypeId && normalizedTypes.length > 0) {
          setRoomTypeId((prev) => prev || normalizedTypes[0].id);
        }
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });

    return () => {
      active = false;
    };
  }, [
    isOpen,
    initialRoomId,
    initialRoomTypeId,
    initialCheckInDate,
    initialCheckOutDate,
    resetForm,
  ]);

  // Fetch available physical rooms for selected roomTypeId and date range
  useEffect(() => {
    if (!isOpen || !roomTypeId || !checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
      availReqSeqRef.current += 1;
      setAvailableRooms([]);
      setLoadingAvailableRooms(false);
      return;
    }

    let active = true;
    availReqSeqRef.current += 1;
    const reqSeq = availReqSeqRef.current;
    setLoadingAvailableRooms(true);

    const url = `/rooms/available?roomTypeId=${encodeURIComponent(
      roomTypeId,
    )}&checkInDate=${encodeURIComponent(checkInDate)}&checkOutDate=${encodeURIComponent(
      checkOutDate,
    )}`;

    apiClient
      .get<any[]>(url)
      .then((res) => {
        if (!active || reqSeq !== availReqSeqRef.current) return;
        const normalized: PhysicalRoomOption[] = Array.isArray(res)
          ? res.map((r: any) => ({
              id: r.id,
              room_number: r.room_number || r.number || '—',
              floor: Number(r.floor ?? 1),
              room_type_id: r.room_type_id || r.room_type?.id || roomTypeId,
              status: (r.status || 'CLEAN').toUpperCase(),
              is_occupied: Boolean(r.is_occupied),
            }))
          : [];
        setAvailableRooms(normalized);
        setRoomId((prev) => (prev && !normalized.some((r) => r.id === prev) ? '' : prev));
      })
      .catch(() => {
        if (!active || reqSeq !== availReqSeqRef.current) return;
        setAvailableRooms([]);
        setRoomId('');
      })
      .finally(() => {
        if (active && reqSeq === availReqSeqRef.current) {
          setLoadingAvailableRooms(false);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, roomTypeId, checkInDate, checkOutDate]);

  const countryOptions = useMemo(
    () =>
      COUNTRIES_NATIONALITIES.map((c) => ({
        value: c.code,
        label: c.name,
        sublabel: c.nationality,
      })),
    [],
  );

  const selectedCountry = useMemo(
    () => COUNTRIES_NATIONALITIES.find((c) => c.code === countryCode) || null,
    [countryCode],
  );

  const selectedPolicy = useMemo(
    () => policies.find((p) => p.id === cancellationPolicyId) || null,
    [policies, cancellationPolicyId],
  );

  // Live quote calculation
  const fetchLiveQuote = useCallback(async () => {
    if (!roomTypeId || !checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
      setQuote(null);
      return;
    }
    quoteReqSeqRef.current += 1;
    const reqSeq = quoteReqSeqRef.current;
    setQuoting(true);
    try {
      const res = await apiClient.post<any>('/rooms/quote', {
        roomTypeId,
        checkInDate,
        checkOutDate,
        isForeignGuest: isForeignExempt,
        taxMode,
        isIgvExempt: taxMode === 'EXEMPT',
      });
      if (reqSeq !== quoteReqSeqRef.current) return;
      const nights =
        Number(res?.totalNights ?? res?.nights) ||
        Math.max(
          1,
          Math.round(
            (new Date(`${checkOutDate}T00:00:00`).getTime() -
              new Date(`${checkInDate}T00:00:00`).getTime()) /
              86400000,
          ),
        );
      const isExempt =
        typeof res?.isIgvExempt === 'boolean' ? res.isIgvExempt : taxMode === 'EXEMPT';
      const resolvedTaxMode: TaxModeOption =
        res?.taxMode === 'EXEMPT' || isExempt ? 'EXEMPT' : 'GRAVADA';
      const subtotal = Number(res?.subtotal ?? res?.baseTotal ?? res?.totalBase ?? 0);
      const igv = isExempt ? 0 : Number(res?.igvAmount ?? res?.igv ?? res?.taxAmount ?? 0);
      const total = Number(res?.totalAmount ?? res?.total ?? subtotal + igv);
      const appliedSeasons = Array.isArray(res?.appliedSeasons)
        ? res.appliedSeasons.filter(
            (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0,
          )
        : [];
      setQuote({
        nights,
        subtotal,
        igv,
        total,
        igvExempt: isExempt,
        taxMode: resolvedTaxMode,
        appliedSeasons,
      });
    } catch {
      if (reqSeq !== quoteReqSeqRef.current) return;
      // Fallback local preview from base_price (IGV incluido) if quote endpoint returns error
      const rt = roomTypes.find((t) => t.id === roomTypeId);
      if (rt) {
        const nights = Math.max(
          1,
          Math.round(
            (new Date(`${checkOutDate}T00:00:00`).getTime() -
              new Date(`${checkInDate}T00:00:00`).getTime()) /
              86400000,
          ),
        );
        const gross = rt.base_price * nights;
        const isExempt = taxMode === 'EXEMPT';
        const total = +gross.toFixed(2);
        const subtotal = isExempt ? total : +(gross / 1.18).toFixed(2);
        const igv = isExempt ? 0 : +(total - subtotal).toFixed(2);
        setQuote({
          nights,
          subtotal,
          igv,
          total,
          igvExempt: isExempt,
          taxMode,
          appliedSeasons: [],
        });
      }
    } finally {
      if (reqSeq === quoteReqSeqRef.current) {
        setQuoting(false);
      }
    }
  }, [roomTypeId, checkInDate, checkOutDate, isForeignExempt, taxMode, roomTypes]);

  useEffect(() => {
    if (isOpen && roomTypeId) {
      void fetchLiveQuote();
    }
  }, [isOpen, roomTypeId, checkInDate, checkOutDate, isForeignExempt, taxMode, fetchLiveQuote]);

  const isDniOrRuc = documentType === 'DNI' || documentType === 'RUC';

  const clearVerificationState = () => {
    setReniecVerified(false);
    setSunatBadge(null);
    setHistoryFound(false);
  };

  const handleDocumentTypeChange = (nextType: DocumentTypeOption) => {
    setDocumentType(nextType);
    clearVerificationState();
    setDocumentNumber((prev) => sanitizeDocNumber(nextType, prev));

    if (nextType === 'DNI' || nextType === 'RUC') {
      setCountryCode('PE');
      if (isForeignExempt) {
        setIsForeignExempt(false);
        setTaxMode('GRAVADA');
      }
    }
  };

  const handleDocumentNumberChange = (rawValue: string) => {
    setDocumentNumber(sanitizeDocNumber(documentType, rawValue));
    clearVerificationState();
  };

  const applyHistoryGuestContact = (g: any) => {
    if (!g) return;
    if (g.email) setEmail(g.email);
    if (g.phone) setPhone(g.phone);
  };

  const handleDocumentLookup = async () => {
    const clean = documentNumber.trim();
    if (!clean) {
      toast.error('Documento vacío', 'Ingresa el número de documento antes de consultar.');
      return;
    }

    if (documentType === 'DNI' && !/^\d{8}$/.test(clean)) {
      toast.error('DNI inválido', 'El DNI debe tener exactamente 8 dígitos numéricos.');
      return;
    }

    if (documentType === 'RUC' && !/^\d{11}$/.test(clean)) {
      toast.error('RUC inválido', 'El RUC debe tener exactamente 11 dígitos numéricos.');
      return;
    }

    setLookingUpDoc(true);
    clearVerificationState();
    try {
      if (documentType === 'DNI') {
        const [reniecRes, guestsRes] = await Promise.allSettled([
          apiClient.get<any>(`/sunat/dni/${encodeURIComponent(clean)}`),
          apiClient.get<any[]>(`/bookings/guests?search=${encodeURIComponent(clean)}`),
        ]);

        const guests = guestsRes.status === 'fulfilled' && Array.isArray(guestsRes.value) ? guestsRes.value : [];
        const matchedGuest = guests.find((item: any) => item?.document_number === clean) || guests[0];

        if (reniecRes.status === 'fulfilled' && reniecRes.value?.nombres) {
          const res = reniecRes.value;
          setFirstName(res.nombres || '');
          setPaternalLastName(res.apellidoPaterno || '');
          setMaternalLastName(res.apellidoMaterno || '');
          setReniecVerified(true);
          applyHistoryGuestContact(matchedGuest);
          toast.success(
            'DNI verificado en RENIEC',
            [res.nombres, res.apellidoPaterno, res.apellidoMaterno].filter(Boolean).join(' '),
          );
          return;
        }

        if (matchedGuest) {
          const split = splitLegacyLastName(matchedGuest.last_name);
          setFirstName(matchedGuest.first_name || '');
          setPaternalLastName(matchedGuest.paternal_last_name || matchedGuest.paternalLastName || split.paternal);
          setMaternalLastName(matchedGuest.maternal_last_name || matchedGuest.maternalLastName || split.maternal);
          applyHistoryGuestContact(matchedGuest);
          setHistoryFound(true);
          toast.success('Huésped encontrado en historial', `${matchedGuest.first_name || ''} ${matchedGuest.last_name || ''}`.trim());
          return;
        }

        const errMsg =
          reniecRes.status === 'rejected' ? reniecRes.reason?.message : 'Completa los datos del huésped manualmente.';
        toast.info('Sin coincidencia en RENIEC', errMsg || 'Completa los datos del huésped manualmente.');
        return;
      }

      if (documentType === 'RUC') {
        const [sunatRes, guestsRes] = await Promise.allSettled([
          apiClient.get<any>(`/sunat/ruc/${encodeURIComponent(clean)}`),
          apiClient.get<any[]>(`/bookings/guests?search=${encodeURIComponent(clean)}`),
        ]);

        const guests = guestsRes.status === 'fulfilled' && Array.isArray(guestsRes.value) ? guestsRes.value : [];
        const matchedGuest = guests.find((item: any) => item?.document_number === clean) || guests[0];

        if (sunatRes.status === 'fulfilled') {
          const res = sunatRes.value;
          const razon = res?.razonSocial || res?.nombre || res?.name || '';
          if (razon) {
            setCompanyName(razon);
            setTradeName(res?.tradeName || res?.nombreComercial || '');
            setAddress(res?.address || res?.direccion || '');
            setSunatBadge({
              estado: String(res?.estado || 'ACTIVO').toUpperCase(),
              condicion: String(res?.condicion || 'HABIDO').toUpperCase(),
            });
            applyHistoryGuestContact(matchedGuest);
            toast.success('RUC encontrado en SUNAT', razon);
            return;
          }
        }

        if (matchedGuest) {
          const company = matchedGuest.company_name || matchedGuest.companyName || matchedGuest.first_name || '';
          setCompanyName(company);
          setTradeName(
            matchedGuest.trade_name ||
              matchedGuest.tradeName ||
              (matchedGuest.last_name && matchedGuest.last_name !== '-' ? matchedGuest.last_name : ''),
          );
          setAddress(matchedGuest.address || '');
          applyHistoryGuestContact(matchedGuest);
          setHistoryFound(true);
          toast.success('Empresa encontrada en historial', company || clean);
          return;
        }

        const errMsg =
          sunatRes.status === 'rejected' ? sunatRes.reason?.message : 'Completa los datos de la empresa manualmente.';
        toast.info('Sin coincidencia en SUNAT', errMsg || 'Completa los datos de la empresa manualmente.');
        return;
      }

      // PASSPORT / CE: Search existing guests in tenant DB
      const guests = await apiClient.get<any[]>(`/bookings/guests?search=${encodeURIComponent(clean)}`).catch(() => []);
      if (Array.isArray(guests) && guests.length > 0) {
        const g = guests.find((item: any) => item?.document_number === clean) || guests[0];
        const split = splitLegacyLastName(g.last_name);
        setFirstName(g.first_name || '');
        setPaternalLastName(g.paternal_last_name || g.paternalLastName || split.paternal);
        setMaternalLastName(g.maternal_last_name || g.maternalLastName || split.maternal);
        applyHistoryGuestContact(g);
        if (g.nationality) {
          const matchedCountry = findCountryByAny(g.nationality);
          if (matchedCountry) {
            setCountryCode(matchedCountry.code);
          }
        }
        const exempt = Boolean(g.is_foreign_exempt);
        setIsForeignExempt(exempt);
        setTaxMode(exempt ? 'EXEMPT' : 'GRAVADA');
        setHistoryFound(true);
        toast.success('Huésped encontrado en historial', `${g.first_name || ''} ${g.last_name || ''}`.trim());
      } else {
        toast.info('Sin coincidencia', 'Completa los datos del huésped manualmente.');
      }
    } catch (err: any) {
      toast.info('Consulta sin resultado', err?.message || 'Completa los datos del huésped manualmente.');
    } finally {
      setLookingUpDoc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomTypeId) {
      toast.error('Categoría requerida', 'Selecciona una categoría de habitación.');
      return;
    }
    if (checkOutDate <= checkInDate) {
      toast.error('Fechas inválidas', 'La fecha de Check-Out debe ser posterior al Check-In.');
      return;
    }

    const isRuc = documentType === 'RUC';
    const composedLastName = [paternalLastName.trim(), maternalLastName.trim()].filter(Boolean).join(' ');
    const payloadFirstName = isRuc ? companyName.trim() : firstName.trim();
    const payloadLastName = isRuc
      ? tradeName.trim() || contactName.trim() || '-'
      : composedLastName;

    setSubmitting(true);
    try {
      await apiClient.post('/bookings', {
        roomTypeId,
        roomId: roomId || undefined,
        checkInDate,
        checkOutDate,
        adultCount: Number(adultCount) || 1,
        childCount: Number(childCount) || 0,
        source: 'WALK_IN',
        cancellationPolicyId: cancellationPolicyId || undefined,
        specialRequests: specialRequests.trim() || undefined,
        taxMode,
        isIgvExempt: taxMode === 'EXEMPT',
        guest: {
          documentType,
          documentNumber: documentNumber.trim(),
          firstName: payloadFirstName,
          lastName: payloadLastName,
          paternalLastName: isRuc ? undefined : paternalLastName.trim() || undefined,
          maternalLastName: isRuc ? undefined : maternalLastName.trim() || undefined,
          companyName: isRuc ? companyName.trim() || undefined : undefined,
          tradeName: isRuc ? tradeName.trim() || undefined : undefined,
          address: isRuc ? address.trim() || undefined : undefined,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          nationality: selectedCountry?.nationality || 'Peruana',
          isForeignExempt: isDniOrRuc ? false : isForeignExempt,
        },
      });
      const displayGuest = isRuc
        ? companyName.trim()
        : [firstName.trim(), composedLastName].filter(Boolean).join(' ');
      toast.success('Reserva creada', `Reserva registrada para ${displayGuest}.`);
      resetForm();
      onClose();
      onSuccess?.();
    } catch (err: any) {
      toast.error('No se pudo crear la reserva', err?.message || 'Verifica disponibilidad y datos.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Nueva Reserva / Walk-In"
      description="Registra al huésped, selecciona habitación y obtén cotización tributaria en vivo."
      maxWidth="2xl"
    >
      {loadingCatalog ? (
        <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
          <span>Cargando categorías y habitaciones disponibles...</span>
        </div>
      ) : roomTypes.length === 0 ? (
        <div className="p-6 text-center space-y-2 text-xs">
          <p className="font-bold text-foreground">No hay categorías de habitación configuradas</p>
          <p className="text-muted-foreground">
            Configura al menos una categoría y habitaciones físicas en el módulo de Habitaciones antes de crear reservas.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Guest Identity */}
          <div className="space-y-3 p-3.5 rounded-xl border border-border bg-muted/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  {documentType === 'RUC' ? (
                    <Building2 className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  {documentType === 'RUC' ? 'Datos de Empresa / Titular' : 'Datos del Huésped Titular'}
                </span>
                {reniecVerified && (
                  <Badge variant="success" className="text-[10px] px-2 py-0.5">
                    <CheckCircle2 className="w-3 h-3" />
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
                    className="text-[10px] px-2 py-0.5"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>SUNAT · {sunatBadge.estado} · {sunatBadge.condicion}</span>
                  </Badge>
                )}
                {historyFound && !reniecVerified && !sunatBadge && (
                  <Badge variant="info" className="text-[10px] px-2 py-0.5">
                    <span>Historial PMS</span>
                  </Badge>
                )}
              </div>
              <div className="flex flex-col items-end">
                <label
                  className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                    isDniOrRuc
                      ? 'text-muted-foreground opacity-70 cursor-not-allowed'
                      : 'text-amber-600 dark:text-amber-400 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isForeignExempt}
                    disabled={isDniOrRuc}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsForeignExempt(checked);
                      setTaxMode(checked ? 'EXEMPT' : 'GRAVADA');
                    }}
                  />
                  <span>Extranjero Exonerado IGV (D.L. 919)</span>
                </label>
                {isDniOrRuc && (
                  <span className="text-[10px] text-muted-foreground">
                    Solo Pasaporte o CE (D.L. 919)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label className="font-semibold text-muted-foreground block mb-1">Tipo Doc *</label>
                <select
                  value={documentType}
                  onChange={(e) => handleDocumentTypeChange(e.target.value as DocumentTypeOption)}
                  className="w-full h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs"
                >
                  <option value="DNI">DNI</option>
                  <option value="RUC">RUC</option>
                  <option value="PASSPORT">Pasaporte</option>
                  <option value="CE">Carné Ext.</option>
                </select>
              </div>
              <div className="sm:col-span-5">
                <label className="font-semibold text-muted-foreground block mb-1">N° Documento *</label>
                <Input
                  required
                  maxLength={
                    documentType === 'DNI'
                      ? 8
                      : documentType === 'RUC'
                        ? 11
                        : documentType === 'CE'
                          ? 12
                          : 20
                  }
                  inputMode={isDniOrRuc ? 'numeric' : 'text'}
                  placeholder={
                    documentType === 'DNI'
                      ? 'ej. 72107732'
                      : documentType === 'RUC'
                        ? 'ej. 20505670443'
                        : documentType === 'CE'
                          ? 'ej. 001234567'
                          : 'ej. A1234567'
                  }
                  value={documentNumber}
                  onChange={(e) => handleDocumentNumberChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && documentType === 'DNI' && documentNumber.trim().length === 8) {
                      e.preventDefault();
                      void handleDocumentLookup();
                    }
                  }}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-4 flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDocumentLookup()}
                  disabled={lookingUpDoc}
                  className="w-full h-9 text-xs gap-1.5"
                >
                  {lookingUpDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>
                    {documentType === 'DNI'
                      ? 'Consultar RENIEC'
                      : documentType === 'RUC'
                        ? 'Consultar SUNAT'
                        : 'Buscar Historial'}
                  </span>
                </Button>
              </div>
            </div>

            {documentType === 'RUC' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Razón Social *</label>
                    <Input
                      required
                      placeholder="ej. INCA HOTELS SAC"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Nombre Comercial</label>
                    <Input
                      placeholder="ej. Inca Hotels Peru"
                      value={tradeName}
                      onChange={(e) => setTradeName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Dirección Fiscal</label>
                    <Input
                      placeholder="ej. Av. El Sol 450, Cusco"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Huésped / Contacto</label>
                    <Input
                      placeholder="Opcional: nombre del representante o huésped"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Nombres *</label>
                  <Input
                    required
                    placeholder="ej. Carlos Alberto"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">
                    {documentType === 'DNI' ? 'Apellido Paterno *' : 'Apellido Paterno / Apellido 1 *'}
                  </label>
                  <Input
                    required
                    placeholder="ej. Mendoza"
                    value={paternalLastName}
                    onChange={(e) => setPaternalLastName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">
                    {documentType === 'DNI' ? 'Apellido Materno *' : 'Apellido Materno / Apellido 2 (opcional)'}
                  </label>
                  <Input
                    required={documentType === 'DNI'}
                    placeholder={documentType === 'DNI' ? 'ej. Quispe' : 'Opcional'}
                    value={maternalLastName}
                    onChange={(e) => setMaternalLastName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Email (opcional)</label>
                <Input
                  type="email"
                  placeholder="huesped@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Teléfono (opcional)</label>
                <Input
                  placeholder="+51 999 888 777"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">País / Nacionalidad</label>
                <SearchableSelect
                  value={countryCode}
                  onChange={(val) => setCountryCode(val)}
                  options={countryOptions}
                  placeholder="Seleccionar país..."
                  searchPlaceholder="Buscar país o gentilicio..."
                  emptyMessage="País no encontrado"
                  clearable={false}
                />
                <div className="mt-1 text-[11px] text-muted-foreground">
                  Nacionalidad:{' '}
                  <span className="font-semibold text-foreground">
                    {selectedCountry?.nationality || 'Peruana'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Room & Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Categoría de Habitación *</label>
              <select
                required
                value={roomTypeId}
                onChange={(e) => {
                  setRoomTypeId(e.target.value);
                  setRoomId('');
                }}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
              >
                {roomTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} — {currency} {t.base_price.toFixed(2)}/noche
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-muted-foreground mb-1 flex items-center justify-between gap-2">
                <span>Habitación Física (opcional)</span>
                <span className="text-[10px] font-normal text-muted-foreground">
                  {loadingAvailableRooms
                    ? 'Verificando...'
                    : `${availableRooms.length} disponible(s)`}
                </span>
              </label>
              <select
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                disabled={loadingAvailableRooms}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs disabled:opacity-70"
              >
                {availableRooms.length === 0 ? (
                  <option value="">
                    {loadingAvailableRooms
                      ? 'Verificando...'
                      : 'Sin habitaciones disponibles para estas fechas'}
                  </option>
                ) : (
                  <>
                    <option value="">Asignación automática disponible</option>
                    {availableRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        Hab. {r.room_number} · Piso {r.floor}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label className="font-semibold text-muted-foreground block mb-1">Check-In *</label>
              <Input
                type="date"
                required
                value={checkInDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setCheckInDate(next);
                  if (next && (!checkOutDate || next >= checkOutDate)) {
                    setCheckOutDate(addDaysIso(next, 1));
                  }
                }}
                className="h-9 text-xs font-mono px-2.5 pr-2 dark:[color-scheme:dark]"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="font-semibold text-muted-foreground block mb-1">Check-Out *</label>
              <Input
                type="date"
                required
                min={addDaysIso(checkInDate, 1)}
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                className="h-9 text-xs font-mono px-2.5 pr-2 dark:[color-scheme:dark]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-muted-foreground block mb-1">Adultos</label>
              <Input
                type="number"
                min={1}
                value={adultCount}
                onChange={(e) => setAdultCount(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-muted-foreground block mb-1">Niños</label>
              <Input
                type="number"
                min={0}
                value={childCount}
                onChange={(e) => setChildCount(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          {/* Cancellation Policy */}
          <div>
            <label className="font-semibold text-muted-foreground block mb-1">
              Política de Cancelación
            </label>
            <select
              value={cancellationPolicyId}
              onChange={(e) => setCancellationPolicyId(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs"
            >
              <option value="">Sin política asignada (Cancelación gratuita)</option>
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.days_before_checkin}d antes · {p.penalty_percentage}% penalidad)
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground mt-1">
              {selectedPolicy
                ? `Gratuita hasta ${selectedPolicy.days_before_checkin} día(s) antes · Penalidad ${selectedPolicy.penalty_percentage}%${
                    selectedPolicy.description ? ` · ${selectedPolicy.description}` : ''
                  }`
                : policies.length === 0
                  ? 'No hay políticas activas configuradas; la reserva permitirá cancelación sin penalidad.'
                  : 'Sin política asignada; cancelación gratuita sin penalidad automática.'}
            </p>
          </div>

          {/* Live Quote Banner */}
          <div className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-amber-500 shrink-0" />
                <div className="font-bold text-foreground flex items-center gap-1.5">
                  <span>Cotización Automática en Vivo</span>
                  {quoting && <Loader2 className="w-3 h-3 animate-spin text-amber-500" />}
                </div>
              </div>
              <div
                role="group"
                aria-label="Modo tributario de cotización"
                className="inline-flex rounded-lg border border-border bg-background p-0.5 self-start sm:self-auto"
              >
                <button
                  type="button"
                  onClick={() => {
                    setTaxMode('GRAVADA');
                    if (isForeignExempt) setIsForeignExempt(false);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    taxMode === 'GRAVADA'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Con IGV (Gravada 18%)
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('EXEMPT')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    taxMode === 'EXEMPT'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Sin IGV
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground block">
                  {quote
                    ? quote.taxMode === 'EXEMPT'
                      ? `${quote.nights} noche(s) · Base Imponible ${currency} ${quote.subtotal.toFixed(2)} · Sin IGV (0%)`
                      : `${quote.nights} noche(s) · Base Imponible ${currency} ${quote.subtotal.toFixed(2)} + IGV 18%: ${currency} ${quote.igv.toFixed(2)}`
                    : 'Selecciona categoría y fechas válidas para cotizar.'}
                </span>
                {quote && quote.appliedSeasons.length > 0 && (
                  <span className="text-[10px] text-muted-foreground/90 block">
                    Temporada aplicada: {quote.appliedSeasons.join(', ')}
                  </span>
                )}
              </div>
              {quote && (
                <div className="text-right shrink-0">
                  <Badge variant="gold" className="font-mono text-xs px-2.5 py-1">
                    Total: {currency} {quote.total.toFixed(2)}
                  </Badge>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{submitting ? 'Registrando...' : 'Crear Reserva'}</span>
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
