'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { SearchableSelect, SearchableSelectOption } from '../ui/searchable-select';
import {
  UbigeoDepartmentItem,
  UbigeoProvinceItem,
  UbigeoDistrictItem,
  fetchUbigeoDepartments,
  fetchUbigeoProvinces,
  fetchUbigeoDistricts,
  resolveUbigeoByNames,
} from '../../lib/sunat-geo';

export interface UbigeoCascadeValue {
  department: string;
  province: string;
  district: string;
  ubigeo?: string;
  postalCode?: string;
  /** True only when the user explicitly picked a district from the dropdown */
  districtChanged?: boolean;
}

export interface UbigeoCascadeSelectorProps {
  department: string;
  province: string;
  district: string;
  ubigeo?: string;
  onChange: (next: UbigeoCascadeValue) => void;
  disabled?: boolean;
  className?: string;
}

// Lightweight module-level caches for instant modal reopening
let cachedDepartments: UbigeoDepartmentItem[] | null = null;
const cachedProvincesByDept = new Map<string, UbigeoProvinceItem[]>();
const cachedDistrictsByProv = new Map<string, UbigeoDistrictItem[]>();

function norm(s?: string | null): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function UbigeoCascadeSelector({
  department,
  province,
  district,
  ubigeo,
  onChange,
  disabled = false,
  className = '',
}: UbigeoCascadeSelectorProps) {
  const [departments, setDepartments] = useState<UbigeoDepartmentItem[]>(cachedDepartments || []);
  const [provinces, setProvinces] = useState<UbigeoProvinceItem[]>([]);
  const [districts, setDistricts] = useState<UbigeoDistrictItem[]>([]);

  const [loadingDepts, setLoadingDepts] = useState(!cachedDepartments);
  const [loadingProvs, setLoadingProvs] = useState(false);
  const [loadingDists, setLoadingDists] = useState(false);

  const [selectedDeptCode, setSelectedDeptCode] = useState('');
  const [selectedProvCode, setSelectedProvCode] = useState('');
  const [selectedDistCode, setSelectedDistCode] = useState('');

  const provSeqRef = useRef(0);
  const distSeqRef = useRef(0);
  const resolveSeqRef = useRef(0);
  // Tracks the last signature emitted internally so we don't re-run /resolve unnecessarily
  const lastEmittedSigRef = useRef<string>('');

  // 1. Load all 25 Peruvian departments once
  useEffect(() => {
    let active = true;
    if (cachedDepartments && cachedDepartments.length > 0) {
      setDepartments(cachedDepartments);
      setLoadingDepts(false);
      return;
    }
    setLoadingDepts(true);
    fetchUbigeoDepartments()
      .then((list) => {
        if (!active) return;
        cachedDepartments = list;
        setDepartments(list);
      })
      .catch(() => {
        if (!active) return;
        setDepartments([]);
      })
      .finally(() => {
        if (active) setLoadingDepts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadProvincesForDept = async (deptCode: string): Promise<UbigeoProvinceItem[]> => {
    if (!deptCode) {
      setProvinces([]);
      return [];
    }
    const cached = cachedProvincesByDept.get(deptCode);
    if (cached) {
      setProvinces(cached);
      return cached;
    }
    const seq = ++provSeqRef.current;
    setLoadingProvs(true);
    try {
      const list = await fetchUbigeoProvinces(deptCode);
      cachedProvincesByDept.set(deptCode, list);
      if (seq === provSeqRef.current) {
        setProvinces(list);
      }
      return list;
    } catch {
      if (seq === provSeqRef.current) {
        setProvinces([]);
      }
      return [];
    } finally {
      if (seq === provSeqRef.current) {
        setLoadingProvs(false);
      }
    }
  };

  const loadDistrictsForProv = async (provCode: string): Promise<UbigeoDistrictItem[]> => {
    if (!provCode) {
      setDistricts([]);
      return [];
    }
    const cached = cachedDistrictsByProv.get(provCode);
    if (cached) {
      setDistricts(cached);
      return cached;
    }
    const seq = ++distSeqRef.current;
    setLoadingDists(true);
    try {
      const list = await fetchUbigeoDistricts(provCode);
      cachedDistrictsByProv.set(provCode, list);
      if (seq === distSeqRef.current) {
        setDistricts(list);
      }
      return list;
    } catch {
      if (seq === distSeqRef.current) {
        setDistricts([]);
      }
      return [];
    } finally {
      if (seq === distSeqRef.current) {
        setLoadingDists(false);
      }
    }
  };

  // 2. Hydrate from external props (Edit Hotel Modal or GPS button)
  useEffect(() => {
    const extSig = `${norm(department)}|${norm(province)}|${norm(district)}`;
    if (extSig === lastEmittedSigRef.current) {
      return;
    }

    // If all cleared externally (e.g. modal reset)
    if (!department.trim() && !province.trim() && !district.trim()) {
      resolveSeqRef.current += 1;
      setSelectedDeptCode('');
      setSelectedProvCode('');
      setSelectedDistCode('');
      setProvinces([]);
      setDistricts([]);
      lastEmittedSigRef.current = extSig;
      return;
    }

    const seq = ++resolveSeqRef.current;
    (async () => {
      try {
        const resolved = await resolveUbigeoByNames({
          department,
          province,
          district,
        });
        if (seq !== resolveSeqRef.current) return;

        const deptCode = resolved.department?.code || '';
        const provCode = resolved.province?.code || '';
        const distCode = resolved.district?.code || '';

        setSelectedDeptCode(deptCode);
        if (deptCode) {
          await loadProvincesForDept(deptCode);
        } else {
          setProvinces([]);
        }
        if (seq !== resolveSeqRef.current) return;

        setSelectedProvCode(provCode);
        if (provCode) {
          await loadDistrictsForProv(provCode);
        } else {
          setDistricts([]);
        }
        if (seq !== resolveSeqRef.current) return;

        setSelectedDistCode(distCode);
        lastEmittedSigRef.current = extSig;
      } catch {
        // Silent fallback: keep current state
      }
    })();
  }, [department, province, district]);

  const departmentOptions = useMemo<SearchableSelectOption[]>(
    () =>
      departments.map((d) => ({
        value: d.code,
        label: d.name,
        sublabel: `Código ${d.code}`,
      })),
    [departments],
  );

  const provinceOptions = useMemo<SearchableSelectOption[]>(
    () =>
      provinces.map((p) => ({
        value: p.code,
        label: p.name,
        sublabel: `Ubigeo ${p.code}`,
      })),
    [provinces],
  );

  const districtOptions = useMemo<SearchableSelectOption[]>(
    () =>
      districts.map((d) => ({
        value: d.code,
        label: d.name,
        sublabel: d.postalCode ? `Ubigeo ${d.code} · CP ${d.postalCode}` : `Ubigeo ${d.code}`,
      })),
    [districts],
  );

  const handleDepartmentChange = (deptCode: string) => {
    const dept = departments.find((d) => d.code === deptCode) || null;
    const nextDeptName = dept?.name || '';

    // Strict cascade reset: changing or clearing department ALWAYS clears Province, District & Ubigeo
    setSelectedDeptCode(deptCode);
    setSelectedProvCode('');
    setSelectedDistCode('');
    setDistricts([]);

    lastEmittedSigRef.current = `${norm(nextDeptName)}||`;
    onChange({
      department: nextDeptName,
      province: '',
      district: '',
      ubigeo: '',
      postalCode: undefined,
      districtChanged: false,
    });

    if (deptCode) {
      void loadProvincesForDept(deptCode);
    } else {
      setProvinces([]);
    }
  };

  const handleProvinceChange = (provCode: string) => {
    const dept = departments.find((d) => d.code === selectedDeptCode) || null;
    const prov = provinces.find((p) => p.code === provCode) || null;
    const nextDeptName = dept?.name || department;
    const nextProvName = prov?.name || '';

    // Strict cascade reset: changing or clearing province ALWAYS clears District & Ubigeo
    setSelectedProvCode(provCode);
    setSelectedDistCode('');

    lastEmittedSigRef.current = `${norm(nextDeptName)}|${norm(nextProvName)}|`;
    onChange({
      department: nextDeptName,
      province: nextProvName,
      district: '',
      ubigeo: '',
      postalCode: undefined,
      districtChanged: false,
    });

    if (provCode) {
      void loadDistrictsForProv(provCode);
    } else {
      setDistricts([]);
    }
  };

  const handleDistrictChange = (distCode: string) => {
    const dept = departments.find((d) => d.code === selectedDeptCode) || null;
    const prov = provinces.find((p) => p.code === selectedProvCode) || null;
    const dist = districts.find((d) => d.code === distCode) || null;

    const nextDeptName = dept?.name || department;
    const nextProvName = prov?.name || province;
    const nextDistName = dist?.name || '';

    setSelectedDistCode(distCode);
    lastEmittedSigRef.current = `${norm(nextDeptName)}|${norm(nextProvName)}|${norm(nextDistName)}`;
    onChange({
      department: nextDeptName,
      province: nextProvName,
      district: nextDistName,
      ubigeo: dist?.code || '',
      postalCode: dist?.postalCode || '',
      districtChanged: Boolean(dist),
    });
  };

  // Strict cascading disable flags
  const isProvinceDisabled = disabled || !selectedDeptCode;
  const isDistrictDisabled = disabled || !selectedDeptCode || !selectedProvCode;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="font-semibold text-muted-foreground block mb-1">
            Departamento
          </label>
          <SearchableSelect
            options={departmentOptions}
            value={selectedDeptCode}
            onChange={handleDepartmentChange}
            placeholder="Seleccionar departamento..."
            searchPlaceholder="Buscar departamento (ej. Ucayali)..."
            emptyMessage="Sin departamentos coincidentes"
            disabled={disabled}
            loading={loadingDepts}
          />
        </div>

        <div>
          <label className="font-semibold text-muted-foreground block mb-1">
            Provincia
          </label>
          <SearchableSelect
            options={provinceOptions}
            value={selectedProvCode}
            onChange={handleProvinceChange}
            placeholder="Seleccionar provincia..."
            searchPlaceholder="Buscar provincia..."
            emptyMessage="Sin provincias coincidentes"
            disabled={isProvinceDisabled}
            lockedHint="Elige un departamento primero"
            loading={loadingProvs}
          />
        </div>

        <div>
          <label className="font-semibold text-muted-foreground block mb-1">
            Distrito
          </label>
          <SearchableSelect
            options={districtOptions}
            value={selectedDistCode}
            onChange={handleDistrictChange}
            placeholder="Seleccionar distrito..."
            searchPlaceholder="Buscar distrito..."
            emptyMessage="Sin distritos coincidentes"
            disabled={isDistrictDisabled}
            lockedHint={
              !selectedDeptCode
                ? 'Elige departamento y provincia'
                : 'Elige una provincia primero'
            }
            loading={loadingDists}
          />
        </div>
      </div>

      {ubigeo && (
        <div className="text-[10px] font-mono text-muted-foreground">
          Ubigeo INEI seleccionado: <strong className="text-foreground">{ubigeo}</strong>
        </div>
      )}
    </div>
  );
}
