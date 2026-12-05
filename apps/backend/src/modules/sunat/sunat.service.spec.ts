import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SunatService } from './sunat.service';
import { SunatLookupService } from './sunat-lookup.service';
import { UblBuilderService } from './ubl-builder.service';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { ITenantContext } from '../../core/interfaces';

describe('SunatService & Electronic Invoicing UBL 2.1', () => {
  let service: SunatService;
  let ublBuilder: UblBuilderService;

  const mockTenant: ITenantContext = {
    tenantId: 'hotel-cusco',
    hotelId: 'hotel-cusco',
    hotelCode: 'CUSCO-01',
    hotelName: 'Hotel Boutique Palacio del Inca',
    databaseUrl: 'postgresql://localhost:5432/pms_tenant_hotel_cusco',
    currency: 'PEN',
  };

  const mockPeruvianGuest = {
    id: 'guest-peru-1',
    first_name: 'Carlos',
    last_name: 'Rodriguez',
    document_type: 'DNI',
    document_number: '71234567',
    is_foreign: false,
    igv_exemption_status: false,
  };

  const mockForeignGuest = {
    id: 'guest-foreign-1',
    first_name: 'Alice',
    last_name: 'Smith',
    document_type: 'PASSPORT',
    document_number: 'P98765432',
    is_foreign: true,
    igv_exemption_status: true,
  };

  const mockFolioPeruvian = {
    id: 'folio-pe-1',
    total_charges: 118.0,
    total_payments: 118.0,
    balance: 0.0,
    reservation: {
      id: 'res-pe-1',
      currency: 'PEN',
      is_igv_exempt: false,
      guest: mockPeruvianGuest,
    },
    charges: [
      {
        id: 'ch-1',
        description: 'Hospedaje 1 Noche - Hab. 101',
        quantity: 1,
        total_price: 118.0,
        is_exempt: false,
      },
    ],
  };

  const mockFolioForeign = {
    id: 'folio-foreign-1',
    total_charges: 100.0,
    total_payments: 100.0,
    balance: 0.0,
    reservation: {
      id: 'res-foreign-1',
      currency: 'USD',
      is_igv_exempt: true, // DL 919 Exoneration
      guest: mockForeignGuest,
    },
    charges: [
      {
        id: 'ch-2',
        description: 'Lodging 1 Night - Room 201',
        quantity: 1,
        total_price: 100.0,
        is_exempt: true,
      },
    ],
  };

  const mockTenantPrisma: any = {
    folio: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 'folio-pe-1') return Promise.resolve(mockFolioPeruvian);
        if (where.id === 'folio-foreign-1') return Promise.resolve(mockFolioForeign);
        return Promise.resolve(null);
      }),
    },
    sunatDocument: {
      findFirst: jest.fn().mockResolvedValue({ correlativo: 42 }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({
        id: 'doc-uuid-1',
        ...data,
      })),
    },
  };

  const mockConnectionManager = {
    getTenantClient: jest.fn().mockResolvedValue(mockTenantPrisma),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SunatService,
        UblBuilderService,
        { provide: ConnectionManagerService, useValue: mockConnectionManager },
      ],
    }).compile();

    service = module.get<SunatService>(SunatService);
    ublBuilder = module.get<UblBuilderService>(UblBuilderService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(ublBuilder).toBeDefined();
  });

  describe('Document Validation (RUC & DNI)', () => {
    it('should validate valid 11-digit RUC', async () => {
      const res = await service.validateRuc('20601234567');
      expect(res.ruc).toBe('20601234567');
      expect(res.estado).toBe('ACTIVO');
      expect(res.condicion).toBe('HABIDO');
    });

    it('should throw BadRequestException on invalid RUC', async () => {
      await expect(service.validateRuc('12345')).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException on invalid DNI', async () => {
      await expect(service.validateDni('7123')).rejects.toThrow(BadRequestException);
      await expect(service.validateDni('7123456A')).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException on validateDni when no SunatLookupService provider is injected', async () => {
      await expect(service.validateDni('71234567')).rejects.toThrow(NotFoundException);
    });

    it('should delegate validateDni to SunatLookupService.lookupDni when injected', async () => {
      const mockLookupResult = {
        dni: '71234567',
        nombres: 'ANA MARIA',
        apellidoPaterno: 'TORRES',
        apellidoMaterno: 'SALAZAR',
        nombreCompleto: 'ANA MARIA TORRES SALAZAR',
        estado: 'ACTIVO',
        source: 'APIS_NET_PE_V1',
        cached: false,
        verifiedAt: '2026-12-03T00:00:00.000Z',
      };
      const mockSunatLookupService = {
        lookupDni: jest.fn().mockResolvedValue(mockLookupResult),
      };

      const moduleWithLookup: TestingModule = await Test.createTestingModule({
        providers: [
          SunatService,
          UblBuilderService,
          { provide: ConnectionManagerService, useValue: mockConnectionManager },
          { provide: SunatLookupService, useValue: mockSunatLookupService },
        ],
      }).compile();

      const serviceWithLookup = moduleWithLookup.get<SunatService>(SunatService);
      const res = await serviceWithLookup.validateDni(' 71234567 ');

      expect(mockSunatLookupService.lookupDni).toHaveBeenCalledWith('71234567');
      expect(res).toEqual(mockLookupResult);
    });
  });

  describe('Electronic Invoicing Emission', () => {
    it('should emit Boleta B001 with 18% IGV for Peruvian national guest', async () => {
      const invoice = await service.emitInvoice(mockTenant, {
        folioId: 'folio-pe-1',
      });

      expect(invoice).toBeDefined();
      expect(invoice.serie).toBe('B001');
      expect(invoice.correlativo).toBe(43); // 42 + 1
      expect(invoice.documentNumber).toBe('B001-00000043');
      expect(invoice.totalVenta).toBe(118.0);
      expect(invoice.totalGravada).toBe(100.0);
      expect(invoice.totalIgv).toBe(18.0);
      expect(invoice.totalExonerada).toBe(0.0);
      expect(invoice.isIgvExempt).toBe(false);
      expect(invoice.hash).toBeDefined();
      expect(invoice.qrData).toContain('20601234567|03|B001|00000043|18.00|118.00');
    });

    it('should emit Boleta B001 with 0% IGV (DL 919 Exonerated) for foreign tourist', async () => {
      const invoice = await service.emitInvoice(mockTenant, {
        folioId: 'folio-foreign-1',
      });

      expect(invoice).toBeDefined();
      expect(invoice.serie).toBe('B001');
      expect(invoice.totalVenta).toBe(100.0);
      expect(invoice.totalGravada).toBe(0.0);
      expect(invoice.totalIgv).toBe(0.0);
      expect(invoice.totalExonerada).toBe(100.0);
      expect(invoice.isIgvExempt).toBe(true);
      expect(invoice.qrData).toContain('0.00|100.00');
    });

    it('should emit Factura F001 when 11-digit RUC is supplied', async () => {
      const invoice = await service.emitInvoice(mockTenant, {
        folioId: 'folio-pe-1',
        customerRucOrDni: '20555666777',
        customerName: 'CORPORACION HOTELERA ANDINA S.A.C.',
      });

      expect(invoice.serie).toBe('F001');
      expect(invoice.documentType).toBe('01');
      expect(invoice.cliente.documento).toBe('20555666777');
      expect(invoice.cliente.nombre).toBe('CORPORACION HOTELERA ANDINA S.A.C.');
    });

    it('should reject SQL-injection or malformed SUNAT serie with BadRequestException', async () => {
      await expect(
        service.emitInvoice(mockTenant, {
          folioId: 'folio-pe-1',
          serie: "F001'; DROP TABLE rooms;--",
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('UblBuilderService XML Generation', () => {
    it('should build conformant UBL 2.1 XML with SUNAT namespaces', () => {
      const { xml, hash } = ublBuilder.buildInvoiceXml({
        documentType: '01',
        serie: 'F001',
        correlativo: 1,
        fechaEmision: '2026-11-17',
        moneda: 'PEN',
        hotelRuc: '20601234567',
        hotelRazonSocial: 'HOTEL TEST S.A.C.',
        clienteTipoDoc: '6',
        clienteNumDoc: '20123456789',
        clienteDenominacion: 'CLIENTE EMPRESA S.A.C.',
        totalGravada: 100.0,
        totalExonerada: 0.0,
        totalIgv: 18.0,
        totalVenta: 118.0,
        items: [
          {
            id: '1',
            codigo: 'PROD-01',
            descripcion: 'Noche de hospedaje',
            cantidad: 1,
            unidadMedida: 'NIU',
            valorUnitario: 100.0,
            precioUnitario: 118.0,
            tipoAfectacion: '10',
            igvMonto: 18.0,
            totalItem: 118.0,
          },
        ],
      });

      expect(xml).toContain('urn:oasis:names:specification:ubl:schema:xsd:Invoice-2');
      expect(xml).toContain('<cbc:UBLVersionID>2.1</cbc:UBLVersionID>');
      expect(xml).toContain('<cbc:CustomizationID>2.0</cbc:CustomizationID>');
      expect(xml).toContain('<cbc:ID>F001-00000001</cbc:ID>');
      expect(xml).toContain('<cbc:InvoiceTypeCode listID="0101">01</cbc:InvoiceTypeCode>');
      expect(hash).toHaveLength(44); // Base64 SHA-256 SUNAT DigestValue
      expect(hash).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    });
  });
});
