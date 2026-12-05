import { Injectable, Logger } from '@nestjs/common';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';

export interface UbigeoDepartmentDto {
  code: string;
  name: string;
  postalPrefix: string | null;
}

export interface UbigeoProvinceDto {
  code: string;
  departmentCode: string;
  name: string;
}

export interface UbigeoDistrictDto {
  code: string;
  provinceCode: string;
  departmentCode: string;
  name: string;
  postalCode: string | null;
}

export interface UbigeoResolveResult {
  department: { code: string; name: string } | null;
  province: { code: string; name: string } | null;
  district: { code: string; name: string; postalCode: string | null } | null;
}

export function normalizeGeoText(input?: string | null): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cleanDepartmentAlias(input?: string | null): string {
  const norm = normalizeGeoText(input)
    .replace(/^departamento\s+de\s+/, '')
    .replace(/^region\s+de\s+/, '')
    .replace(/^region\s+/, '')
    .replace(/^provincia\s+constitucional\s+del\s+/, '')
    .replace(/^provincia\s+de\s+/, '')
    .trim();

  if (norm === 'cuzco') return 'cusco';
  if (norm === 'lima metropolitana' || norm === 'lima provincias' || norm === 'municipalidad metropolitana de lima') {
    return 'lima';
  }
  return norm;
}

function cleanProvinceAlias(input?: string | null): string {
  const norm = normalizeGeoText(input)
    .replace(/^provincia\s+de\s+/, '')
    .replace(/^provincia\s+constitucional\s+del\s+/, '')
    .replace(/^municipalidad\s+metropolitana\s+de\s+/, '')
    .trim();

  if (norm === 'cuzco') return 'cusco';
  if (norm === 'lima metropolitana' || norm === 'metropolitan municipality of lima') {
    return 'lima';
  }
  return norm;
}

function cleanDistrictAlias(input?: string | null): string {
  const norm = normalizeGeoText(input)
    .replace(/^distrito\s+de\s+/, '')
    .trim();

  if (norm === 'cuzco') return 'cusco';
  return norm;
}

function matchByNormalizedName<T extends { name: string }>(
  items: T[],
  rawTarget: string,
  cleaner: (val?: string | null) => string,
): T | null {
  const target = cleaner(rawTarget);
  if (!target) return null;

  // 1. Exact normalized match
  const exact = items.find((item) => normalizeGeoText(item.name) === target);
  if (exact) return exact;

  // 2. Cleaned alias exact match
  const aliasExact = items.find((item) => cleaner(item.name) === target);
  if (aliasExact) return aliasExact;

  // 3. Starts-with match
  const startsWith = items.find((item) => normalizeGeoText(item.name).startsWith(target));
  if (startsWith) return startsWith;

  // 4. Substring fallback (prefer shortest match to avoid false positives)
  const contains = items
    .filter((item) => {
      const norm = normalizeGeoText(item.name);
      return norm.includes(target) || target.includes(norm);
    })
    .sort((a, b) => a.name.length - b.name.length);

  return contains[0] ?? null;
}

@Injectable()
export class UbigeoService {
  private readonly logger = new Logger(UbigeoService.name);

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  private getControlClient(): any {
    return this.connectionManager.getControlClient();
  }

  async getDepartments(search?: string): Promise<UbigeoDepartmentDto[]> {
    const controlPrisma = this.getControlClient();
    if (!controlPrisma?.ubigeoDepartment?.findMany) {
      return [];
    }

    const rows: any[] = await controlPrisma.ubigeoDepartment.findMany({
      orderBy: { name: 'asc' },
    });

    const mapped: UbigeoDepartmentDto[] = rows
      .map((d) => ({
        code: d.code,
        name: d.name,
        postalPrefix: d.postal_prefix ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

    const q = normalizeGeoText(search);
    if (!q) return mapped;

    return mapped.filter(
      (d) => normalizeGeoText(d.name).includes(q) || d.code.toLowerCase().includes(q),
    );
  }

  async getProvinces(params: {
    departmentCode?: string;
    departmentName?: string;
    search?: string;
  }): Promise<UbigeoProvinceDto[]> {
    const controlPrisma = this.getControlClient();
    if (!controlPrisma?.ubigeoProvince?.findMany) {
      return [];
    }

    let deptCode = (params.departmentCode || '').trim();
    if (!deptCode && params.departmentName?.trim()) {
      const departments = await this.getDepartments();
      const matched = matchByNormalizedName(
        departments,
        params.departmentName,
        cleanDepartmentAlias,
      );
      if (matched) {
        deptCode = matched.code;
      }
    }

    if (!deptCode) {
      return [];
    }

    const rows: any[] = await controlPrisma.ubigeoProvince.findMany({
      where: { department_code: deptCode },
      orderBy: { name: 'asc' },
    });

    const mapped: UbigeoProvinceDto[] = rows
      .map((p) => ({
        code: p.code,
        departmentCode: p.department_code,
        name: p.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

    const q = normalizeGeoText(params.search);
    if (!q) return mapped;

    return mapped.filter(
      (p) => normalizeGeoText(p.name).includes(q) || p.code.toLowerCase().includes(q),
    );
  }

  async getDistricts(params: {
    provinceCode?: string;
    departmentCode?: string;
    provinceName?: string;
    search?: string;
  }): Promise<UbigeoDistrictDto[]> {
    const controlPrisma = this.getControlClient();
    if (!controlPrisma?.ubigeoDistrict?.findMany) {
      return [];
    }

    let provCode = (params.provinceCode || '').trim();
    if (!provCode && params.provinceName?.trim()) {
      const whereClause: any = {};
      if (params.departmentCode?.trim()) {
        whereClause.department_code = params.departmentCode.trim();
      }
      const provinces: any[] = controlPrisma?.ubigeoProvince?.findMany
        ? await controlPrisma.ubigeoProvince.findMany({ where: whereClause })
        : [];
      const matched = matchByNormalizedName(
        provinces,
        params.provinceName,
        cleanProvinceAlias,
      );
      if (matched) {
        provCode = matched.code;
      }
    }

    if (!provCode) {
      return [];
    }

    const rows: any[] = await controlPrisma.ubigeoDistrict.findMany({
      where: { province_code: provCode },
      orderBy: { name: 'asc' },
    });

    const mapped: UbigeoDistrictDto[] = rows
      .map((d) => ({
        code: d.code,
        provinceCode: d.province_code,
        departmentCode: d.department_code,
        name: d.name,
        postalCode: d.postal_code ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

    const q = normalizeGeoText(params.search);
    if (!q) return mapped;

    return mapped.filter(
      (d) =>
        normalizeGeoText(d.name).includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.postalCode && d.postalCode.toLowerCase().includes(q)),
    );
  }

  async resolve(params: {
    ubigeo?: string;
    department?: string;
    province?: string;
    district?: string;
  }): Promise<UbigeoResolveResult> {
    const controlPrisma = this.getControlClient();
    const empty: UbigeoResolveResult = {
      department: null,
      province: null,
      district: null,
    };

    if (!controlPrisma?.ubigeoDepartment?.findMany) {
      return empty;
    }

    // Fast path: 6-digit Ubigeo code
    const cleanUbigeo = (params.ubigeo || '').replace(/\D/g, '');
    if (cleanUbigeo.length === 6 && controlPrisma?.ubigeoDistrict?.findUnique) {
      try {
        const dist = await controlPrisma.ubigeoDistrict.findUnique({
          where: { code: cleanUbigeo },
        });
        if (dist) {
          const [dept, prov] = await Promise.all([
            controlPrisma.ubigeoDepartment?.findUnique
              ? controlPrisma.ubigeoDepartment.findUnique({
                  where: { code: dist.department_code },
                })
              : null,
            controlPrisma.ubigeoProvince?.findUnique
              ? controlPrisma.ubigeoProvince.findUnique({
                  where: { code: dist.province_code },
                })
              : null,
          ]);

          return {
            department: dept ? { code: dept.code, name: dept.name } : null,
            province: prov ? { code: prov.code, name: prov.name } : null,
            district: {
              code: dist.code,
              name: dist.name,
              postalCode: dist.postal_code ?? null,
            },
          };
        }
      } catch (err: any) {
        this.logger.debug(`Ubigeo direct code resolve fallback: ${err?.message}`);
      }
    }

    // 1. Resolve Department
    const departments = await this.getDepartments();
    let matchedDept = params.department?.trim()
      ? matchByNormalizedName(departments, params.department, cleanDepartmentAlias)
      : null;

    // 2. Resolve Province within Department
    let matchedProv: UbigeoProvinceDto | null = null;
    if (matchedDept && params.province?.trim()) {
      const provinces = await this.getProvinces({ departmentCode: matchedDept.code });
      matchedProv = matchByNormalizedName(provinces, params.province, cleanProvinceAlias);
    }

    // 3. Resolve District within Province
    let matchedDist: UbigeoDistrictDto | null = null;
    if (matchedProv && params.district?.trim()) {
      const districts = await this.getDistricts({ provinceCode: matchedProv.code });
      matchedDist = matchByNormalizedName(districts, params.district, cleanDistrictAlias);
    }

    // 4. Fallback for GPS/Nominatim responses where province name might be a city (e.g. "Pucallpa")
    //    or omitted, while department + district (or province-as-district) were provided:
    if (matchedDept && !matchedDist && (params.district?.trim() || params.province?.trim())) {
      const deptDistricts: any[] = controlPrisma?.ubigeoDistrict?.findMany
        ? await controlPrisma.ubigeoDistrict.findMany({
            where: { department_code: matchedDept.code },
          })
        : [];

      const candidateName = params.district?.trim() || params.province?.trim() || '';
      const inferred = matchByNormalizedName(deptDistricts, candidateName, cleanDistrictAlias);
      if (inferred) {
        matchedDist = {
          code: inferred.code,
          provinceCode: inferred.province_code,
          departmentCode: inferred.department_code,
          name: inferred.name,
          postalCode: inferred.postal_code ?? null,
        };
        if (!matchedProv) {
          const provinces = await this.getProvinces({ departmentCode: matchedDept.code });
          matchedProv = provinces.find((p) => p.code === inferred.province_code) ?? null;
        }
      }
    }

    return {
      department: matchedDept ? { code: matchedDept.code, name: matchedDept.name } : null,
      province: matchedProv ? { code: matchedProv.code, name: matchedProv.name } : null,
      district: matchedDist
        ? {
            code: matchedDist.code,
            name: matchedDist.name,
            postalCode: matchedDist.postalCode,
          }
        : null,
    };
  }
}
