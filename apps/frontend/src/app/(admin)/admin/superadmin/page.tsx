'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Card, CardContent } from '../../../../components/ui/card';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Badge } from '../../../../components/ui/badge';
import { Modal } from '../../../../components/ui/modal';
import { useToast } from '../../../../components/ui/toast';
import { apiClient } from '../../../../lib/api-client';
import {
  isValidPeruvianRuc,
  suggestTradeNameFromRazonSocial,
  getSunatStatusTone,
  lookupSunatRuc,
  reverseGeocodeCoords,
  requestBrowserGpsCoords,
} from '../../../../lib/sunat-geo';
import {
  CurrencyCatalogItem,
  FALLBACK_CURRENCY_CATALOG,
  getCurrencySymbol,
} from '../../../../lib/utils';
import {
  MultiCurrencySelector,
  computeSuggestedRate,
} from '../../../../components/currencies/multi-currency-selector';
import { UbigeoCascadeSelector } from '../../../../components/geo/ubigeo-cascade-selector';
import {
  Server,
  Plus,
  ShieldCheck,
  Database,
  Building2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Hotel,
  Globe2,
  Search,
  Activity,
  CreditCard,
  Briefcase,
  Users,
  Coins,
  Star,
  Pencil,
  Trash2,
  Container,
  AlertTriangle,
  MapPin,
  Phone,
  Mail,
  ChevronDown,
  ChevronUp,
  UserPlus,
  LayoutDashboard,
  LocateFixed,
  Loader2,
  ShieldAlert,
  KeyRound,
  Eye,
  EyeOff,
  UserCog,
  Wand2,
} from 'lucide-react';

interface DatabaseInfo {
  dbName: string;
  dbHost: string;
  dbPort: number;
  containerName?: string | null;
  status: string;
  lastHealthCheck?: string;
}

interface CompanyContainerInfo {
  name: string | null;
  id?: string | null;
  volume?: string | null;
  host?: string | null;
  port?: number | null;
  status: string;
  liveState?: string;
  isDedicated: boolean;
}

interface HotelCurrencyDetail {
  code: string;
  name?: string;
  symbol?: string;
  isDefault: boolean;
  exchangeRate: number;
  useOfficialRate?: boolean;
  isActive?: boolean;
}

interface HotelInfo {
  id: string;
  code: string;
  name: string;
  tradeName?: string;
  city: string;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  address?: string | null;
  ubigeo?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  ruc?: string;
  timezone?: string;
  roomsCount?: number;
  currency: string;
  defaultCurrency?: string;
  supportedCurrencies?: string[];
  currencies?: HotelCurrencyDetail[];
  status: string;
  database: DatabaseInfo | null;
  portalUrl?: string;
  adminUrl?: string;
  loginUrl?: string;
  frontendUrl?: string;
}

interface SubscriptionInfo {
  id?: string;
  planName: string;
  maxHotels?: number;
  maxRoomsPerHotel?: number;
  price?: number;
  status: string;
  autoRenew?: boolean;
  startDate?: string;
  endDate?: string;
}

interface CompanyAdminInfo {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: 'COMPANY_SUPERADMIN' | 'COMPANY_ADMIN' | string;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
}

interface CompanyInfo {
  id: string;
  ruc: string;
  razonSocial: string;
  tradeName?: string | null;
  legalName?: string | null;
  country?: string | null;
  department?: string | null;
  province?: string | null;
  district?: string | null;
  address?: string | null;
  postalCode?: string | null;
  ubigeo?: string | null;
  sunatStatus?: string | null;
  sunatCondition?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  sunatVerifiedAt?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  isActive: boolean;
  createdAt?: string;
  container?: CompanyContainerInfo | null;
  companyAdmins?: CompanyAdminInfo[];
  subscriptions?: SubscriptionInfo[];
  subscription?: SubscriptionInfo;
  hotelsCount?: number;
  hotels: HotelInfo[];
}

export default function SuperAdminPage() {
  const { toast } = useToast();
  const [companies, setCompanies] = useState<CompanyInfo[]>([]);
  const [currencyCatalog, setCurrencyCatalog] = useState<CurrencyCatalogItem[]>(FALLBACK_CURRENCY_CATALOG);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State for New Company / Hotel
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState<'EXISTING_COMPANY' | 'NEW_COMPANY'>('NEW_COMPANY');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyTradeName, setNewCompanyTradeName] = useState('');
  const [newCompanyRuc, setNewCompanyRuc] = useState('');
  const [newCompanyCountry, setNewCompanyCountry] = useState('Perú');
  const [newCompanyDepartment, setNewCompanyDepartment] = useState('');
  const [newCompanyProvince, setNewCompanyProvince] = useState('');
  const [newCompanyDistrict, setNewCompanyDistrict] = useState('');
  const [newCompanyAddress, setNewCompanyAddress] = useState('');
  const [newCompanyPostalCode, setNewCompanyPostalCode] = useState('');
  const [newCompanyUbigeo, setNewCompanyUbigeo] = useState('');
  const [newCompanySunatStatus, setNewCompanySunatStatus] = useState('');
  const [newCompanySunatCondition, setNewCompanySunatCondition] = useState('');
  const [newCompanyLatitude, setNewCompanyLatitude] = useState<number | null>(null);
  const [newCompanyLongitude, setNewCompanyLongitude] = useState<number | null>(null);
  const [newCompanySunatVerifiedAt, setNewCompanySunatVerifiedAt] = useState<string | null>(null);
  const [newCompanySunatSource, setNewCompanySunatSource] = useState<string | null>(null);
  const [newCompanyGpsSource, setNewCompanyGpsSource] = useState<string | null>(null);
  const [newCompanyEmail, setNewCompanyEmail] = useState('');
  const [newCompanyPhone, setNewCompanyPhone] = useState('');
  const [newCompanyWebsite, setNewCompanyWebsite] = useState('');
  const [newCompanyContactName, setNewCompanyContactName] = useState('');
  const [newCompanyContactPhone, setNewCompanyContactPhone] = useState('');
  // Section 4: Independent Company SuperAdmin during provisioning
  const [companyAdminName, setCompanyAdminName] = useState('');
  const [companyAdminEmail, setCompanyAdminEmail] = useState('');
  const [companyAdminPassword, setCompanyAdminPassword] = useState('');
  const [companyAdminPhone, setCompanyAdminPhone] = useState('');
  const [showCompanyAdminPassword, setShowCompanyAdminPassword] = useState(false);

  // Modal State for Managing Independent Company SuperAdmins (/hotels/central/companies/:id/admins)
  const [managingAdminsCompany, setManagingAdminsCompany] = useState<CompanyInfo | null>(null);
  const [companyAdminsList, setCompanyAdminsList] = useState<CompanyAdminInfo[]>([]);
  const [loadingCompanyAdmins, setLoadingCompanyAdmins] = useState(false);
  const [savingCompanyAdmin, setSavingCompanyAdmin] = useState(false);
  const [editingCompanyAdminId, setEditingCompanyAdminId] = useState<string | null>(null);
  const [companyAdminForm, setCompanyAdminForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'COMPANY_SUPERADMIN' as 'COMPANY_SUPERADMIN' | 'COMPANY_ADMIN',
    password: '',
    isActive: true,
  });
  const [showModalAdminPassword, setShowModalAdminPassword] = useState(false);

  const [newHotelName, setNewHotelName] = useState('');
  const [newHotelCode, setNewHotelCode] = useState('');
  const [newHotelCity, setNewHotelCity] = useState('');
  const [newHotelDepartment, setNewHotelDepartment] = useState('');
  const [newHotelProvince, setNewHotelProvince] = useState('');
  const [newHotelDistrict, setNewHotelDistrict] = useState('');
  const [newHotelAddress, setNewHotelAddress] = useState('');
  const [newHotelPostalCode, setNewHotelPostalCode] = useState('');
  const [newHotelUbigeo, setNewHotelUbigeo] = useState('');
  const [newHotelLatitude, setNewHotelLatitude] = useState<number | null>(null);
  const [newHotelLongitude, setNewHotelLongitude] = useState<number | null>(null);
  const [newHotelGpsSource, setNewHotelGpsSource] = useState<string | null>(null);
  const [newHotelPhone, setNewHotelPhone] = useState('');
  const [newHotelEmail, setNewHotelEmail] = useState('');

  // SUNAT RUC lookup & GPS state
  const [isLookingUpNewRuc, setIsLookingUpNewRuc] = useState(false);
  const [isLookingUpEditRuc, setIsLookingUpEditRuc] = useState(false);
  const lastQueriedNewRucRef = useRef<string>('');
  const lastQueriedEditRucRef = useRef<string>('');
  const newRucReqSeqRef = useRef<number>(0);
  const editRucReqSeqRef = useRef<number>(0);
  const [gpsLoadingTarget, setGpsLoadingTarget] = useState<
    null | 'NEW_COMPANY' | 'NEW_HOTEL' | 'EDIT_COMPANY' | 'EDIT_HOTEL'
  >(null);
  const [showInitialAdmin, setShowInitialAdmin] = useState(false);
  const [initialAdminName, setInitialAdminName] = useState('');
  const [initialAdminEmail, setInitialAdminEmail] = useState('');
  const [initialAdminPassword, setInitialAdminPassword] = useState('');
  const [newHotelDefaultCurrency, setNewHotelDefaultCurrency] = useState<string>('PEN');
  const [newHotelSupportedCurrencies, setNewHotelSupportedCurrencies] = useState<string[]>(['PEN', 'USD']);
  const [newHotelExchangeRates, setNewHotelExchangeRates] = useState<Record<string, number>>({ USD: 3.75 });
  const [newHotelUseOfficialRates, setNewHotelUseOfficialRates] = useState<Record<string, boolean>>({ USD: true });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modal State for Editing Hotel Currencies (PATCH /hotels/:id/currencies)
  const [editingCurrencyHotel, setEditingCurrencyHotel] = useState<HotelInfo | null>(null);
  const [editDefaultCurrency, setEditDefaultCurrency] = useState<string>('PEN');
  const [editSupportedCurrencies, setEditSupportedCurrencies] = useState<string[]>(['PEN']);
  const [editExchangeRates, setEditExchangeRates] = useState<Record<string, number>>({});
  const [editUseOfficialRates, setEditUseOfficialRates] = useState<Record<string, boolean>>({});
  const [isSavingCurrencies, setIsSavingCurrencies] = useState(false);
  const [isSyncingRates, setIsSyncingRates] = useState(false);

  // State for Dedicated Container Provisioning, Company CRUD & Hotel CRUD
  const [isolatingCompanyId, setIsolatingCompanyId] = useState<string | null>(null);

  const [editingCompany, setEditingCompany] = useState<CompanyInfo | null>(null);
  const [editCompanyForm, setEditCompanyForm] = useState({
    razonSocial: '',
    tradeName: '',
    legalName: '',
    ruc: '',
    country: 'Perú',
    department: '',
    province: '',
    district: '',
    address: '',
    postalCode: '',
    ubigeo: '',
    sunatStatus: '',
    sunatCondition: '',
    latitude: null as number | null,
    longitude: null as number | null,
    sunatVerifiedAt: null as string | null,
    sunatSource: null as string | null,
    gpsSource: null as string | null,
    phone: '',
    email: '',
    website: '',
    contactName: '',
    contactPhone: '',
    isActive: true,
  });
  const [isSavingCompany, setIsSavingCompany] = useState(false);

  const [deletingCompany, setDeletingCompany] = useState<CompanyInfo | null>(null);
  const [isDeletingCompany, setIsDeletingCompany] = useState(false);

  const [editingHotel, setEditingHotel] = useState<HotelInfo | null>(null);
  const [editHotelForm, setEditHotelForm] = useState({
    name: '',
    tradeName: '',
    code: '',
    city: '',
    department: '',
    province: '',
    district: '',
    address: '',
    postalCode: '',
    ubigeo: '',
    latitude: null as number | null,
    longitude: null as number | null,
    gpsSource: null as string | null,
    phone: '',
    email: '',
    website: '',
    ruc: '',
    timezone: 'America/Lima',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED',
    roomsCount: 20,
  });
  const [isSavingHotel, setIsSavingHotel] = useState(false);

  const [deletingHotel, setDeletingHotel] = useState<{ hotel: HotelInfo; company: CompanyInfo } | null>(null);
  const [isDeletingHotel, setIsDeletingHotel] = useState(false);

  const normalizeCatalog = (list: CurrencyCatalogItem[]): CurrencyCatalogItem[] =>
    list.map((c) => ({
      ...c,
      exchangeRateToPen: Number(c.exchangeRateToPen ?? 1),
      buyRateToPen: c.buyRateToPen != null ? Number(c.buyRateToPen) : null,
      sellRateToPen: c.sellRateToPen != null ? Number(c.sellRateToPen) : null,
    }));

  const fetchCurrenciesCatalog = async () => {
    try {
      const data = await apiClient.get<CurrencyCatalogItem[]>('/currencies');
      if (Array.isArray(data) && data.length > 0) {
        setCurrencyCatalog(normalizeCatalog(data));
      }
    } catch {
      // Keep fallback catalog silently
    }
  };

  const handleSyncOfficialRates = async () => {
    setIsSyncingRates(true);
    try {
      const res = await apiClient.post<{
        syncedAt?: string;
        sources?: string[];
        updatedCount?: number;
        currencies?: CurrencyCatalogItem[];
        errors?: string[];
      }>('/currencies/sync', {});

      const freshCatalog =
        Array.isArray(res?.currencies) && res.currencies.length > 0
          ? normalizeCatalog(res.currencies)
          : currencyCatalog;

      setCurrencyCatalog(freshCatalog);

      // Update any Auto rates in open creation/edit modals
      setNewHotelExchangeRates((prev) => {
        const next = { ...prev };
        for (const code of newHotelSupportedCurrencies) {
          if (code !== newHotelDefaultCurrency && newHotelUseOfficialRates[code] !== false) {
            next[code] = computeSuggestedRate(freshCatalog, code, newHotelDefaultCurrency);
          }
        }
        return next;
      });

      if (editingCurrencyHotel) {
        setEditExchangeRates((prev) => {
          const next = { ...prev };
          for (const code of editSupportedCurrencies) {
            if (code !== editDefaultCurrency && editUseOfficialRates[code] !== false) {
              next[code] = computeSuggestedRate(freshCatalog, code, editDefaultCurrency);
            }
          }
          return next;
        });
      }

      const usd = freshCatalog.find((c) => c.code === 'USD');
      toast.success(
        'Tipos de Cambio Sincronizados',
        usd
          ? `TC Oficial actualizado (${usd.rateSource || 'SUNAT'}): 1 USD = S/ ${Number(usd.exchangeRateToPen).toFixed(3)} · ${res?.updatedCount ?? freshCatalog.length} monedas.`
          : 'Catálogo de monedas oficiales sincronizado exitosamente.',
      );
      await fetchCompanies();
    } catch (err: any) {
      toast.error(
        'Error al sincronizar TC',
        err?.message || 'No se pudo consultar el servicio oficial de tipos de cambio.',
      );
    } finally {
      setIsSyncingRates(false);
    }
  };

  const fetchCompanies = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<CompanyInfo[]>('/hotels/central/companies');
      if (Array.isArray(data)) {
        setCompanies(data);
        if (data.length > 0) {
          if (!selectedCompanyId && data[0]?.id) {
            setSelectedCompanyId(data[0].id);
          }
        } else {
          setMode('NEW_COMPANY');
        }
        return;
      }
      setCompanies([]);
      setMode('NEW_COMPANY');
    } catch (err: any) {
      console.warn('Could not fetch companies from Control Plane:', err?.message || err);
      setCompanies([]);
      setMode('NEW_COMPANY');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies();
    fetchCurrenciesCatalog();
  }, []);

  const openProvisionModal = () => {
    setMode(companies.length > 0 ? 'EXISTING_COMPANY' : 'NEW_COMPANY');
    setIsModalOpen(true);
  };

  const openProvisionModalForCompany = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setMode('EXISTING_COMPANY');
    setIsModalOpen(true);
  };

  const handleProvisionCompanyContainer = async (company: CompanyInfo) => {
    setIsolatingCompanyId(company.id);
    try {
      const res = await apiClient.post<{
        container?: { name?: string; port?: number; status?: string };
      }>(`/hotels/central/companies/${company.id}/provision-container`, {});
      toast.success(
        'Contenedor Dedicado Aprovisionado',
        `${company.razonSocial} ahora opera en su propio contenedor PostgreSQL 16 (${res?.container?.name || `pms_company_pg_${company.ruc}`} · Puerto ${res?.container?.port || '5440+'}).`,
      );
      await fetchCompanies();
    } catch (err: any) {
      toast.error(
        'Error al Aislar Contenedor',
        err?.message || 'No fue posible aprovisionar el contenedor Docker dedicado.',
      );
    } finally {
      setIsolatingCompanyId(null);
    }
  };

  const handleLookupNewCompanyRuc = async (rucOverride?: string, isAuto = false) => {
    const clean = (rucOverride ?? newCompanyRuc).replace(/\D/g, '');
    if (clean.length !== 11) {
      if (!isAuto) {
        toast.error('RUC Incompleto', 'Ingrese exactamente 11 dígitos numéricos para consultar SUNAT.');
      }
      return;
    }
    if (!isValidPeruvianRuc(clean)) {
      if (!isAuto) {
        toast.error('RUC Inválido', 'El RUC no cumple con el prefijo o dígito verificador Módulo 11 de SUNAT.');
      }
      return;
    }
    if (isAuto && lastQueriedNewRucRef.current === clean) {
      return;
    }

    const reqSeq = ++newRucReqSeqRef.current;
    lastQueriedNewRucRef.current = clean;
    setIsLookingUpNewRuc(true);
    try {
      const data = await lookupSunatRuc(clean);
      // Discard out-of-order stale response if user changed RUC while request was in flight
      if (reqSeq !== newRucReqSeqRef.current) return;

      const resolvedRazonSocial = data.razonSocial || '';
      const resolvedTradeName =
        data.tradeName?.trim() || suggestTradeNameFromRazonSocial(resolvedRazonSocial);

      // Unconditionally overwrite all SUNAT fields so zero residual data from a previous RUC survives
      setNewCompanyName(resolvedRazonSocial);
      setNewCompanyTradeName(resolvedTradeName);
      setNewCompanyCountry(data.country || 'Perú');
      setNewCompanyDepartment(data.department || '');
      setNewCompanyProvince(data.province || '');
      setNewCompanyDistrict(data.district || '');
      setNewCompanyAddress(data.address || '');
      setNewCompanyUbigeo(data.ubigeo || '');
      setNewCompanyPostalCode(data.postalCode || '');
      setNewCompanyLatitude(data.latitude != null ? Number(data.latitude) : null);
      setNewCompanyLongitude(data.longitude != null ? Number(data.longitude) : null);
      setNewCompanyGpsSource(null);
      setNewCompanySunatStatus(data.estado || '');
      setNewCompanySunatCondition(data.condicion || '');
      setNewCompanySunatVerifiedAt(data.verifiedAt || new Date().toISOString());
      setNewCompanySunatSource(data.source || 'SUNAT');

      toast.success(
        'RUC Verificado en SUNAT',
        `${resolvedRazonSocial} · ${data.estado || 'VERIFICADO'}${data.condicion ? ` · ${data.condicion}` : ''}`,
      );
    } catch (err: any) {
      if (reqSeq !== newRucReqSeqRef.current) return;
      lastQueriedNewRucRef.current = '';
      toast.error(
        'Consulta SUNAT sin resultados',
        err?.message || 'No se pudo obtener información del RUC. Puedes completar los datos manualmente.',
      );
    } finally {
      if (reqSeq === newRucReqSeqRef.current) {
        setIsLookingUpNewRuc(false);
      }
    }
  };

  const handleNewCompanyRucChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 11);
    setNewCompanyRuc(clean);

    const prevQueried = lastQueriedNewRucRef.current;
    if (clean !== prevQueried) {
      // Immediately clear previous SUNAT verification badges
      setNewCompanySunatStatus('');
      setNewCompanySunatCondition('');
      setNewCompanySunatVerifiedAt(null);
      setNewCompanySunatSource(null);

      // If user backspaced/shortened a previously verified RUC, clear all auto-filled fields too
      if (clean.length < 11) {
        newRucReqSeqRef.current += 1;
        setIsLookingUpNewRuc(false);
        if (prevQueried) {
          lastQueriedNewRucRef.current = '';
          setNewCompanyName('');
          setNewCompanyTradeName('');
          setNewCompanyDepartment('');
          setNewCompanyProvince('');
          setNewCompanyDistrict('');
          setNewCompanyAddress('');
          setNewCompanyUbigeo('');
          setNewCompanyPostalCode('');
          setNewCompanyLatitude(null);
          setNewCompanyLongitude(null);
          setNewCompanyGpsSource(null);
        }
        return;
      }
    }

    if (clean.length === 11 && isValidPeruvianRuc(clean) && clean !== lastQueriedNewRucRef.current) {
      void handleLookupNewCompanyRuc(clean, true);
    }
  };

  const handleLookupEditCompanyRuc = async (rucOverride?: string, isAuto = false) => {
    const clean = (rucOverride ?? editCompanyForm.ruc).replace(/\D/g, '');
    if (clean.length !== 11) {
      if (!isAuto) {
        toast.error('RUC Incompleto', 'Ingrese exactamente 11 dígitos numéricos para consultar SUNAT.');
      }
      return;
    }
    if (!isValidPeruvianRuc(clean)) {
      if (!isAuto) {
        toast.error('RUC Inválido', 'El RUC no cumple con el prefijo o dígito verificador Módulo 11 de SUNAT.');
      }
      return;
    }
    if (isAuto && lastQueriedEditRucRef.current === clean) {
      return;
    }

    const reqSeq = ++editRucReqSeqRef.current;
    lastQueriedEditRucRef.current = clean;
    setIsLookingUpEditRuc(true);
    try {
      const data = await lookupSunatRuc(clean);
      if (reqSeq !== editRucReqSeqRef.current) return;

      const resolvedRazonSocial = data.razonSocial || '';
      const resolvedTradeName =
        data.tradeName?.trim() || suggestTradeNameFromRazonSocial(resolvedRazonSocial);

      // Unconditionally overwrite all SUNAT fields so zero residual data from a previous RUC survives
      setEditCompanyForm((prev) => ({
        ...prev,
        razonSocial: resolvedRazonSocial,
        legalName: resolvedRazonSocial,
        tradeName: resolvedTradeName,
        country: data.country || 'Perú',
        department: data.department || '',
        province: data.province || '',
        district: data.district || '',
        address: data.address || '',
        ubigeo: data.ubigeo || '',
        postalCode: data.postalCode || '',
        latitude: data.latitude != null ? Number(data.latitude) : null,
        longitude: data.longitude != null ? Number(data.longitude) : null,
        gpsSource: null,
        sunatStatus: data.estado || '',
        sunatCondition: data.condicion || '',
        sunatVerifiedAt: data.verifiedAt || new Date().toISOString(),
        sunatSource: data.source || 'SUNAT',
      }));
      toast.success(
        'RUC Verificado en SUNAT',
        `${resolvedRazonSocial} · ${data.estado || 'VERIFICADO'}${data.condicion ? ` · ${data.condicion}` : ''}`,
      );
    } catch (err: any) {
      if (reqSeq !== editRucReqSeqRef.current) return;
      lastQueriedEditRucRef.current = '';
      toast.error(
        'Consulta SUNAT sin resultados',
        err?.message || 'No se pudo consultar SUNAT para este RUC.',
      );
    } finally {
      if (reqSeq === editRucReqSeqRef.current) {
        setIsLookingUpEditRuc(false);
      }
    }
  };

  const handleEditCompanyRucChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 11);
    const prevQueried = lastQueriedEditRucRef.current;
    const rucDiverged = clean !== prevQueried;

    setEditCompanyForm((prev) => ({
      ...prev,
      ruc: clean,
      ...(rucDiverged
        ? { sunatStatus: '', sunatCondition: '', sunatVerifiedAt: null, sunatSource: null }
        : {}),
    }));

    if (clean.length < 11) {
      editRucReqSeqRef.current += 1;
      setIsLookingUpEditRuc(false);
      if (prevQueried && rucDiverged) {
        lastQueriedEditRucRef.current = '';
      }
      return;
    }

    if (clean.length === 11 && isValidPeruvianRuc(clean) && clean !== lastQueriedEditRucRef.current) {
      void handleLookupEditCompanyRuc(clean, true);
    }
  };

  const handleCaptureGps = async (target: 'NEW_COMPANY' | 'NEW_HOTEL' | 'EDIT_COMPANY' | 'EDIT_HOTEL') => {
    setGpsLoadingTarget(target);
    try {
      const coords = await requestBrowserGpsCoords();
      const geo = await reverseGeocodeCoords(coords.latitude, coords.longitude);
      const lat = geo.latitude ?? coords.latitude;
      const lon = geo.longitude ?? coords.longitude;
      const src = geo.source || 'GPS';

      if (target === 'NEW_COMPANY') {
        if (geo.postalCode) setNewCompanyPostalCode(geo.postalCode);
        setNewCompanyLatitude(lat);
        setNewCompanyLongitude(lon);
        setNewCompanyGpsSource(src);
        if (!newCompanyCountry.trim() && geo.country) setNewCompanyCountry(geo.country);
        if (!newCompanyDepartment.trim() && geo.department) setNewCompanyDepartment(geo.department);
        if (!newCompanyProvince.trim() && geo.province) setNewCompanyProvince(geo.province);
        if (!newCompanyDistrict.trim() && geo.district) setNewCompanyDistrict(geo.district);
        if (!newCompanyAddress.trim() && geo.address) setNewCompanyAddress(geo.address);
      } else if (target === 'NEW_HOTEL') {
        if (geo.postalCode) setNewHotelPostalCode(geo.postalCode);
        setNewHotelLatitude(lat);
        setNewHotelLongitude(lon);
        setNewHotelGpsSource(src);
        if (!newHotelCity.trim() && (geo.district || geo.province || geo.department)) {
          setNewHotelCity(geo.district || geo.province || geo.department || '');
        }
        if (!newHotelDepartment.trim() && geo.department) setNewHotelDepartment(geo.department);
        if (!newHotelProvince.trim() && geo.province) setNewHotelProvince(geo.province);
        if (!newHotelDistrict.trim() && geo.district) setNewHotelDistrict(geo.district);
        if (!newHotelAddress.trim() && geo.address) setNewHotelAddress(geo.address);
      } else if (target === 'EDIT_COMPANY') {
        setEditCompanyForm((prev) => ({
          ...prev,
          postalCode: geo.postalCode || prev.postalCode,
          latitude: lat,
          longitude: lon,
          gpsSource: src,
          country: prev.country.trim() ? prev.country : geo.country || 'Perú',
          department: prev.department.trim() ? prev.department : geo.department || '',
          province: prev.province.trim() ? prev.province : geo.province || '',
          district: prev.district.trim() ? prev.district : geo.district || '',
          address: prev.address.trim() ? prev.address : geo.address || '',
        }));
      } else if (target === 'EDIT_HOTEL') {
        setEditHotelForm((prev) => ({
          ...prev,
          postalCode: geo.postalCode || prev.postalCode,
          latitude: lat,
          longitude: lon,
          gpsSource: src,
          city: prev.city.trim() ? prev.city : geo.district || geo.province || geo.department || '',
          department: prev.department.trim() ? prev.department : geo.department || '',
          province: prev.province.trim() ? prev.province : geo.province || '',
          district: prev.district.trim() ? prev.district : geo.district || '',
          address: prev.address.trim() ? prev.address : geo.address || '',
        }));
      }

      toast.success(
        'Ubicación GPS Capturada',
        geo.postalCode
          ? `Código Postal ${geo.postalCode} importado (${[geo.district, geo.department].filter(Boolean).join(', ') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`}).`
          : `Coordenadas ${lat.toFixed(4)}, ${lon.toFixed(4)} registradas (${src}).`,
      );
    } catch (err: any) {
      toast.error(
        'No se pudo obtener GPS',
        err?.message || 'Verifica los permisos de ubicación de tu navegador.',
      );
    } finally {
      setGpsLoadingTarget(null);
    }
  };

  const openEditCompanyModal = (company: CompanyInfo) => {
    setEditingCompany(company);
    lastQueriedEditRucRef.current = company.ruc || '';
    setEditCompanyForm({
      razonSocial: company.razonSocial || '',
      tradeName: company.tradeName || '',
      legalName: company.legalName || company.razonSocial || '',
      ruc: company.ruc || '',
      country: company.country || 'Perú',
      department: company.department || '',
      province: company.province || '',
      district: company.district || '',
      address: company.address || '',
      postalCode: company.postalCode || '',
      ubigeo: company.ubigeo || '',
      sunatStatus: company.sunatStatus || '',
      sunatCondition: company.sunatCondition || '',
      latitude: company.latitude != null ? Number(company.latitude) : null,
      longitude: company.longitude != null ? Number(company.longitude) : null,
      sunatVerifiedAt: company.sunatVerifiedAt || null,
      sunatSource: company.sunatStatus ? 'SUNAT' : null,
      gpsSource: company.latitude != null && company.longitude != null ? 'GPS' : null,
      phone: company.phone || '',
      email: company.email || '',
      website: company.website || '',
      contactName: company.contactName || '',
      contactPhone: company.contactPhone || '',
      isActive: company.isActive !== false,
    });
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    if (!editCompanyForm.razonSocial.trim() || !editCompanyForm.ruc.trim()) {
      toast.error('Campos Requeridos', 'La razón social y el RUC son obligatorios.');
      return;
    }

    setIsSavingCompany(true);
    try {
      await apiClient.patch(`/hotels/central/companies/${editingCompany.id}`, {
        razonSocial: editCompanyForm.razonSocial.trim(),
        tradeName: editCompanyForm.tradeName.trim() || null,
        legalName: editCompanyForm.legalName.trim() || editCompanyForm.razonSocial.trim(),
        ruc: editCompanyForm.ruc.trim(),
        country: editCompanyForm.country.trim() || 'Perú',
        department: editCompanyForm.department.trim() || null,
        province: editCompanyForm.province.trim() || null,
        district: editCompanyForm.district.trim() || null,
        address: editCompanyForm.address.trim() || null,
        postalCode: editCompanyForm.postalCode.trim() || null,
        ubigeo: editCompanyForm.ubigeo.trim() || null,
        sunatStatus: editCompanyForm.sunatStatus.trim() || null,
        sunatCondition: editCompanyForm.sunatCondition.trim() || null,
        latitude: editCompanyForm.latitude,
        longitude: editCompanyForm.longitude,
        sunatVerifiedAt: editCompanyForm.sunatVerifiedAt,
        phone: editCompanyForm.phone.trim() || null,
        email: editCompanyForm.email.trim() || null,
        website: editCompanyForm.website.trim() || null,
        contactName: editCompanyForm.contactName.trim() || null,
        contactPhone: editCompanyForm.contactPhone.trim() || null,
        isActive: editCompanyForm.isActive,
      });
      toast.success('Empresa Actualizada', `Los datos de ${editCompanyForm.razonSocial.trim()} fueron guardados.`);
      setEditingCompany(null);
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error al Actualizar Empresa', err?.message || 'No fue posible guardar los cambios.');
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!deletingCompany) return;
    setIsDeletingCompany(true);
    try {
      await apiClient.delete(`/hotels/central/companies/${deletingCompany.id}`);
      toast.success(
        'Empresa Eliminada',
        `${deletingCompany.razonSocial}, sus sedes y su infraestructura de BD fueron eliminadas correctamente.`,
      );
      setDeletingCompany(null);
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error al Eliminar Empresa', err?.message || 'No fue posible completar la eliminación.');
    } finally {
      setIsDeletingCompany(false);
    }
  };

  const openEditHotelModal = (hotel: HotelInfo) => {
    setEditingHotel(hotel);
    const normalizedStatus = (hotel.status || 'ACTIVE').toUpperCase();
    setEditHotelForm({
      name: hotel.name || '',
      tradeName: hotel.tradeName || hotel.name || '',
      code: hotel.code || '',
      city: hotel.city || '',
      department: hotel.department || '',
      province: hotel.province || '',
      district: hotel.district || '',
      address: hotel.address || '',
      postalCode: hotel.postalCode || '',
      ubigeo: hotel.ubigeo || '',
      latitude: hotel.latitude != null ? Number(hotel.latitude) : null,
      longitude: hotel.longitude != null ? Number(hotel.longitude) : null,
      gpsSource: hotel.latitude != null && hotel.longitude != null ? 'GPS' : null,
      phone: hotel.phone || '',
      email: hotel.email || '',
      website: hotel.website || '',
      ruc: hotel.ruc || '',
      timezone: hotel.timezone || 'America/Lima',
      status:
        normalizedStatus === 'INACTIVE' || normalizedStatus === 'SUSPENDED'
          ? (normalizedStatus as 'INACTIVE' | 'SUSPENDED')
          : 'ACTIVE',
      roomsCount: hotel.roomsCount || 20,
    });
  };

  const handleSaveHotel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHotel) return;
    if (!editHotelForm.name.trim() || !editHotelForm.code.trim() || !editHotelForm.city.trim()) {
      toast.error('Campos Requeridos', 'Nombre, código y ciudad de la sede son obligatorios.');
      return;
    }

    setIsSavingHotel(true);
    try {
      await apiClient.patch(`/hotels/${editingHotel.id}`, {
        name: editHotelForm.name.trim(),
        tradeName: editHotelForm.tradeName.trim() || editHotelForm.name.trim(),
        code: editHotelForm.code.trim().toUpperCase(),
        city: editHotelForm.city.trim(),
        department: editHotelForm.department.trim() || null,
        province: editHotelForm.province.trim() || null,
        district: editHotelForm.district.trim() || null,
        address: editHotelForm.address.trim() || null,
        postalCode: editHotelForm.postalCode.trim() || null,
        ubigeo: editHotelForm.ubigeo.trim() || null,
        latitude: editHotelForm.latitude,
        longitude: editHotelForm.longitude,
        phone: editHotelForm.phone.trim() || null,
        email: editHotelForm.email.trim() || null,
        website: editHotelForm.website.trim() || null,
        ruc: editHotelForm.ruc.trim() || undefined,
        timezone: editHotelForm.timezone.trim() || 'America/Lima',
        status: editHotelForm.status,
        roomsCount: Number(editHotelForm.roomsCount) || 20,
      });
      toast.success('Sede Actualizada', `La sede ${editHotelForm.name.trim()} fue actualizada.`);
      setEditingHotel(null);
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error al Actualizar Sede', err?.message || 'No fue posible guardar los cambios de la sede.');
    } finally {
      setIsSavingHotel(false);
    }
  };

  const handleConfirmDeleteHotel = async () => {
    if (!deletingHotel) return;
    setIsDeletingHotel(true);
    try {
      await apiClient.delete(`/hotels/${deletingHotel.hotel.id}`);
      toast.success(
        'Sede Eliminada',
        `La sede ${deletingHotel.hotel.name} (${deletingHotel.hotel.code}) y su BD tenant fueron eliminadas.`,
      );
      setDeletingHotel(null);
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error al Eliminar Sede', err?.message || 'No fue posible eliminar la sede hotelera.');
    } finally {
      setIsDeletingHotel(false);
    }
  };

  const openEditCurrenciesModal = (hotel: HotelInfo) => {
    const base = (hotel.defaultCurrency || hotel.currency || 'PEN').toUpperCase();
    const supported =
      Array.isArray(hotel.supportedCurrencies) && hotel.supportedCurrencies.length > 0
        ? hotel.supportedCurrencies.map((c) => c.toUpperCase())
        : Array.isArray(hotel.currencies) && hotel.currencies.length > 0
        ? hotel.currencies.filter((c) => c.isActive !== false).map((c) => c.code.toUpperCase())
        : [base];

    const rates: Record<string, number> = {};
    const officialFlags: Record<string, boolean> = {};
    if (Array.isArray(hotel.currencies)) {
      for (const c of hotel.currencies) {
        const codeUp = c.code.toUpperCase();
        if (codeUp !== base) {
          rates[codeUp] = Number(c.exchangeRate) || 1;
          officialFlags[codeUp] = c.useOfficialRate !== false;
        }
      }
    }

    setEditingCurrencyHotel(hotel);
    setEditDefaultCurrency(base);
    setEditSupportedCurrencies(supported.includes(base) ? supported : [base, ...supported]);
    setEditExchangeRates(rates);
    setEditUseOfficialRates(officialFlags);
  };

  const handleSaveHotelCurrencies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCurrencyHotel) return;

    setIsSavingCurrencies(true);
    try {
      const cleanRates: Record<string, number> = {};
      const cleanOfficial: Record<string, boolean> = {};
      for (const code of editSupportedCurrencies) {
        if (code !== editDefaultCurrency) {
          const isOfficial = editUseOfficialRates[code] !== false;
          cleanOfficial[code] = isOfficial;
          cleanRates[code] = isOfficial
            ? computeSuggestedRate(currencyCatalog, code, editDefaultCurrency)
            : Number(editExchangeRates[code]) || 1;
        }
      }

      await apiClient.patch(`/hotels/${editingCurrencyHotel.id}/currencies`, {
        defaultCurrency: editDefaultCurrency,
        supportedCurrencies: editSupportedCurrencies,
        exchangeRates: cleanRates,
        useOfficialRates: cleanOfficial,
      });

      toast.success(
        'Monedas Actualizadas',
        `${editingCurrencyHotel.name}: Base ★ ${editDefaultCurrency} · Habilitadas: ${editSupportedCurrencies.join(', ')}`,
      );
      setEditingCurrencyHotel(null);
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error al actualizar monedas', err.message || 'No se pudo guardar la configuración multi-moneda.');
    } finally {
      setIsSavingCurrencies(false);
    }
  };

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let pwd = '';
    for (let i = 0; i < 12; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pwd;
  };

  const resetCompanyAdminForm = () => {
    setEditingCompanyAdminId(null);
    setCompanyAdminForm({
      fullName: '',
      email: '',
      phone: '',
      role: 'COMPANY_SUPERADMIN',
      password: '',
      isActive: true,
    });
    setShowModalAdminPassword(false);
  };

  const loadCompanyAdmins = async (companyId: string) => {
    setLoadingCompanyAdmins(true);
    try {
      const list = await apiClient.get<CompanyAdminInfo[]>(
        `/hotels/central/companies/${companyId}/admins`,
      );
      setCompanyAdminsList(Array.isArray(list) ? list : []);
    } catch (err: any) {
      toast.error('Error al cargar administradores', err?.message || 'No se pudo obtener la lista.');
      setCompanyAdminsList([]);
    } finally {
      setLoadingCompanyAdmins(false);
    }
  };

  const openCompanyAdminsModal = (company: CompanyInfo) => {
    setManagingAdminsCompany(company);
    resetCompanyAdminForm();
    setCompanyAdminsList(Array.isArray(company.companyAdmins) ? company.companyAdmins : []);
    void loadCompanyAdmins(company.id);
  };

  const handleEditCompanyAdminClick = (admin: CompanyAdminInfo) => {
    setEditingCompanyAdminId(admin.id);
    setCompanyAdminForm({
      fullName: admin.fullName || '',
      email: admin.email || '',
      phone: admin.phone || '',
      role: admin.role === 'COMPANY_ADMIN' ? 'COMPANY_ADMIN' : 'COMPANY_SUPERADMIN',
      password: '',
      isActive: admin.isActive !== false,
    });
    setShowModalAdminPassword(false);
  };

  const handleSubmitCompanyAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingAdminsCompany) return;
    if (!companyAdminForm.fullName.trim() || !companyAdminForm.email.trim()) {
      toast.error('Campos Requeridos', 'Nombre completo y correo electrónico son obligatorios.');
      return;
    }
    if (!editingCompanyAdminId && companyAdminForm.password.trim().length < 8) {
      toast.error('Contraseña Inválida', 'La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (editingCompanyAdminId && companyAdminForm.password.trim() && companyAdminForm.password.trim().length < 8) {
      toast.error('Contraseña Inválida', 'La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setSavingCompanyAdmin(true);
    try {
      if (editingCompanyAdminId) {
        const body: Record<string, any> = {
          fullName: companyAdminForm.fullName.trim(),
          email: companyAdminForm.email.trim(),
          phone: companyAdminForm.phone.trim() || null,
          role: companyAdminForm.role,
          isActive: companyAdminForm.isActive,
        };
        if (companyAdminForm.password.trim()) {
          body.newPassword = companyAdminForm.password.trim();
        }
        await apiClient.patch(
          `/hotels/central/companies/${managingAdminsCompany.id}/admins/${editingCompanyAdminId}`,
          body,
        );
        toast.success(
          'SuperAdmin Actualizado',
          `Se actualizaron las credenciales de ${companyAdminForm.fullName.trim()}.`,
        );
      } else {
        await apiClient.post(`/hotels/central/companies/${managingAdminsCompany.id}/admins`, {
          fullName: companyAdminForm.fullName.trim(),
          email: companyAdminForm.email.trim(),
          phone: companyAdminForm.phone.trim() || undefined,
          role: companyAdminForm.role,
          password: companyAdminForm.password.trim(),
          isActive: companyAdminForm.isActive,
        });
        toast.success(
          'SuperAdmin de Empresa Creado',
          `${companyAdminForm.email.trim()} ya puede iniciar sesión en todas las sedes de ${managingAdminsCompany.razonSocial}.`,
        );
      }

      resetCompanyAdminForm();
      await Promise.all([loadCompanyAdmins(managingAdminsCompany.id), fetchCompanies()]);
    } catch (err: any) {
      toast.error(
        'Error al Guardar SuperAdmin',
        err?.message || 'No fue posible guardar el administrador de empresa.',
      );
    } finally {
      setSavingCompanyAdmin(false);
    }
  };

  const handleToggleCompanyAdminActive = async (admin: CompanyAdminInfo) => {
    if (!managingAdminsCompany) return;
    try {
      await apiClient.patch(
        `/hotels/central/companies/${managingAdminsCompany.id}/admins/${admin.id}`,
        { isActive: !admin.isActive },
      );
      toast.success(
        admin.isActive ? 'SuperAdmin Desactivado' : 'SuperAdmin Activado',
        `${admin.email} fue ${admin.isActive ? 'desactivado' : 'activado'}.`,
      );
      await Promise.all([loadCompanyAdmins(managingAdminsCompany.id), fetchCompanies()]);
    } catch (err: any) {
      toast.error('Error', err?.message || 'No fue posible actualizar el estado.');
    }
  };

  const handleDeleteCompanyAdmin = async (admin: CompanyAdminInfo) => {
    if (!managingAdminsCompany) return;
    try {
      await apiClient.delete(
        `/hotels/central/companies/${managingAdminsCompany.id}/admins/${admin.id}`,
      );
      toast.success('SuperAdmin Eliminado', `Se eliminó la cuenta ${admin.email}.`);
      if (editingCompanyAdminId === admin.id) resetCompanyAdminForm();
      await Promise.all([loadCompanyAdmins(managingAdminsCompany.id), fetchCompanies()]);
    } catch (err: any) {
      toast.error('Error al Eliminar', err?.message || 'No fue posible eliminar la cuenta.');
    }
  };

  const handleCreateHotelOrCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHotelName.trim() || !newHotelCode.trim() || !newHotelCity.trim()) {
      toast.error('Campos Requeridos', 'Por favor complete todos los datos del hotel.');
      return;
    }

    if (mode === 'NEW_COMPANY' && (!newCompanyName.trim() || !newCompanyRuc.trim())) {
      toast.error('Datos de Empresa', 'Ingrese la razón social y RUC de la nueva empresa matriz.');
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanRates: Record<string, number> = {};
      const cleanOfficial: Record<string, boolean> = {};
      for (const code of newHotelSupportedCurrencies) {
        if (code !== newHotelDefaultCurrency) {
          const isOfficial = newHotelUseOfficialRates[code] !== false;
          cleanOfficial[code] = isOfficial;
          cleanRates[code] = isOfficial
            ? computeSuggestedRate(currencyCatalog, code, newHotelDefaultCurrency)
            : Number(newHotelExchangeRates[code]) || 1;
        }
      }

      const payload: any = {
        name: newHotelName.trim(),
        code: newHotelCode.trim().toUpperCase(),
        city: newHotelCity.trim(),
        department: newHotelDepartment.trim() || undefined,
        province: newHotelProvince.trim() || undefined,
        district: newHotelDistrict.trim() || undefined,
        address: newHotelAddress.trim() || undefined,
        hotelPostalCode: newHotelPostalCode.trim() || undefined,
        hotelUbigeo: newHotelUbigeo.trim() || undefined,
        hotelLatitude: newHotelLatitude ?? undefined,
        hotelLongitude: newHotelLongitude ?? undefined,
        phone: newHotelPhone.trim() || undefined,
        email: newHotelEmail.trim() || undefined,
        currency: newHotelDefaultCurrency,
        defaultCurrency: newHotelDefaultCurrency,
        supportedCurrencies: newHotelSupportedCurrencies,
        exchangeRates: cleanRates,
        useOfficialRates: cleanOfficial,
      };

      if (showInitialAdmin && initialAdminEmail.trim() && initialAdminPassword.trim()) {
        payload.initialAdminName = initialAdminName.trim() || 'Gerente de Sede';
        payload.initialAdminEmail = initialAdminEmail.trim();
        payload.initialAdminPassword = initialAdminPassword.trim();
      }

      if (mode === 'NEW_COMPANY') {
        payload.companyName = newCompanyName.trim();
        payload.companyRuc = newCompanyRuc.trim();
        payload.razonSocial = newCompanyName.trim();
        payload.tradeName = newCompanyTradeName.trim() || undefined;
        payload.ruc = newCompanyRuc.trim();
        payload.country = newCompanyCountry.trim() || 'Perú';
        payload.companyDepartment = newCompanyDepartment.trim() || undefined;
        payload.companyProvince = newCompanyProvince.trim() || undefined;
        payload.companyDistrict = newCompanyDistrict.trim() || undefined;
        payload.companyAddress = newCompanyAddress.trim() || undefined;
        payload.postalCode = newCompanyPostalCode.trim() || undefined;
        payload.ubigeo = newCompanyUbigeo.trim() || undefined;
        payload.sunatStatus = newCompanySunatStatus.trim() || undefined;
        payload.sunatCondition = newCompanySunatCondition.trim() || undefined;
        payload.latitude = newCompanyLatitude ?? undefined;
        payload.longitude = newCompanyLongitude ?? undefined;
        payload.sunatVerifiedAt = newCompanySunatVerifiedAt || undefined;
        payload.companyEmail = newCompanyEmail.trim() || undefined;
        payload.companyPhone = newCompanyPhone.trim() || undefined;
        payload.website = newCompanyWebsite.trim() || undefined;
        payload.contactName = newCompanyContactName.trim() || undefined;
        payload.contactPhone = newCompanyContactPhone.trim() || undefined;
        if (companyAdminEmail.trim() && companyAdminPassword.trim()) {
          payload.companyAdminName =
            companyAdminName.trim() || newCompanyContactName.trim() || 'SuperAdmin de Empresa';
          payload.companyAdminEmail = companyAdminEmail.trim();
          payload.companyAdminPassword = companyAdminPassword.trim();
          payload.companyAdminPhone = companyAdminPhone.trim() || undefined;
        }
      } else {
        payload.companyId = selectedCompanyId;
        if (newHotelPostalCode.trim()) payload.postalCode = newHotelPostalCode.trim();
        if (newHotelUbigeo.trim()) payload.ubigeo = newHotelUbigeo.trim();
        if (newHotelLatitude != null) payload.latitude = newHotelLatitude;
        if (newHotelLongitude != null) payload.longitude = newHotelLongitude;
      }

      await apiClient.post('/hotels', payload);

      toast.success(
        'Aprovisionamiento Exitoso',
        `Se registró ${newHotelCode.toUpperCase()} (${newHotelSupportedCurrencies.join(' · ')}) con su base de datos tenant dedicada.`,
      );

      // Reset form and close
      setNewHotelName('');
      setNewHotelCode('');
      setNewHotelCity('');
      setNewHotelDepartment('');
      setNewHotelProvince('');
      setNewHotelDistrict('');
      setNewHotelAddress('');
      setNewHotelPostalCode('');
      setNewHotelUbigeo('');
      setNewHotelLatitude(null);
      setNewHotelLongitude(null);
      setNewHotelGpsSource(null);
      setNewHotelPhone('');
      setNewHotelEmail('');
      setShowInitialAdmin(false);
      setInitialAdminName('');
      setInitialAdminEmail('');
      setInitialAdminPassword('');
      setNewCompanyName('');
      setNewCompanyTradeName('');
      setNewCompanyRuc('');
      setNewCompanyCountry('Perú');
      setNewCompanyDepartment('');
      setNewCompanyProvince('');
      setNewCompanyDistrict('');
      setNewCompanyAddress('');
      setNewCompanyPostalCode('');
      setNewCompanyUbigeo('');
      setNewCompanySunatStatus('');
      setNewCompanySunatCondition('');
      setNewCompanyLatitude(null);
      setNewCompanyLongitude(null);
      setNewCompanySunatVerifiedAt(null);
      setNewCompanySunatSource(null);
      setNewCompanyGpsSource(null);
      lastQueriedNewRucRef.current = '';
      setNewCompanyEmail('');
      setNewCompanyPhone('');
      setNewCompanyWebsite('');
      setNewCompanyContactName('');
      setNewCompanyContactPhone('');
      setCompanyAdminName('');
      setCompanyAdminEmail('');
      setCompanyAdminPassword('');
      setCompanyAdminPhone('');
      setShowCompanyAdminPassword(false);
      setNewHotelDefaultCurrency('PEN');
      setNewHotelSupportedCurrencies(['PEN', 'USD']);
      setNewHotelExchangeRates({ USD: 3.75 });
      setIsModalOpen(false);

      // Refresh data
      await fetchCompanies();
    } catch (err: any) {
      toast.error('Error en Aprovisionamiento', err.message || 'Ocurrió un error al procesar el alta.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calculations
  const totalHoldings = companies.length;
  const totalHotels = companies.reduce((acc, c) => acc + (c.hotels?.length || 0), 0);
  const activeDatabases = companies.reduce(
    (acc, c) => acc + (c.hotels?.filter((h) => h.database?.status === 'ACTIVE').length || 0),
    0
  );

  const filteredCompanies = companies.filter(
    (c) =>
      c.razonSocial.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.ruc.includes(searchTerm) ||
      c.hotels.some(
        (h) =>
          h.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          h.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
          h.city.toLowerCase().includes(searchTerm.toLowerCase())
      )
  );

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Consola Central SaaS Multi-Empresa
            </h1>
            <Badge variant="gold" className="text-xs">
              Control Plane Activo
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Gobernanza corporativa jerárquica: Holdings Matrices &rarr; Hoteles Independientes con Database-per-Tenant
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/iam">
            <Button
              variant="outline"
              size="sm"
              className="text-xs flex items-center gap-1.5 h-9 border-amber-500/40 text-amber-500 hover:bg-amber-500/10 font-bold"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Gestión IAM & Usuarios</span>
            </Button>
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSyncOfficialRates}
            disabled={isSyncingRates}
            className="text-xs flex items-center gap-1.5 h-9 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-semibold"
            title="Importar tipos de cambio oficiales desde SUNAT y Open ER API"
          >
            <Coins className={`w-3.5 h-3.5 ${isSyncingRates ? 'animate-spin' : ''}`} />
            <span>{isSyncingRates ? 'Sincronizando TC...' : 'Sincronizar TC Oficial'}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchCompanies}
            disabled={loading}
            className="text-xs flex items-center gap-1.5 h-9"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sincronizar Holdings</span>
          </Button>

          <Button
            size="sm"
            onClick={openProvisionModal}
            className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex items-center gap-1.5 h-9"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Empresa / Hotel</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                Empresas Matrices (Holdings)
              </span>
              <span className="text-2xl font-black text-foreground mt-1 block font-mono">
                {totalHoldings}
              </span>
              <span className="text-[10px] text-emerald-500 font-medium">Todas activas y al día</span>
            </div>
            <div className="h-11 w-11 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <Briefcase className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                Propiedades Hoteleras
              </span>
              <span className="text-2xl font-black text-foreground mt-1 block font-mono">
                {totalHotels}
              </span>
              <span className="text-[10px] text-sky-500 font-medium">Frontends independientes</span>
            </div>
            <div className="h-11 w-11 rounded-2xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
              <Hotel className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                Bases de Datos Tenant
              </span>
              <span className="text-2xl font-black text-foreground mt-1 block font-mono">
                {activeDatabases}
              </span>
              <span className="text-[10px] text-emerald-500 font-medium">PostgreSQL 16 en 5433</span>
            </div>
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                Cluster Redis 7 AOF
              </span>
              <span className="text-2xl font-black text-emerald-500 mt-1 block font-mono">
                ONLINE
              </span>
              <span className="text-[10px] text-muted-foreground font-medium">Cerrojos Lua Anti-Overbooking</span>
            </div>
            <div className="h-11 w-11 rounded-2xl bg-purple-500/10 text-purple-500 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por holding, hotel, RUC o ciudad..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 text-xs h-10 bg-muted/30"
          />
        </div>
        <div className="text-xs text-muted-foreground">
          Mostrando <strong>{filteredCompanies.length}</strong> empresas matrices registradas
        </div>
      </div>

      {/* Hierarchical Companies & Hotels Tree List */}
      <div className="space-y-6">
        {companies.length === 0 ? (
          <Card className="border border-dashed border-border/80 p-12 text-center bg-card/40 backdrop-blur-sm rounded-2xl space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
              <Building2 className="w-8 h-8" />
            </div>
            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-base font-bold text-foreground">No hay empresas ni hoteles registrados</h3>
              <p className="text-xs text-muted-foreground">
                El Control Plane está activo y limpio. Registre la primera empresa matriz (Holding) y su hotel inicial para aprovisionar su base de datos tenant aislada.
              </p>
            </div>
            <Button
              onClick={openProvisionModal}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-9 px-4 gap-1.5 mx-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Primera Empresa / Hotel</span>
            </Button>
          </Card>
        ) : filteredCompanies.length === 0 ? (
          <Card className="border-dashed border-border/80 p-12 text-center text-muted-foreground space-y-3">
            <Building2 className="w-8 h-8 mx-auto text-muted-foreground/60" />
            <p className="text-sm font-medium">No se encontraron empresas ni hoteles con el criterio de búsqueda.</p>
          </Card>
        ) : (
          filteredCompanies.map((company) => {
            const sub = company.subscriptions?.[0] || company.subscription;
            return (
              <Card
                key={company.id}
                className="border border-border/90 shadow-md bg-card/60 backdrop-blur-md overflow-hidden rounded-2xl"
              >
                {/* Company Header Card */}
                <div className="p-5 sm:p-6 bg-muted/40 border-b border-border/80 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-white shadow-md shadow-amber-500/20 shrink-0">
                      <Briefcase className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-bold text-foreground">
                          {company.razonSocial}
                        </h2>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          RUC: {company.ruc}
                        </Badge>
                        <Badge variant={company.isActive !== false ? 'success' : 'destructive'} className="text-[10px]">
                          {company.isActive !== false ? 'Holding Activo' : 'Holding Inactivo'}
                        </Badge>
                        {company.sunatStatus && (() => {
                          const tone = getSunatStatusTone(company.sunatStatus, company.sunatCondition);
                          const toneClasses =
                            tone === 'healthy'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                              : tone === 'danger'
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400'
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400';
                          return (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${toneClasses}`}
                              title={
                                company.sunatVerifiedAt
                                  ? `Verificado en SUNAT el ${new Date(company.sunatVerifiedAt).toLocaleString('es-PE')}`
                                  : 'Estado SUNAT verificado'
                              }
                            >
                              {tone === 'healthy' ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : (
                                <ShieldAlert className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                SUNAT: {company.sunatStatus}
                                {company.sunatCondition ? ` · ${company.sunatCondition}` : ''}
                              </span>
                            </span>
                          );
                        })()}
                      </div>

                      <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                        {company.tradeName && company.tradeName !== company.razonSocial && (
                          <>
                            <span className="font-semibold text-foreground/80">{company.tradeName}</span>
                            <span>·</span>
                          </>
                        )}
                        <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>
                          {[
                            company.address,
                            [company.district, company.province, company.department, company.country || 'Perú']
                              .filter(Boolean)
                              .join(', '),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {(company.ubigeo || company.postalCode) && (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground/90 bg-muted/60 border border-border/60 rounded px-1.5 py-0.5">
                            {company.ubigeo && <span>Ubigeo {company.ubigeo}</span>}
                            {company.ubigeo && company.postalCode && <span>·</span>}
                            {company.postalCode && <span>CP {company.postalCode}</span>}
                          </span>
                        )}
                      </p>

                      {/* Dedicated Docker Container Badge + Company SuperAdmin Badge */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {company.container?.isDedicated ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[11px] font-mono font-bold">
                            <Container className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {company.container.name} · Puerto {company.container.port} ·{' '}
                              {(company.container.liveState || company.container.status || 'RUNNING').toUpperCase()}
                            </span>
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[11px] font-mono font-semibold">
                              <Server className="w-3.5 h-3.5 shrink-0" />
                              <span>Servidor Compartido (5433)</span>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isolatingCompanyId === company.id}
                              onClick={() => handleProvisionCompanyContainer(company)}
                              className="h-7 px-2.5 text-[11px] font-bold border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 gap-1.5"
                            >
                              <Container
                                className={`w-3.5 h-3.5 ${isolatingCompanyId === company.id ? 'animate-spin' : ''}`}
                              />
                              <span>
                                {isolatingCompanyId === company.id ? 'Aislando...' : 'Aislar en Contenedor'}
                              </span>
                            </Button>
                          </>
                        )}

                        {(() => {
                          const activeAdmins = (company.companyAdmins || []).filter((a) => a.isActive !== false);
                          const primaryAdmin = activeAdmins[0] || company.companyAdmins?.[0];
                          if (primaryAdmin) {
                            return (
                              <button
                                type="button"
                                onClick={() => openCompanyAdminsModal(company)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-indigo-700 dark:text-indigo-400 text-[11px] font-semibold hover:bg-indigo-500/15 transition-colors"
                                title="Gestionar SuperAdmin independiente de esta empresa"
                              >
                                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  SuperAdmin Empresa: {primaryAdmin.email}
                                  {(company.companyAdmins?.length || 0) > 1
                                    ? ` (+${(company.companyAdmins?.length || 1) - 1})`
                                    : ''}
                                </span>
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() => openCompanyAdminsModal(company)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-dashed border-border text-muted-foreground text-[11px] font-medium hover:text-foreground hover:border-amber-500/40 transition-colors"
                              title="Asignar SuperAdmin independiente para esta empresa"
                            >
                              <KeyRound className="w-3.5 h-3.5 shrink-0" />
                              <span>Sin SuperAdmin asignado · Configurar</span>
                            </button>
                          );
                        })()}
                      </div>

                      {(company.contactName || company.email || company.phone || company.website) && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground pt-1">
                          {company.contactName && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3 text-amber-500" />
                              <span>
                                {company.contactName}
                                {company.contactPhone ? ` (${company.contactPhone})` : ''}
                              </span>
                            </span>
                          )}
                          {company.email && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Mail className="w-3 h-3 text-amber-500" />
                              {company.email}
                            </span>
                          )}
                          {company.phone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3 text-amber-500" />
                              {company.phone}
                            </span>
                          )}
                          {company.website && (
                            <a
                              href={company.website.startsWith('http') ? company.website : `https://${company.website}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              <Globe2 className="w-3 h-3" />
                              {company.website}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Actions + Subscription Plan Badge */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    {sub && (
                      <div className="p-3 rounded-xl bg-background/80 border border-border/80 flex items-center gap-3 shrink-0">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                          <CreditCard className="w-4 h-4" />
                        </div>
                        <div className="text-xs">
                          <span className="text-[10px] text-muted-foreground font-semibold uppercase block">
                            Suscripción SaaS
                          </span>
                          <strong className="text-foreground font-bold">{sub.planName}</strong>
                          <span className="text-[10px] text-muted-foreground block">
                            Hasta {sub.maxHotels || 10} sedes ({sub.maxRoomsPerHotel || 500} habs)
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Company CRUD Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openCompanyAdminsModal(company)}
                        className="h-8 px-2.5 text-xs font-bold border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1"
                        title="Crear o administrar el SuperAdmin independiente de esta empresa"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>SuperAdmin Empresa</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openProvisionModalForCompany(company.id)}
                        className="h-8 px-2.5 text-xs font-bold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1"
                        title="Registrar nueva sede hotelera bajo este holding"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nueva Sede</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditCompanyModal(company)}
                        className="h-8 px-2.5 text-xs gap-1 hover:text-foreground"
                        title="Editar datos de la empresa matriz"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDeletingCompany(company)}
                        className="h-8 px-2.5 text-xs gap-1 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/50"
                        title="Eliminar empresa, sedes y contenedor Docker"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar</span>
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Subordinate Hotels List */}
                <CardContent className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border/40">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                      <Hotel className="w-4 h-4 text-amber-500" />
                      <span>Propiedades Hoteleras Asociadas ({company.hotels?.length || 0})</span>
                    </h3>
                  </div>

                  {(!company.hotels || company.hotels.length === 0) ? (
                    <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                      No hay hoteles vinculados a este holding aún.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {company.hotels.map((hotel) => (
                        <div
                          key={hotel.id}
                          className="p-4 rounded-xl border border-border bg-background/50 hover:border-amber-500/40 hover:bg-muted/30 transition-all space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-extrabold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                                  {hotel.code}
                                </span>
                                <span className="text-xs text-muted-foreground">Sede {hotel.city}</span>
                                <Badge
                                  variant={
                                    (hotel.status || 'ACTIVE').toUpperCase() === 'ACTIVE'
                                      ? 'success'
                                      : (hotel.status || '').toUpperCase() === 'SUSPENDED'
                                      ? 'destructive'
                                      : 'outline'
                                  }
                                  className="text-[9px] uppercase"
                                >
                                  {hotel.status || 'ACTIVE'}
                                </Badge>
                              </div>
                              <h4 className="font-bold text-sm text-foreground mt-1.5 leading-snug">
                                {hotel.name}
                              </h4>
                              {hotel.tradeName && hotel.tradeName !== hotel.name && (
                                <p className="text-[11px] text-muted-foreground">{hotel.tradeName}</p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-1 max-w-[55%]">
                              {Array.isArray(hotel.currencies) && hotel.currencies.length > 0 ? (
                                hotel.currencies
                                  .filter((c) => c.isActive !== false)
                                  .map((c) => (
                                    <Badge
                                      key={c.code}
                                      variant={c.isDefault ? 'gold' : 'outline'}
                                      className="text-[10px] font-mono gap-1"
                                    >
                                      {c.isDefault ? (
                                        <>
                                          <Star className="w-2.5 h-2.5 fill-current" />
                                          {c.code}
                                        </>
                                      ) : (
                                        <>
                                          {c.code} · TC {Number(c.exchangeRate).toFixed(2)}
                                        </>
                                      )}
                                    </Badge>
                                  ))
                              ) : (
                                <Badge variant="gold" className="text-[10px] font-mono gap-1">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  {hotel.defaultCurrency || hotel.currency || 'PEN'}
                                </Badge>
                              )}
                            </div>
                          </div>

                          {/* Database + Container Info Pill */}
                          <div className="p-2.5 rounded-lg bg-muted/40 border border-border/60 text-xs flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Database className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span className="font-mono text-[11px] text-foreground truncate">
                                {hotel.database?.dbName || `pms_tenant_${hotel.code.toLowerCase().replace('-', '_')}`}
                              </span>
                              <span className="text-border">·</span>
                              <span className="font-mono text-[10px] text-muted-foreground truncate">
                                {hotel.database?.containerName || company.container?.name || 'pms_postgres'}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              Port {hotel.database?.dbPort || company.container?.port || 5433}
                            </span>
                          </div>

                          {/* Unified Workspace Links, Currencies & CRUD */}
                          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/50">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={`/h/${encodeURIComponent(hotel.code)}/login`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir panel administrativo aislado de la sede en una nueva pestaña (requiere credenciales de la empresa o sede)"
                              >
                                <Button
                                  type="button"
                                  size="sm"
                                  className="text-xs h-8 px-3 gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold shadow-xs"
                                >
                                  <LayoutDashboard className="w-3.5 h-3.5" />
                                  <span>Administrar Sede</span>
                                  <ExternalLink className="w-3 h-3 opacity-80" />
                                </Button>
                              </a>

                              <Link href={`/h/${encodeURIComponent(hotel.code)}`}>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-xs h-8 px-2.5 gap-1.5 hover:text-amber-500 hover:border-amber-500/40"
                                >
                                  <Globe2 className="w-3.5 h-3.5 text-amber-500" />
                                  <span>Portal Público</span>
                                </Button>
                              </Link>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openEditCurrenciesModal(hotel)}
                                className="text-xs h-8 px-2.5 gap-1 hover:text-amber-500 hover:border-amber-500/40"
                              >
                                <Coins className="w-3.5 h-3.5 text-amber-500" />
                                <span>Monedas y TC</span>
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openEditHotelModal(hotel)}
                                className="text-xs h-8 px-2 gap-1 hover:text-foreground"
                                title="Editar sede hotelera"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setDeletingHotel({ hotel, company })}
                                className="text-xs h-8 px-2 gap-1 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/50"
                                title="Eliminar sede y su base de datos tenant"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Eliminar</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Modal: Provision New Company / Hotel */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Aprovisionamiento en Control Plane"
        description="Registra una empresa matriz y aprovisiona su sede hotelera con soporte multi-moneda."
        maxWidth="2xl"
      >
        <form onSubmit={handleCreateHotelOrCompany} className="space-y-4 text-xs">
          {/* Mode Selector */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-muted/60 border border-border">
            <button
              type="button"
              onClick={() => companies.length > 0 && setMode('EXISTING_COMPANY')}
              disabled={companies.length === 0}
              className={`py-2 px-3 rounded-lg font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                mode === 'EXISTING_COMPANY'
                  ? 'bg-background shadow-xs text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Vincular a Holding Existente
            </button>
            <button
              type="button"
              onClick={() => setMode('NEW_COMPANY')}
              className={`py-2 px-3 rounded-lg font-bold transition-colors ${
                mode === 'NEW_COMPANY'
                  ? 'bg-background shadow-xs text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Nueva Empresa Matriz
            </button>
          </div>

          {/* Company Fields */}
          {mode === 'NEW_COMPANY' ? (
            <div className="space-y-4 p-4 rounded-xl border border-amber-500/20 bg-amber-500/5">
              {/* Identidad Corporativa */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block">
                    1. Identidad Corporativa (Holding)
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Ingresa el RUC de 11 dígitos para autocompletar desde SUNAT
                  </span>
                </div>

                {/* RUC + Consultar SUNAT */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-muted-foreground block">RUC (11 dígitos) *</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Input
                        required
                        inputMode="numeric"
                        maxLength={11}
                        placeholder="ej. 20609988776"
                        value={newCompanyRuc}
                        onChange={(e) => handleNewCompanyRucChange(e.target.value)}
                        className="h-9 text-xs font-mono pr-16"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-muted-foreground">
                        {newCompanyRuc.length}/11
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isLookingUpNewRuc || newCompanyRuc.length !== 11}
                      onClick={() => handleLookupNewCompanyRuc(newCompanyRuc, false)}
                      className="h-9 px-3 text-xs font-bold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5 shrink-0"
                    >
                      {isLookingUpNewRuc ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>{isLookingUpNewRuc ? 'Consultando...' : 'Consultar SUNAT'}</span>
                    </Button>
                  </div>

                  {/* Live RUC Validation or SUNAT Verification Badge */}
                  {newCompanyRuc.length === 11 && !isValidPeruvianRuc(newCompanyRuc) && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-[11px] font-medium">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>RUC inválido según dígito verificador Módulo 11 de SUNAT.</span>
                    </div>
                  )}

                  {newCompanySunatStatus && (() => {
                    const tone = getSunatStatusTone(newCompanySunatStatus, newCompanySunatCondition);
                    const toneClasses =
                      tone === 'healthy'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                        : tone === 'danger'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400';
                    return (
                      <div
                        className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${toneClasses}`}
                      >
                        {tone === 'healthy' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          SUNAT · {newCompanySunatStatus}
                          {newCompanySunatCondition ? ` · ${newCompanySunatCondition}` : ''}
                          {newCompanyUbigeo ? ` · Ubigeo ${newCompanyUbigeo}` : ''}
                        </span>
                        {newCompanySunatSource && (
                          <span className="text-[10px] opacity-75 font-mono">({newCompanySunatSource})</span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Razón Social *</label>
                    <Input
                      required
                      placeholder="ej. Selva Resort S.A.C."
                      value={newCompanyName}
                      onChange={(e) => setNewCompanyName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Nombre Comercial</label>
                    <Input
                      placeholder="ej. Selva Resort"
                      value={newCompanyTradeName}
                      onChange={(e) => setNewCompanyTradeName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Ubicación Fiscal */}
              <div className="space-y-2.5 pt-2.5 border-t border-amber-500/15">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  2. Ubicación Fiscal
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">País</label>
                    <Input
                      value={newCompanyCountry}
                      onChange={(e) => setNewCompanyCountry(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Departamento / Región</label>
                    <Input
                      placeholder="ej. Loreto"
                      value={newCompanyDepartment}
                      onChange={(e) => setNewCompanyDepartment(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Provincia</label>
                    <Input
                      placeholder="ej. Maynas"
                      value={newCompanyProvince}
                      onChange={(e) => setNewCompanyProvince(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Distrito</label>
                    <Input
                      placeholder="ej. Iquitos"
                      value={newCompanyDistrict}
                      onChange={(e) => setNewCompanyDistrict(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="font-semibold text-muted-foreground block mb-1">Dirección Fiscal</label>
                    <Input
                      placeholder="ej. Av. Abelardo Quiñones 450"
                      value={newCompanyAddress}
                      onChange={(e) => setNewCompanyAddress(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-semibold text-muted-foreground block mb-1">Ubigeo</label>
                    <Input
                      maxLength={6}
                      placeholder="250101"
                      value={newCompanyUbigeo}
                      onChange={(e) => setNewCompanyUbigeo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="font-semibold text-muted-foreground block mb-1">Código Postal</label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="ej. 16001"
                        value={newCompanyPostalCode}
                        onChange={(e) => setNewCompanyPostalCode(e.target.value)}
                        className="h-9 text-xs font-mono"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={gpsLoadingTarget !== null}
                        onClick={() => handleCaptureGps('NEW_COMPANY')}
                        title="Obtener Código Postal usando tu ubicación GPS"
                        className="h-9 px-2.5 text-xs font-bold border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 gap-1 shrink-0"
                      >
                        {gpsLoadingTarget === 'NEW_COMPANY' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LocateFixed className="w-3.5 h-3.5" />
                        )}
                        <span>GPS</span>
                      </Button>
                    </div>
                  </div>
                </div>
                {newCompanyLatitude != null && newCompanyLongitude != null && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-400 text-[10px] font-mono">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>
                      📍 {newCompanyLatitude.toFixed(4)}, {newCompanyLongitude.toFixed(4)}
                    </span>
                    {newCompanyGpsSource && <span className="opacity-75">· {newCompanyGpsSource}</span>}
                  </div>
                )}
              </div>

              {/* Contacto Corporativo */}
              <div className="space-y-2.5 pt-2.5 border-t border-amber-500/15">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  3. Contacto Corporativo
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Correo Corporativo</label>
                    <Input
                      type="email"
                      placeholder="contacto@empresa.com"
                      value={newCompanyEmail}
                      onChange={(e) => setNewCompanyEmail(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Teléfono</label>
                    <Input
                      placeholder="+51 987 654 321"
                      value={newCompanyPhone}
                      onChange={(e) => setNewCompanyPhone(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Sitio Web</label>
                    <Input
                      placeholder="https://empresa.com"
                      value={newCompanyWebsite}
                      onChange={(e) => setNewCompanyWebsite(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Representante Legal / Contacto</label>
                    <Input
                      placeholder="ej. Luis Alberto Paredes"
                      value={newCompanyContactName}
                      onChange={(e) => setNewCompanyContactName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Teléfono de Contacto</label>
                    <Input
                      placeholder="+51 999 888 777"
                      value={newCompanyContactPhone}
                      onChange={(e) => setNewCompanyContactPhone(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 4. SuperAdmin Independiente de la Empresa */}
              <div className="space-y-2.5 pt-2.5 border-t border-indigo-500/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>4. SuperAdmin de la Empresa (Gestor de Todas sus Sedes)</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Credenciales independientes para administrar todas las sedes de este holding
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Nombre del SuperAdmin</label>
                    <Input
                      placeholder="ej. Director General"
                      value={companyAdminName}
                      onChange={(e) => setCompanyAdminName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Correo de Acceso (Login)</label>
                    <Input
                      type="email"
                      placeholder="admin@tuempresa.com"
                      value={companyAdminEmail}
                      onChange={(e) => setCompanyAdminEmail(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Contraseña (mín. 8 caracteres)</label>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Input
                          type={showCompanyAdminPassword ? 'text' : 'password'}
                          minLength={8}
                          placeholder="••••••••••••"
                          value={companyAdminPassword}
                          onChange={(e) => setCompanyAdminPassword(e.target.value)}
                          className="h-9 text-xs font-mono pr-8"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCompanyAdminPassword((prev) => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          title={showCompanyAdminPassword ? 'Ocultar' : 'Mostrar'}
                        >
                          {showCompanyAdminPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCompanyAdminPassword(generateStrongPassword());
                          setShowCompanyAdminPassword(true);
                        }}
                        title="Generar contraseña segura"
                        className="h-9 px-2.5 text-xs font-bold border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1 shrink-0"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>Generar</span>
                      </Button>
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Teléfono (opcional)</label>
                    <Input
                      placeholder="+51 987 654 321"
                      value={companyAdminPhone}
                      onChange={(e) => setCompanyAdminPhone(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">
                Seleccione la Empresa Matriz
              </label>
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold focus:outline-none"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.razonSocial} (RUC: {c.ruc})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Hotel Fields */}
          <div className="space-y-3.5 pt-2 border-t border-border">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
              Datos, Ubicación y Contacto de la Nueva Sede Hotelera
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  Código de Sede (Tenant) *
                </label>
                <Input
                  required
                  placeholder="ej. HSH-01 o AQP-01"
                  value={newHotelCode}
                  onChange={(e) => setNewHotelCode(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  Nombre de la Propiedad *
                </label>
                <Input
                  required
                  placeholder="ej. HotSuite Hotel"
                  value={newHotelName}
                  onChange={(e) => setNewHotelName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">
                  Ciudad / Destino *
                </label>
                <Input
                  required
                  placeholder="ej. Iquitos"
                  value={newHotelCity}
                  onChange={(e) => setNewHotelCity(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <UbigeoCascadeSelector
              department={newHotelDepartment}
              province={newHotelProvince}
              district={newHotelDistrict}
              ubigeo={newHotelUbigeo}
              onChange={(next) => {
                setNewHotelDepartment(next.department);
                setNewHotelProvince(next.province);
                setNewHotelDistrict(next.district);
                setNewHotelUbigeo(next.ubigeo || '');
                if (next.postalCode && (next.districtChanged || !newHotelPostalCode.trim())) {
                  setNewHotelPostalCode(next.postalCode);
                }
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label className="font-semibold text-muted-foreground block mb-1">Dirección de la Sede</label>
                <Input
                  placeholder="ej. Malecón Tarapacá 220"
                  value={newHotelAddress}
                  onChange={(e) => setNewHotelAddress(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="font-semibold text-muted-foreground block mb-1">Código Postal</label>
                <div className="flex items-center gap-1.5">
                  <Input
                    placeholder="ej. 16001"
                    value={newHotelPostalCode}
                    onChange={(e) => setNewHotelPostalCode(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={gpsLoadingTarget !== null}
                    onClick={() => handleCaptureGps('NEW_HOTEL')}
                    title="Obtener Código Postal usando tu ubicación GPS"
                    className="h-9 px-2.5 text-xs font-bold border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 gap-1 shrink-0"
                  >
                    {gpsLoadingTarget === 'NEW_HOTEL' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="w-3.5 h-3.5" />
                    )}
                    <span>GPS</span>
                  </Button>
                </div>
              </div>
              <div className="sm:col-span-3">
                <label className="font-semibold text-muted-foreground block mb-1">Teléfono de Sede</label>
                <Input
                  placeholder="+51 65 234567"
                  value={newHotelPhone}
                  onChange={(e) => setNewHotelPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div>
                <label className="font-semibold text-muted-foreground block mb-1">Correo de Sede</label>
                <Input
                  type="email"
                  placeholder="reservas@sede.com"
                  value={newHotelEmail}
                  onChange={(e) => setNewHotelEmail(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              {newHotelLatitude != null && newHotelLongitude != null && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-400 text-[10px] font-mono">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>
                    📍 {newHotelLatitude.toFixed(4)}, {newHotelLongitude.toFixed(4)}
                  </span>
                  {newHotelGpsSource && <span className="opacity-75">· {newHotelGpsSource}</span>}
                </div>
              )}
            </div>

            {/* Collapsible Optional Initial Hotel Manager */}
            <div className="rounded-xl border border-border bg-muted/25 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowInitialAdmin((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-foreground hover:bg-muted/40 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <UserPlus className="w-3.5 h-3.5 text-amber-500" />
                  <span>Gerente Inicial de la Sede (opcional)</span>
                </span>
                {showInitialAdmin ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showInitialAdmin && (
                <div className="p-3.5 pt-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-border/60">
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Nombre del Gerente</label>
                    <Input
                      placeholder="ej. Ana López"
                      value={initialAdminName}
                      onChange={(e) => setInitialAdminName(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Correo de Acceso</label>
                    <Input
                      type="email"
                      placeholder="gerente@sede.com"
                      value={initialAdminEmail}
                      onChange={(e) => setInitialAdminEmail(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-muted-foreground block mb-1">Contraseña (mín. 8)</label>
                    <Input
                      type="password"
                      minLength={8}
                      placeholder="••••••••"
                      value={initialAdminPassword}
                      onChange={(e) => setInitialAdminPassword(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Multi-Currency Selector */}
            <div className="pt-2 border-t border-border/60">
              <MultiCurrencySelector
                catalog={currencyCatalog}
                defaultCurrency={newHotelDefaultCurrency}
                supportedCurrencies={newHotelSupportedCurrencies}
                exchangeRates={newHotelExchangeRates}
                useOfficialRates={newHotelUseOfficialRates}
                onSyncRates={handleSyncOfficialRates}
                isSyncingRates={isSyncingRates}
                onChange={({ defaultCurrency, supportedCurrencies, exchangeRates, useOfficialRates }) => {
                  setNewHotelDefaultCurrency(defaultCurrency);
                  setNewHotelSupportedCurrencies(supportedCurrencies);
                  setNewHotelExchangeRates(exchangeRates);
                  setNewHotelUseOfficialRates(useOfficialRates);
                }}
              />
            </div>

            <div className="p-3 rounded-lg bg-muted/40 border border-border/80 space-y-1.5 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1.5 font-bold text-foreground">
                <Container className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  {mode === 'NEW_COMPANY'
                    ? 'Contenedor PostgreSQL 16 Independiente por Empresa:'
                    : 'Base de Datos Dedicada en Contenedor del Holding:'}
                </span>
              </div>
              {mode === 'NEW_COMPANY' ? (
                <p>
                  Se aprovisionará automáticamente un contenedor Docker dedicado{' '}
                  <code>pms_company_pg_{newCompanyRuc ? newCompanyRuc.replace(/[^0-9]/g, '') : '<ruc>'}</code>{' '}
                  con volumen persistente y puerto dedicado <code>5440+</code>, y dentro de ese contenedor se creará la BD{' '}
                  <code>pms_tenant_{newHotelCode ? newHotelCode.toLowerCase().replace(/[^a-z0-9]/g, '_') : 'sede'}</code>{' '}
                  con soporte multi-moneda ({newHotelSupportedCurrencies.map((c) => `${getCurrencySymbol(c)} ${c}`).join(', ')}).
                </p>
              ) : (
                (() => {
                  const selCompany = companies.find((c) => c.id === selectedCompanyId);
                  return (
                    <p>
                      La nueva BD{' '}
                      <code>pms_tenant_{newHotelCode ? newHotelCode.toLowerCase().replace(/[^a-z0-9]/g, '_') : 'sede'}</code>{' '}
                      se creará dentro del contenedor de{' '}
                      <strong className="text-foreground">{selCompany?.razonSocial || 'la empresa seleccionada'}</strong>:{' '}
                      <code>
                        {selCompany?.container?.isDedicated
                          ? `${selCompany.container.name} (Puerto ${selCompany.container.port})`
                          : `pms_company_pg_${selCompany?.ruc || 'empresa'} (se aprovisionará automáticamente en puerto 5440+)`}
                      </code>
                      .
                    </p>
                  );
                })()
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsModalOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSubmitting ? 'Aprovisionando...' : 'Confirmar Alta y Provisión'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Currencies & Exchange Rates for Existing Hotel */}
      <Modal
        isOpen={Boolean(editingCurrencyHotel)}
        onClose={() => setEditingCurrencyHotel(null)}
        title={`Monedas y Tipos de Cambio · ${editingCurrencyHotel?.name || ''}`}
        description={`Configura las monedas operativas habilitadas y el tipo de cambio de cobro para la sede ${editingCurrencyHotel?.code || ''}.`}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveHotelCurrencies} className="space-y-5 text-xs">
          <MultiCurrencySelector
            catalog={currencyCatalog}
            defaultCurrency={editDefaultCurrency}
            supportedCurrencies={editSupportedCurrencies}
            exchangeRates={editExchangeRates}
            useOfficialRates={editUseOfficialRates}
            onSyncRates={handleSyncOfficialRates}
            isSyncingRates={isSyncingRates}
            onChange={({ defaultCurrency, supportedCurrencies, exchangeRates, useOfficialRates }) => {
              setEditDefaultCurrency(defaultCurrency);
              setEditSupportedCurrencies(supportedCurrencies);
              setEditExchangeRates(exchangeRates);
              setEditUseOfficialRates(useOfficialRates);
            }}
          />

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingCurrencyHotel(null)}
              disabled={isSavingCurrencies}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSavingCurrencies}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSavingCurrencies ? 'Guardando...' : 'Guardar Monedas y TC'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Company (Empresa Matriz) */}
      <Modal
        isOpen={Boolean(editingCompany)}
        onClose={() => setEditingCompany(null)}
        title={`Editar Empresa Matriz · ${editingCompany?.razonSocial || ''}`}
        description="Actualiza la identidad corporativa, ubicación fiscal y contacto del holding."
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveCompany} className="space-y-4 text-xs">
          {/* RUC + Consultar SUNAT */}
          <div className="space-y-1.5">
            <label className="font-semibold text-muted-foreground block">RUC (11 dígitos) *</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Input
                  required
                  inputMode="numeric"
                  maxLength={11}
                  value={editCompanyForm.ruc}
                  onChange={(e) => handleEditCompanyRucChange(e.target.value)}
                  className="h-9 text-xs font-mono pr-16"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-muted-foreground">
                  {editCompanyForm.ruc.length}/11
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLookingUpEditRuc || editCompanyForm.ruc.length !== 11}
                onClick={() => handleLookupEditCompanyRuc(editCompanyForm.ruc, false)}
                className="h-9 px-3 text-xs font-bold border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5 shrink-0"
              >
                {isLookingUpEditRuc ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>{isLookingUpEditRuc ? 'Consultando...' : 'Consultar SUNAT'}</span>
              </Button>
            </div>

            {editCompanyForm.ruc.length === 11 && !isValidPeruvianRuc(editCompanyForm.ruc) && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-[11px] font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>RUC inválido según dígito verificador Módulo 11 de SUNAT.</span>
              </div>
            )}

            {editCompanyForm.sunatStatus && (() => {
              const tone = getSunatStatusTone(editCompanyForm.sunatStatus, editCompanyForm.sunatCondition);
              const toneClasses =
                tone === 'healthy'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                  : tone === 'danger'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400';
              return (
                <div
                  className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${toneClasses}`}
                >
                  {tone === 'healthy' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    SUNAT · {editCompanyForm.sunatStatus}
                    {editCompanyForm.sunatCondition ? ` · ${editCompanyForm.sunatCondition}` : ''}
                    {editCompanyForm.ubigeo ? ` · Ubigeo ${editCompanyForm.ubigeo}` : ''}
                  </span>
                  {editCompanyForm.sunatSource && (
                    <span className="text-[10px] opacity-75 font-mono">({editCompanyForm.sunatSource})</span>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Razón Social *</label>
              <Input
                required
                value={editCompanyForm.razonSocial}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, razonSocial: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nombre Comercial</label>
              <Input
                value={editCompanyForm.tradeName}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, tradeName: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/60">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">País</label>
              <Input
                value={editCompanyForm.country}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, country: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Departamento</label>
              <Input
                value={editCompanyForm.department}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, department: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Provincia</label>
              <Input
                value={editCompanyForm.province}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, province: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Distrito</label>
              <Input
                value={editCompanyForm.district}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, district: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="font-semibold text-muted-foreground block mb-1">Dirección Fiscal</label>
              <Input
                value={editCompanyForm.address}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, address: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-muted-foreground block mb-1">Ubigeo</label>
              <Input
                maxLength={6}
                placeholder="250101"
                value={editCompanyForm.ubigeo}
                onChange={(e) =>
                  setEditCompanyForm({
                    ...editCompanyForm,
                    ubigeo: e.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="font-semibold text-muted-foreground block mb-1">Código Postal</label>
              <div className="flex items-center gap-1.5">
                <Input
                  value={editCompanyForm.postalCode}
                  onChange={(e) => setEditCompanyForm({ ...editCompanyForm, postalCode: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={gpsLoadingTarget !== null}
                  onClick={() => handleCaptureGps('EDIT_COMPANY')}
                  title="Obtener Código Postal usando tu ubicación GPS"
                  className="h-9 px-2.5 text-xs font-bold border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 gap-1 shrink-0"
                >
                  {gpsLoadingTarget === 'EDIT_COMPANY' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="w-3.5 h-3.5" />
                  )}
                  <span>GPS</span>
                </Button>
              </div>
            </div>
          </div>

          {editCompanyForm.latitude != null && editCompanyForm.longitude != null && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-400 text-[10px] font-mono">
              <MapPin className="w-3 h-3 shrink-0" />
              <span>
                📍 {editCompanyForm.latitude.toFixed(4)}, {editCompanyForm.longitude.toFixed(4)}
              </span>
              {editCompanyForm.gpsSource && <span className="opacity-75">· {editCompanyForm.gpsSource}</span>}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/60">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Correo Corporativo</label>
              <Input
                type="email"
                value={editCompanyForm.email}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, email: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Teléfono</label>
              <Input
                value={editCompanyForm.phone}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, phone: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Sitio Web</label>
              <Input
                value={editCompanyForm.website}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, website: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Representante Legal / Contacto</label>
              <Input
                value={editCompanyForm.contactName}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, contactName: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Teléfono de Contacto</label>
              <Input
                value={editCompanyForm.contactPhone}
                onChange={(e) => setEditCompanyForm({ ...editCompanyForm, contactPhone: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={editCompanyForm.isActive}
              onChange={(e) => setEditCompanyForm({ ...editCompanyForm, isActive: e.target.checked })}
              className="rounded border-border"
            />
            <span className="font-semibold text-foreground">Empresa Matriz Activa</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingCompany(null)}
              disabled={isSavingCompany}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSavingCompany}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSavingCompany ? 'Guardando...' : 'Guardar Cambios'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Delete Company */}
      <Modal
        isOpen={Boolean(deletingCompany)}
        onClose={() => !isDeletingCompany && setDeletingCompany(null)}
        title="Confirmar Eliminación de Empresa Matriz"
        description="Esta acción es irreversible y eliminará la infraestructura asociada en Control Plane y Docker."
        maxWidth="md"
      >
        {deletingCompany && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 space-y-2 text-rose-600 dark:text-rose-400">
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Se eliminará permanentemente:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-xs">
                <li>
                  Empresa: <strong>{deletingCompany.razonSocial}</strong> (RUC: <code>{deletingCompany.ruc}</code>)
                </li>
                <li>
                  Sedes hoteleras asociadas: <strong>{deletingCompany.hotels?.length || 0}</strong>{' '}
                  {deletingCompany.hotels?.length > 0 && (
                    <span>({deletingCompany.hotels.map((h) => h.code).join(', ')})</span>
                  )}
                </li>
                <li>
                  Infraestructura DB:{' '}
                  {deletingCompany.container?.isDedicated ? (
                    <>
                      Contenedor Docker <code>{deletingCompany.container.name}</code> y volumen{' '}
                      <code>{deletingCompany.container.volume || `pms_company_vol_${deletingCompany.ruc}`}</code>
                    </>
                  ) : (
                    <>Bases de datos tenant de sus sedes en el servidor compartido</>
                  )}
                </li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeletingCompany(null)}
                disabled={isDeletingCompany}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleConfirmDeleteCompany}
                disabled={isDeletingCompany}
                className="font-bold gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingCompany ? 'Eliminando...' : 'Eliminar Permanentemente'}</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Edit Hotel (Sede Hotelera) */}
      <Modal
        isOpen={Boolean(editingHotel)}
        onClose={() => setEditingHotel(null)}
        title={`Editar Sede Hotelera · ${editingHotel?.name || ''}`}
        description="Modifica los parámetros operativos y metadatos de la propiedad hotelera."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveHotel} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nombre de la Sede *</label>
              <Input
                required
                value={editHotelForm.name}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, name: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Nombre Comercial</label>
              <Input
                value={editHotelForm.tradeName}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, tradeName: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Código de Sede *</label>
              <Input
                required
                value={editHotelForm.code}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, code: e.target.value.toUpperCase() })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Ciudad / Destino *</label>
              <Input
                required
                value={editHotelForm.city}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, city: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Estado Operativo</label>
              <select
                value={editHotelForm.status}
                onChange={(e) =>
                  setEditHotelForm({ ...editHotelForm, status: e.target.value as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' })
                }
                className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold focus:outline-none"
              >
                <option value="ACTIVE">ACTIVE (Operativo)</option>
                <option value="INACTIVE">INACTIVE (Inactivo)</option>
                <option value="SUSPENDED">SUSPENDED (Suspendido)</option>
              </select>
            </div>
          </div>

          <UbigeoCascadeSelector
            department={editHotelForm.department}
            province={editHotelForm.province}
            district={editHotelForm.district}
            ubigeo={editHotelForm.ubigeo}
            onChange={(next) => {
              setEditHotelForm((prev) => ({
                ...prev,
                department: next.department,
                province: next.province,
                district: next.district,
                ubigeo: next.ubigeo || '',
                postalCode:
                  next.postalCode && (next.districtChanged || !prev.postalCode.trim())
                    ? next.postalCode
                    : prev.postalCode,
              }));
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="font-semibold text-muted-foreground block mb-1">Dirección</label>
              <Input
                value={editHotelForm.address}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, address: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="font-semibold text-muted-foreground block mb-1">Código Postal</label>
              <div className="flex items-center gap-1.5">
                <Input
                  placeholder="ej. 16001"
                  value={editHotelForm.postalCode}
                  onChange={(e) => setEditHotelForm({ ...editHotelForm, postalCode: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={gpsLoadingTarget !== null}
                  onClick={() => handleCaptureGps('EDIT_HOTEL')}
                  title="Obtener Código Postal usando tu ubicación GPS"
                  className="h-9 px-2.5 text-xs font-bold border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 gap-1 shrink-0"
                >
                  {gpsLoadingTarget === 'EDIT_HOTEL' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="w-3.5 h-3.5" />
                  )}
                  <span>GPS</span>
                </Button>
              </div>
            </div>
            <div className="sm:col-span-3">
              <label className="font-semibold text-muted-foreground block mb-1">Teléfono</label>
              <Input
                value={editHotelForm.phone}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, phone: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Correo de Sede</label>
              <Input
                type="email"
                value={editHotelForm.email}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, email: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            {editHotelForm.latitude != null && editHotelForm.longitude != null && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-400 text-[10px] font-mono">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>
                  📍 {editHotelForm.latitude.toFixed(4)}, {editHotelForm.longitude.toFixed(4)}
                </span>
                {editHotelForm.gpsSource && <span className="opacity-75">· {editHotelForm.gpsSource}</span>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">Zona Horaria</label>
              <Input
                value={editHotelForm.timezone}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, timezone: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">RUC de Sede (opcional)</label>
              <Input
                maxLength={11}
                value={editHotelForm.ruc}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, ruc: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-muted-foreground block mb-1">N° Habitaciones</label>
              <Input
                type="number"
                min={1}
                value={editHotelForm.roomsCount}
                onChange={(e) => setEditHotelForm({ ...editHotelForm, roomsCount: Number(e.target.value) || 1 })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingHotel(null)}
              disabled={isSavingHotel}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSavingHotel}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSavingHotel ? 'Guardando...' : 'Guardar Sede'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Delete Hotel */}
      <Modal
        isOpen={Boolean(deletingHotel)}
        onClose={() => !isDeletingHotel && setDeletingHotel(null)}
        title="Confirmar Eliminación de Sede Hotelera"
        description="Esta acción desconectará el pool activo y eliminará la base de datos tenant de esta sede."
        maxWidth="md"
      >
        {deletingHotel && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 space-y-2 text-rose-600 dark:text-rose-400">
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Se eliminará permanentemente:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-xs">
                <li>
                  Sede: <strong>{deletingHotel.hotel.name}</strong> (<code>{deletingHotel.hotel.code}</code>)
                </li>
                <li>
                  Base de datos tenant:{' '}
                  <code>
                    {deletingHotel.hotel.database?.dbName ||
                      `pms_tenant_${deletingHotel.hotel.code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`}
                  </code>
                </li>
                <li>
                  Contenedor:{' '}
                  <code>
                    {deletingHotel.hotel.database?.containerName ||
                      deletingHotel.company.container?.name ||
                      'pms_postgres'}
                  </code>{' '}
                  (la empresa matriz y las demás sedes permanecerán intactas)
                </li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeletingHotel(null)}
                disabled={isDeletingHotel}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleConfirmDeleteHotel}
                disabled={isDeletingHotel}
                className="font-bold gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingHotel ? 'Eliminando...' : 'Eliminar Sede y BD'}</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Manage Independent Company SuperAdmins (/hotels/central/companies/:id/admins) */}
      <Modal
        isOpen={Boolean(managingAdminsCompany)}
        onClose={() => {
          setManagingAdminsCompany(null);
          resetCompanyAdminForm();
        }}
        title={`SuperAdmin Independiente · ${managingAdminsCompany?.razonSocial || ''}`}
        description="Administra las cuentas con acceso total a todas las sedes de esta empresa (aisladas de la Consola Central)."
        maxWidth="2xl"
      >
        {managingAdminsCompany && (
          <div className="space-y-5 text-xs">
            {/* Existing Company Admins List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <UserCog className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Administradores Registrados ({companyAdminsList.length})</span>
                </span>
                <Badge variant="outline" className="text-[10px] font-mono">
                  RUC {managingAdminsCompany.ruc}
                </Badge>
              </div>

              {loadingCompanyAdmins ? (
                <div className="p-6 text-center text-muted-foreground flex items-center justify-center gap-2 border border-dashed rounded-xl">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Cargando administradores de empresa...</span>
                </div>
              ) : companyAdminsList.length === 0 ? (
                <div className="p-5 text-center text-muted-foreground border border-dashed rounded-xl bg-muted/20">
                  Esta empresa aún no tiene un SuperAdmin asignado. Crea el primero abajo para administrar todas sus sedes.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {companyAdminsList.map((admin) => (
                    <div
                      key={admin.id}
                      className="p-3 rounded-xl border border-border bg-muted/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-foreground truncate">{admin.fullName}</span>
                          <Badge
                            variant={admin.role === 'COMPANY_SUPERADMIN' ? 'gold' : 'outline'}
                            className="text-[9px] font-mono"
                          >
                            {admin.role}
                          </Badge>
                          <Badge
                            variant={admin.isActive ? 'success' : 'destructive'}
                            className="text-[9px]"
                          >
                            {admin.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono truncate">
                          {admin.email}
                          {admin.phone ? ` · ${admin.phone}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditCompanyAdminClick(admin)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Editar / Clave</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleCompanyAdminActive(admin)}
                          className="h-7 px-2 text-[11px]"
                        >
                          {admin.isActive ? 'Desactivar' : 'Activar'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeleteCompanyAdmin(admin)}
                          className="h-7 px-2 text-[11px] border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Create or Edit Form */}
            <form
              onSubmit={handleSubmitCompanyAdmin}
              className="space-y-3.5 p-4 rounded-xl border border-indigo-500/25 bg-indigo-500/5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {editingCompanyAdminId
                    ? 'Editar SuperAdmin / Restablecer Contraseña'
                    : 'Registrar Nuevo SuperAdmin de Empresa'}
                </span>
                {editingCompanyAdminId && (
                  <button
                    type="button"
                    onClick={resetCompanyAdminForm}
                    className="text-[11px] text-muted-foreground hover:text-foreground underline"
                  >
                    Cancelar edición
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Nombre Completo *</label>
                  <Input
                    required
                    placeholder="ej. Carlos Mendoza"
                    value={companyAdminForm.fullName}
                    onChange={(e) => setCompanyAdminForm({ ...companyAdminForm, fullName: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Correo de Acceso *</label>
                  <Input
                    required
                    type="email"
                    placeholder="superadmin@empresa.com"
                    value={companyAdminForm.email}
                    onChange={(e) => setCompanyAdminForm({ ...companyAdminForm, email: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Rol de Empresa</label>
                  <select
                    value={companyAdminForm.role}
                    onChange={(e) =>
                      setCompanyAdminForm({
                        ...companyAdminForm,
                        role: e.target.value as 'COMPANY_SUPERADMIN' | 'COMPANY_ADMIN',
                      })
                    }
                    className="w-full h-9 rounded-md border border-input bg-background text-foreground px-3 text-xs font-semibold focus:outline-none"
                  >
                    <option value="COMPANY_SUPERADMIN">COMPANY_SUPERADMIN</option>
                    <option value="COMPANY_ADMIN">COMPANY_ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">Teléfono</label>
                  <Input
                    placeholder="+51 987 654 321"
                    value={companyAdminForm.phone}
                    onChange={(e) => setCompanyAdminForm({ ...companyAdminForm, phone: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground block mb-1">
                    {editingCompanyAdminId ? 'Nueva Contraseña (opcional)' : 'Contraseña (mín. 8) *'}
                  </label>
                  <div className="flex items-center gap-1">
                    <div className="relative flex-1">
                      <Input
                        required={!editingCompanyAdminId}
                        type={showModalAdminPassword ? 'text' : 'password'}
                        minLength={8}
                        placeholder={editingCompanyAdminId ? 'Dejar vacío para mantener' : '••••••••'}
                        value={companyAdminForm.password}
                        onChange={(e) => setCompanyAdminForm({ ...companyAdminForm, password: e.target.value })}
                        className="h-9 text-xs font-mono pr-7"
                      />
                      <button
                        type="button"
                        onClick={() => setShowModalAdminPassword((prev) => !prev)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showModalAdminPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCompanyAdminForm((prev) => ({ ...prev, password: generateStrongPassword() }));
                        setShowModalAdminPassword(true);
                      }}
                      title="Generar contraseña segura"
                      className="h-9 px-2 border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 shrink-0"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={companyAdminForm.isActive}
                    onChange={(e) => setCompanyAdminForm({ ...companyAdminForm, isActive: e.target.checked })}
                    className="rounded border-border"
                  />
                  <span className="font-semibold text-foreground">Cuenta Activa</span>
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={savingCompanyAdmin}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {savingCompanyAdmin
                      ? 'Guardando...'
                      : editingCompanyAdminId
                      ? 'Actualizar SuperAdmin'
                      : 'Crear SuperAdmin Empresa'}
                  </span>
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}