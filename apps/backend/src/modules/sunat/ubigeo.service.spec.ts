import { UbigeoService, normalizeGeoText } from './ubigeo.service';

describe('UbigeoService (Peru INEI Cascade: Department -> Province -> District)', () => {
  const departmentsFixture = [
    { code: '01', name: 'Amazonas', postal_prefix: '01001' },
    { code: '02', name: 'Áncash', postal_prefix: '02001' },
    { code: '08', name: 'Cusco', postal_prefix: '08002' },
    { code: '15', name: 'Lima', postal_prefix: '15001' },
    { code: '22', name: 'San Martín', postal_prefix: '22001' },
    { code: '25', name: 'Ucayali', postal_prefix: '25001' },
  ];

  const provincesFixture = [
    { code: '1501', department_code: '15', name: 'Lima' },
    { code: '2209', department_code: '22', name: 'San Martín' },
    { code: '2501', department_code: '25', name: 'Coronel Portillo' },
    { code: '2502', department_code: '25', name: 'Atalaya' },
    { code: '2503', department_code: '25', name: 'Padre Abad' },
    { code: '2504', department_code: '25', name: 'Purús' },
  ];

  const districtsFixture = [
    { code: '150122', province_code: '1501', department_code: '15', name: 'Miraflores', postal_code: '15074' },
    { code: '220901', province_code: '2209', department_code: '22', name: 'Tarapoto', postal_code: '22201' },
    { code: '250101', province_code: '2501', department_code: '25', name: 'Callería', postal_code: '25001' },
    { code: '250102', province_code: '2501', department_code: '25', name: 'Campoverde', postal_code: '25001' },
    { code: '250105', province_code: '2501', department_code: '25', name: 'Yarinacocha', postal_code: '25004' },
    { code: '250107', province_code: '2501', department_code: '25', name: 'Manantay', postal_code: '25002' },
  ];

  let service: UbigeoService;
  let mockControlPrisma: any;

  beforeEach(() => {
    mockControlPrisma = {
      ubigeoDepartment: {
        findMany: jest.fn().mockResolvedValue(departmentsFixture),
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(departmentsFixture.find((d) => d.code === where.code) ?? null),
        ),
      },
      ubigeoProvince: {
        findMany: jest.fn(({ where } = {}) =>
          Promise.resolve(
            where?.department_code
              ? provincesFixture.filter((p) => p.department_code === where.department_code)
              : provincesFixture,
          ),
        ),
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(provincesFixture.find((p) => p.code === where.code) ?? null),
        ),
      },
      ubigeoDistrict: {
        findMany: jest.fn(({ where } = {}) =>
          Promise.resolve(
            where?.province_code
              ? districtsFixture.filter((d) => d.province_code === where.province_code)
              : where?.department_code
                ? districtsFixture.filter((d) => d.department_code === where.department_code)
                : districtsFixture,
          ),
        ),
        findUnique: jest.fn(({ where }) =>
          Promise.resolve(districtsFixture.find((d) => d.code === where.code) ?? null),
        ),
      },
    };

    const mockConnectionManager: any = {
      getControlClient: () => mockControlPrisma,
    };

    service = new UbigeoService(mockConnectionManager);
  });

  describe('normalizeGeoText', () => {
    it('strips Spanish diacritics and normalizes case/spacing', () => {
      expect(normalizeGeoText('  Callería  ')).toBe('calleria');
      expect(normalizeGeoText('Áncash')).toBe('ancash');
      expect(normalizeGeoText('San   Martín')).toBe('san martin');
    });
  });

  describe('getDepartments', () => {
    it('returns departments sorted alphabetically in Spanish locale (Áncash between Amazonas and Cusco)', async () => {
      const list = await service.getDepartments();
      expect(list.map((d) => d.name)).toEqual([
        'Amazonas',
        'Áncash',
        'Cusco',
        'Lima',
        'San Martín',
        'Ucayali',
      ]);
      expect(list[5]).toEqual({ code: '25', name: 'Ucayali', postalPrefix: '25001' });
    });

    it('filters departments accent-insensitively', async () => {
      const ancash = await service.getDepartments('ancash');
      expect(ancash).toHaveLength(1);
      expect(ancash[0].code).toBe('02');

      const sanMartin = await service.getDepartments('SAN MARTIN');
      expect(sanMartin).toHaveLength(1);
      expect(sanMartin[0].code).toBe('22');
    });
  });

  describe('getProvinces (strict cascade)', () => {
    it('returns empty array strictly when no department is provided', async () => {
      expect(await service.getProvinces({})).toEqual([]);
      expect(await service.getProvinces({ search: 'Coronel' })).toEqual([]);
    });

    it('returns only provinces belonging to the selected departmentCode with accent-insensitive filter', async () => {
      const allUcayali = await service.getProvinces({ departmentCode: '25' });
      expect(allUcayali.map((p) => p.code)).toEqual(['2502', '2501', '2503', '2504']); // sorted alphabetically

      const filtered = await service.getProvinces({ departmentCode: '25', search: 'purus' });
      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toEqual({ code: '2504', departmentCode: '25', name: 'Purús' });
    });

    it('resolves departmentName accent-insensitively', async () => {
      const provs = await service.getProvinces({ departmentName: 'San Martin' });
      expect(provs).toHaveLength(1);
      expect(provs[0].code).toBe('2209');
    });
  });

  describe('getDistricts (strict cascade)', () => {
    it('returns empty array strictly when no province is provided', async () => {
      expect(await service.getDistricts({})).toEqual([]);
      expect(await service.getDistricts({ departmentCode: '25' })).toEqual([]);
    });

    it('returns only districts belonging to the selected provinceCode with postalCode and accent-insensitive filter', async () => {
      const all = await service.getDistricts({ provinceCode: '2501' });
      expect(all).toHaveLength(4);
      expect(all.find((d) => d.code === '250101')).toEqual({
        code: '250101',
        provinceCode: '2501',
        departmentCode: '25',
        name: 'Callería',
        postalCode: '25001',
      });

      const filtered = await service.getDistricts({ provinceCode: '2501', search: 'calleria' });
      expect(filtered).toHaveLength(1);
      expect(filtered[0].code).toBe('250101');
    });

    it('resolves provinceName scoped by departmentCode', async () => {
      const districts = await service.getDistricts({
        departmentCode: '25',
        provinceName: 'Coronel Portillo',
        search: 'yarina',
      });
      expect(districts).toHaveLength(1);
      expect(districts[0].code).toBe('250105');
      expect(districts[0].postalCode).toBe('25004');
    });
  });

  describe('resolve', () => {
    it('resolves accent-insensitive department/province/district to exact INEI codes and postalCode', async () => {
      const res = await service.resolve({
        department: 'Ucayali',
        province: 'Coronel Portillo',
        district: 'Calleria',
      });

      expect(res).toEqual({
        department: { code: '25', name: 'Ucayali' },
        province: { code: '2501', name: 'Coronel Portillo' },
        district: { code: '250101', name: 'Callería', postalCode: '25001' },
      });
    });

    it('handles Nominatim-style department/province prefixes (Lima Metropolitana)', async () => {
      const res = await service.resolve({
        department: 'Departamento de Lima',
        province: 'Lima Metropolitana',
        district: 'Miraflores',
      });

      expect(res).toEqual({
        department: { code: '15', name: 'Lima' },
        province: { code: '1501', name: 'Lima' },
        district: { code: '150122', name: 'Miraflores', postalCode: '15074' },
      });
    });

    it('infers parent province when GPS returns city name instead of INEI province name', async () => {
      const res = await service.resolve({
        department: 'Ucayali',
        province: 'Pucallpa',
        district: 'Calleria',
      });

      expect(res).toEqual({
        department: { code: '25', name: 'Ucayali' },
        province: { code: '2501', name: 'Coronel Portillo' },
        district: { code: '250101', name: 'Callería', postalCode: '25001' },
      });
    });

    it('resolves directly by 6-digit ubigeo code', async () => {
      const res = await service.resolve({ ubigeo: '250101' });

      expect(res).toEqual({
        department: { code: '25', name: 'Ucayali' },
        province: { code: '2501', name: 'Coronel Portillo' },
        district: { code: '250101', name: 'Callería', postalCode: '25001' },
      });
    });
  });
});
