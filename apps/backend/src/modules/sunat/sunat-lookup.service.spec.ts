import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  isValidPeruvianDni,
  isValidPeruvianRuc,
  resolvePeruPostalCode,
  SunatLookupService,
} from './sunat-lookup.service';

describe('SunatLookupService (Peruvian RUC Modulo 11, RENIEC DNI, SUNAT Lookup & GPS Reverse Geocoding)', () => {
  let service: SunatLookupService;
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.RENIEC_CONSULTA_DNI_API_URL;
    delete process.env.CONSULTA_DOCUMENTOS_TOKEN;
    delete process.env.RENIEC_DNI_API_TOKEN;
    delete process.env.APIS_NET_PE_TOKEN;
    delete process.env.SUNAT_RUC_API_TOKEN;
    delete process.env.DECOLECTA_API_TOKEN;
    service = new SunatLookupService();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
  });

  describe('isValidPeruvianRuc (Modulo 11)', () => {
    it('should validate genuine SUNAT RUCs (20131312955 SUNAT, 20100047218 BCP)', () => {
      expect(isValidPeruvianRuc('20131312955')).toBe(true);
      expect(isValidPeruvianRuc('20100047218')).toBe(true);
    });

    it('should reject invalid prefix, wrong length, non-numeric, or bad Modulo 11 check digit', () => {
      expect(isValidPeruvianRuc('12345678901')).toBe(false); // bad prefix 12
      expect(isValidPeruvianRuc('20131312956')).toBe(false); // wrong check digit (expected 5)
      expect(isValidPeruvianRuc('2013131295')).toBe(false);  // 10 digits
      expect(isValidPeruvianRuc('2013131295A')).toBe(false); // non-numeric
      expect(isValidPeruvianRuc('')).toBe(false);
    });
  });

  describe('resolvePeruPostalCode (MTC Peru enrichment)', () => {
    it('should resolve exact district ubigeo and department fallback codes', () => {
      expect(resolvePeruPostalCode('250101', 'Ucayali', 'Callería')).toBe('25001');
      expect(resolvePeruPostalCode('150122', 'Lima', 'Miraflores')).toBe('15074');
      expect(resolvePeruPostalCode('080101', 'Cusco', 'Cusco')).toBe('08002');
      expect(resolvePeruPostalCode(null, 'Ucayali', 'Pucallpa')).toBe('25001');
      expect(resolvePeruPostalCode(null, 'Loreto', null)).toBe('16001');
    });
  });

  describe('lookupRuc', () => {
    it('should throw BadRequestException immediately for invalid Modulo 11 RUC without calling fetch', async () => {
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as any;

      await expect(service.lookupRuc('12345678901')).rejects.toThrow(BadRequestException);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should fetch SUNAT RUC data, enrich MTC postalCode, and cache for subsequent calls', async () => {
      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            nombre: 'BANCO DE CREDITO DEL PERU',
            estado: 'ACTIVO',
            condicion: 'HABIDO',
            direccion: 'CAL. CENTENARIO NRO. 156 URB. LAS LADERAS DE MELGAREJO',
            ubigeo: '150114',
            departamento: 'LIMA',
            provincia: 'LIMA',
            distrito: 'LA MOLINA',
          }),
      });
      global.fetch = fetchSpy as any;

      const first = await service.lookupRuc('20100047218');
      expect(first.ruc).toBe('20100047218');
      expect(first.razonSocial).toBe('BANCO DE CREDITO DEL PERU');
      expect(first.estado).toBe('ACTIVO');
      expect(first.condicion).toBe('HABIDO');
      expect(first.department).toBe('Lima');
      expect(first.province).toBe('Lima');
      expect(first.district).toBe('La Molina');
      expect(first.ubigeo).toBe('150114');
      expect(first.postalCode).toBe('15026');
      expect(first.cached).toBe(false);

      // 2nd call hits 24h cache without extra HTTP call
      const second = await service.lookupRuc('20100047218');
      expect(second.cached).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException when all SUNAT providers fail', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('Upstream down')) as any;

      await expect(service.lookupRuc('20131312955')).rejects.toThrow(NotFoundException);
    });

    it('should use CONSULTA_DOCUMENTOS_TOKEN as fallback token for APIS_NET_PE_V2 in lookupRuc', async () => {
      process.env.CONSULTA_DOCUMENTOS_TOKEN = 'consulta-fallback-token';
      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            nombre: 'SUNAT SUPERINTENDENCIA NACIONAL',
            estado: 'ACTIVO',
            condicion: 'HABIDO',
            ubigeo: '150101',
            departamento: 'LIMA',
            provincia: 'LIMA',
            distrito: 'LIMA',
          }),
      });
      global.fetch = fetchSpy as any;

      const res = await service.lookupRuc('20131312955');
      expect(res.source).toBe('APIS_NET_PE_V2');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.apis.net.pe/v2/sunat/ruc?numero=20131312955',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer consulta-fallback-token',
          }),
        }),
      );
    });

    it('should enrich postalCode from ubigeo_districts Control DB when available', async () => {
      const mockConnectionManager: any = {
        getControlClient: () => ({
          ubigeoDistrict: {
            findUnique: jest.fn().mockResolvedValue({
              code: '250105',
              name: 'Yarinacocha',
              postal_code: '25004',
              province: {
                code: '2501',
                name: 'Coronel Portillo',
                department: {
                  code: '25',
                  name: 'Ucayali',
                  postal_prefix: '25001',
                },
              },
            }),
          },
        }),
      };

      const dbEnrichedService = new SunatLookupService(mockConnectionManager);
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            nombre: 'HOTEL SELVA REAL S.A.C.',
            estado: 'ACTIVO',
            condicion: 'HABIDO',
            direccion: 'AV. YARINACOCHA 240',
            ubigeo: '250105',
            departamento: 'UCAYALI',
            provincia: 'CORONEL PORTILLO',
            distrito: 'YARINACOCHA',
          }),
      }) as any;

      const res = await dbEnrichedService.lookupRuc('20505670443');
      expect(res.razonSocial).toBe('HOTEL SELVA REAL S.A.C.');
      expect(res.tradeName).toBe('HOTEL SELVA REAL');
      expect(res.ubigeo).toBe('250105');
      expect(res.postalCode).toBe('25004');
    });
  });

  describe('reverseGeocode', () => {
    it('should reject out-of-range GPS coordinates', async () => {
      await expect(service.reverseGeocode(95, -77)).rejects.toThrow(BadRequestException);
      await expect(service.reverseGeocode(-12, 200)).rejects.toThrow(BadRequestException);
      await expect(service.reverseGeocode(Number.NaN, -77)).rejects.toThrow(BadRequestException);
    });

    it('should reverse geocode using Nominatim with required User-Agent and return postcode', async () => {
      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            display_name: 'Avenida Larco, Miraflores, Lima, 15074, Perú',
            address: {
              road: 'Avenida José Larco',
              house_number: '850',
              suburb: 'Miraflores',
              county: 'Lima',
              state: 'Lima',
              postcode: '15074',
              country: 'Perú',
            },
          }),
      });
      global.fetch = fetchSpy as any;

      const res = await service.reverseGeocode(-12.1191, -77.029);

      expect(res.source).toBe('NOMINATIM');
      expect(res.postalCode).toBe('15074');
      expect(res.country).toBe('Perú');
      expect(res.department).toBe('Lima');
      expect(res.district).toBe('Miraflores');
      expect(res.address).toBe('Avenida José Larco 850');
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('nominatim.openstreetmap.org/reverse'),
        expect.objectContaining({
          headers: expect.objectContaining({
            'User-Agent': expect.stringContaining('Hotel-PMS-Enterprise/2.5'),
          }),
        }),
      );
    });

    it('should fallback to BigDataCloud + MTC Peru postalCode when Nominatim fails', async () => {
      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('nominatim')) {
          return Promise.reject(new Error('Nominatim timeout'));
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              countryName: 'Peru',
              principalSubdivision: 'Ucayali',
              city: 'Pucallpa',
              locality: 'Callería',
              postcode: '',
              localityInfo: {
                administrative: [{ adminLevel: 6, name: 'Coronel Portillo' }],
              },
            }),
        });
      }) as any;

      const res = await service.reverseGeocode(-8.3791, -74.5539);

      expect(res.source).toBe('BIGDATACLOUD');
      expect(res.country).toBe('Perú');
      expect(res.department).toBe('Ucayali');
      expect(res.province).toBe('Coronel Portillo');
      expect(res.district).toBe('Callería');
      expect(res.postalCode).toBe('25001');
    });
  });

  describe('isValidPeruvianDni', () => {
    it('should validate 8-digit numeric DNIs and reject malformed inputs', () => {
      expect(isValidPeruvianDni('71234567')).toBe(true);
      expect(isValidPeruvianDni(' 01234567 ')).toBe(true);
      expect(isValidPeruvianDni('7123456')).toBe(false);
      expect(isValidPeruvianDni('712345678')).toBe(false);
      expect(isValidPeruvianDni('7123456A')).toBe(false);
      expect(isValidPeruvianDni('')).toBe(false);
    });
  });

  describe('lookupDni (RENIEC)', () => {
    it('should throw BadRequestException (400) for invalid DNI without calling fetch', async () => {
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as any;

      await expect(service.lookupDni('1234')).rejects.toThrow(BadRequestException);
      await expect(service.lookupDni('1234567A')).rejects.toThrow(BadRequestException);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should lookup DNI via APIS_NET_PE_V1 and serve subsequent calls from 24h cache', async () => {
      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            nombres: 'JUAN CARLOS',
            apellidoPaterno: 'PEREZ',
            apellidoMaterno: 'GOMEZ',
            nombre: 'JUAN CARLOS PEREZ GOMEZ',
          }),
      });
      global.fetch = fetchSpy as any;

      const first = await service.lookupDni('45678912');
      expect(first.dni).toBe('45678912');
      expect(first.nombres).toBe('JUAN CARLOS');
      expect(first.apellidoPaterno).toBe('PEREZ');
      expect(first.apellidoMaterno).toBe('GOMEZ');
      expect(first.nombreCompleto).toBe('JUAN CARLOS PEREZ GOMEZ');
      expect(first.estado).toBe('ACTIVO');
      expect(first.source).toBe('APIS_NET_PE_V1');
      expect(first.cached).toBe(false);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.apis.net.pe/v1/dni?numero=45678912',
        expect.any(Object),
      );

      const second = await service.lookupDni('45678912');
      expect(second.cached).toBe(true);
      expect(second.nombreCompleto).toBe('JUAN CARLOS PEREZ GOMEZ');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('should fallback across providers (custom -> v2 -> v1 -> decolecta) and skip placeholder URLs', async () => {
      process.env.RENIEC_CONSULTA_DNI_API_URL = 'https://placeholder.local/reniec/dni';
      process.env.RENIEC_DNI_API_TOKEN = 'v2-secret-token';
      process.env.DECOLECTA_API_TOKEN = 'decolecta-secret-token';

      const calledUrls: string[] = [];
      global.fetch = jest.fn().mockImplementation((url: string, init: any) => {
        calledUrls.push(url);
        if (url.includes('api.apis.net.pe/v2/reniec/dni')) {
          expect(init?.headers?.Authorization).toBe('Bearer v2-secret-token');
          return Promise.reject(new Error('V2 rate limit'));
        }
        if (url.includes('api.apis.net.pe/v1/dni')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ message: 'Not available' }),
          });
        }
        if (url.includes('api.decolecta.com/v1/reniec/dni')) {
          expect(init?.headers?.Authorization).toBe('Bearer decolecta-secret-token');
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                first_name: 'MARIA ELENA',
                first_last_name: 'QUISPE',
                second_last_name: 'FLORES',
                full_name: 'MARIA ELENA QUISPE FLORES',
              }),
          });
        }
        return Promise.reject(new Error(`Unexpected URL: ${url}`));
      }) as any;

      const res = await service.lookupDni('72345678');
      expect(res.source).toBe('DECOLECTA_RENIEC');
      expect(res.nombres).toBe('MARIA ELENA');
      expect(res.apellidoPaterno).toBe('QUISPE');
      expect(res.apellidoMaterno).toBe('FLORES');
      expect(res.nombreCompleto).toBe('MARIA ELENA QUISPE FLORES');
      expect(calledUrls.some((u) => u.includes('placeholder.local'))).toBe(false);
      expect(calledUrls).toEqual([
        'https://api.apis.net.pe/v2/reniec/dni?numero=72345678',
        'https://api.apis.net.pe/v1/dni?numero=72345678',
        'https://api.decolecta.com/v1/reniec/dni?numero=72345678',
      ]);
    });

    it('should support custom RENIEC_CONSULTA_DNI_API_URL ending in /dni and split nombreCompleto fallback', async () => {
      process.env.RENIEC_CONSULTA_DNI_API_URL = 'https://reniec-gateway.internal/api/dni';
      process.env.CONSULTA_DOCUMENTOS_TOKEN = 'custom-token-123';

      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            nombreCompleto: 'LUIS ALBERTO VARGAS MENDOZA',
          }),
      });
      global.fetch = fetchSpy as any;

      const res = await service.lookupDni('10203040');
      expect(res.source).toBe('RENIEC_CUSTOM_API');
      expect(res.nombres).toBe('LUIS ALBERTO');
      expect(res.apellidoPaterno).toBe('VARGAS');
      expect(res.apellidoMaterno).toBe('MENDOZA');
      expect(res.nombreCompleto).toBe('LUIS ALBERTO VARGAS MENDOZA');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://reniec-gateway.internal/api/dni/10203040',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer custom-token-123',
          }),
        }),
      );
    });

    it('should throw NotFoundException (404) when all RENIEC providers fail without returning fake data', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('Upstream down')) as any;

      await expect(service.lookupDni('45678912')).rejects.toThrow(NotFoundException);
    });
  });
});
