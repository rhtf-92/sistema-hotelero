import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { buildTenantDatabaseUrl, seedHotelRbacFoundation } from '@hotel-pms/database';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { CryptoService } from '../../core/security/crypto.service';
import { IHotelCurrency, IUserPayload } from '../../core/interfaces';
import {
  DEFAULT_CURRENCY_CATALOG,
  getDefaultCurrencyMeta,
  sortCurrenciesByPriority,
} from '../currencies/currencies.constants';
import { UpdateHotelCurrenciesDto } from './dto/hotel-currencies.dto';
import {
  CreateCompanyAdminDto,
  CreateCompanyDto,
  UpdateCompanyAdminDto,
  UpdateCompanyDto,
  UpdateHotelDto,
} from './dto/company-hotel.dto';
import { DockerProvisionerService } from './docker-provisioner.service';

export interface HotelPublicConfig {
  id: string;
  code: string;
  name: string;
  tradeName?: string | null;
  tagline: string;
  description: string;
  city: string;
  department: string | null;
  province: string | null;
  district: string | null;
  ubigeo: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  country: string;
  address: string;
  ruc: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  companyId?: string;
  companyName?: string;
  portalUrl: string;
  adminUrl: string;
  loginUrl: string;
  currency: string;
  defaultCurrency: string;
  supportedCurrencies: string[];
  currencies: IHotelCurrency[];
  timezone: string;
  theme: 'cusco' | 'lima';
  accentColor: string;
  checkInTime: string;
  checkOutTime: string;
  sunatSeries: {
    factura: string;
    boleta: string;
  };
  highlights: {
    title: string;
    description: string;
    icon: string;
  }[];
  policies: {
    title: string;
    description: string;
  }[];
  roomTypes: {
    id: string;
    name: string;
    code: string;
    basePrice: number;
    capacity: number;
    bedType: string;
    description: string;
    amenities: string[];
    imageUrl: string;
  }[];
}

@Injectable()
export class HotelsService {
  private readonly logger = new Logger(HotelsService.name);

  constructor(
    private readonly connectionManager: ConnectionManagerService,
    private readonly cryptoService: CryptoService,
    private readonly dockerProvisioner: DockerProvisionerService,
  ) {}

  private async recordAudit(
    actor: IUserPayload | undefined,
    action: string,
    entity: string,
    entityId?: string | null,
    details?: Record<string, any>,
    ipAddress?: string,
  ): Promise<void> {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      if (!controlPrisma?.globalAuditLog?.create) return;

      let validUserId: string | null = null;
      if (actor?.userId && controlPrisma.globalUser?.findUnique) {
        const exists = await controlPrisma.globalUser.findUnique({
          where: { id: actor.userId },
          select: { id: true },
        });
        if (exists) {
          validUserId = exists.id;
        }
      }

      await controlPrisma.globalAuditLog.create({
        data: {
          user_id: validUserId,
          action,
          entity,
          entity_id: entityId ?? null,
          ip_address: ipAddress ?? null,
          details: details ?? undefined,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write GlobalAuditLog (${action}): ${err.message}`);
    }
  }

  private async collectUsedPorts(controlPrisma: any): Promise<number[]> {
    const ports: number[] = [5433];
    try {
      if (controlPrisma.company?.findMany) {
        const comps = await controlPrisma.company.findMany({
          where: { db_port: { not: null } },
          select: { db_port: true },
        });
        for (const c of comps || []) {
          if (typeof c.db_port === 'number') ports.push(c.db_port);
        }
      }
      if (controlPrisma.tenantDatabaseMapping?.findMany) {
        const maps = await controlPrisma.tenantDatabaseMapping.findMany({
          select: { db_port: true },
        });
        for (const m of maps || []) {
          if (typeof m.db_port === 'number') ports.push(m.db_port);
        }
      }
    } catch {}
    return ports;
  }

  private async ensureCompanyDedicatedContainer(
    controlPrisma: any,
    company: any,
    explicitPassword?: string,
  ) {
    const dbUser = company.db_user || process.env.POSTGRES_USER || 'pms_admin';
    let dbPassword = explicitPassword || process.env.POSTGRES_PASSWORD || 'pms_secure_pass123';

    if (company.db_password_encrypted && !explicitPassword) {
      try {
        dbPassword = this.cryptoService.decrypt(company.db_password_encrypted);
      } catch {
        dbPassword = process.env.POSTGRES_PASSWORD || 'pms_secure_pass123';
      }
    }

    const encryptedPassword = company.db_password_encrypted || this.cryptoService.encrypt(dbPassword);

    let preferredPort: number = company.db_port;
    if (!preferredPort || preferredPort === 5433) {
      const usedPorts = await this.collectUsedPorts(controlPrisma);
      preferredPort = await this.dockerProvisioner.allocateAvailablePort(usedPorts, 5440);
    }

    const provisioned = await this.dockerProvisioner.ensureCompanyContainer({
      companyId: company.id,
      ruc: company.ruc,
      dbUser,
      dbPassword,
      preferredPort,
    });

    const updatedCompany = controlPrisma.company?.update
      ? await controlPrisma.company.update({
          where: { id: company.id },
          data: {
            db_container_name: provisioned.containerName,
            db_container_id: provisioned.containerId,
            db_volume_name: provisioned.volumeName,
            db_host: provisioned.host,
            db_port: provisioned.port,
            db_user: dbUser,
            db_password_encrypted: encryptedPassword,
            db_container_status: 'RUNNING',
          },
        })
      : {
          ...company,
          db_container_name: provisioned.containerName,
          db_container_id: provisioned.containerId,
          db_volume_name: provisioned.volumeName,
          db_host: provisioned.host,
          db_port: provisioned.port,
          db_user: dbUser,
          db_password_encrypted: encryptedPassword,
          db_container_status: 'RUNNING',
        };

    return {
      company: updatedCompany,
      container: provisioned,
      dbUser,
      dbPassword,
      encryptedPassword,
    };
  }

  private mapHotelCurrencies(hotel: any): {
    defaultCurrency: string;
    supportedCurrencies: string[];
    currencies: IHotelCurrency[];
  } {
    const baseCode = (hotel?.default_currency || 'PEN').toUpperCase();
    const rawList: any[] = Array.isArray(hotel?.currencies) ? hotel.currencies : [];

    if (rawList.length > 0) {
      const mapped = sortCurrenciesByPriority(
        rawList
          .filter((hc) => hc.is_active !== false)
          .map((hc) => {
            const meta = getDefaultCurrencyMeta(hc.currency_code);
            return {
              code: hc.currency_code.toUpperCase(),
              name: hc.currency?.name || meta.name,
              symbol: hc.currency?.symbol || meta.symbol,
              isDefault: Boolean(hc.is_default || hc.currency_code.toUpperCase() === baseCode),
              exchangeRate: Number(hc.exchange_rate ?? 1.0),
              isActive: hc.is_active !== false,
              useOfficialRate: hc.use_official_rate !== false,
            };
          }),
      ).sort((a, b) => (a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1));

      return {
        defaultCurrency: baseCode,
        supportedCurrencies: mapped.map((c) => c.code),
        currencies: mapped,
      };
    }

    // Fallback when hotel_currencies has not been populated yet
    const settingsSupported: string[] = Array.isArray((hotel?.settings as any)?.supportedCurrencies)
      ? (hotel.settings as any).supportedCurrencies.map((c: string) => c.toUpperCase())
      : [baseCode];

    const uniqueCodes = Array.from(new Set([baseCode, ...settingsSupported]));
    const baseMeta = getDefaultCurrencyMeta(baseCode);

    const fallbackCurrencies: IHotelCurrency[] = sortCurrenciesByPriority(
      uniqueCodes.map((code) => {
        const meta = getDefaultCurrencyMeta(code);
        return {
          code,
          name: meta.name,
          symbol: meta.symbol,
          isDefault: code === baseCode,
          exchangeRate:
            code === baseCode
              ? 1.0
              : Number((meta.exchangeRateToPen / baseMeta.exchangeRateToPen).toFixed(6)),
          isActive: true,
          useOfficialRate: true,
        };
      }),
    ).sort((a, b) => (a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1));

    return {
      defaultCurrency: baseCode,
      supportedCurrencies: fallbackCurrencies.map((c) => c.code),
      currencies: fallbackCurrencies,
    };
  }

  private async resolveAndValidateHotelCurrencies(
    controlPrisma: any,
    rawSupportedCurrencies: string[] | undefined,
    rawDefaultCurrency: string | undefined,
    rawExchangeRates?: Record<string, number>,
    rawUseOfficialRates?: Record<string, boolean>,
  ): Promise<{
    defaultCurrency: string;
    supportedCurrencies: string[];
    entries: Array<{
      currency_code: string;
      is_default: boolean;
      exchange_rate: number;
      use_official_rate: boolean;
      name: string;
      symbol: string;
    }>;
  }> {
    let normalizedSupported = Array.isArray(rawSupportedCurrencies)
      ? Array.from(
          new Set(
            rawSupportedCurrencies
              .filter((c): c is string => typeof c === 'string')
              .map((c) => c.trim().toUpperCase())
              .filter(Boolean),
          ),
        )
      : [];

    const normalizedDefault = rawDefaultCurrency
      ? rawDefaultCurrency.trim().toUpperCase()
      : normalizedSupported[0] || 'PEN';

    if (normalizedSupported.length === 0) {
      normalizedSupported = [normalizedDefault];
    } else if (!normalizedSupported.includes(normalizedDefault)) {
      normalizedSupported = [normalizedDefault, ...normalizedSupported];
    }

    // Validate all codes against Control Plane currencies table (fallback to DEFAULT_CURRENCY_CATALOG only if table is unseeded)
    let catalogRows: any[] = [];
    if (controlPrisma?.currency?.findMany) {
      catalogRows = await controlPrisma.currency.findMany({
        where: { code: { in: normalizedSupported } },
      });
    }

    const catalogMap = new Map<string, { code: string; name: string; symbol: string; exchangeRateToPen: number }>();
    for (const row of catalogRows) {
      catalogMap.set(row.code.toUpperCase(), {
        code: row.code.toUpperCase(),
        name: row.name,
        symbol: row.symbol,
        exchangeRateToPen: Number(row.exchange_rate_to_pen ?? 1.0),
      });
    }

    // If currency table has rows, strictly validate against DB; if empty (e.g. isolated unit mock), validate against DEFAULT_CURRENCY_CATALOG
    if (catalogRows.length === 0 && !controlPrisma?.currency?.findMany) {
      for (const seed of DEFAULT_CURRENCY_CATALOG) {
        catalogMap.set(seed.code, {
          code: seed.code,
          name: seed.name,
          symbol: seed.symbol,
          exchangeRateToPen: seed.exchangeRateToPen,
        });
      }
    }

    const invalidCodes = normalizedSupported.filter((code) => !catalogMap.has(code));
    if (invalidCodes.length > 0) {
      throw new BadRequestException(
        `Moneda(s) no válida(s) o no registrada(s) en el catálogo: [${invalidCodes.join(', ')}]`,
      );
    }

    const baseMeta = catalogMap.get(normalizedDefault)!;

    // Normalize custom exchangeRates & useOfficialRates keys to uppercase
    const customRates: Record<string, number> = {};
    if (rawExchangeRates && typeof rawExchangeRates === 'object') {
      for (const [k, v] of Object.entries(rawExchangeRates)) {
        const num = Number(v);
        if (!isNaN(num) && num > 0) {
          customRates[k.trim().toUpperCase()] = num;
        }
      }
    }

    const officialFlags: Record<string, boolean> = {};
    if (rawUseOfficialRates && typeof rawUseOfficialRates === 'object') {
      for (const [k, v] of Object.entries(rawUseOfficialRates)) {
        if (typeof v === 'boolean') {
          officialFlags[k.trim().toUpperCase()] = v;
        }
      }
    }

    const entries = sortCurrenciesByPriority(
      normalizedSupported.map((code) => {
        const meta = catalogMap.get(code)!;
        const isDefault = code === normalizedDefault;
        const useOfficialRate = isDefault ? true : (officialFlags[code] ?? true);
        const officialRatio = Number((meta.exchangeRateToPen / baseMeta.exchangeRateToPen).toFixed(6));
        const computedRate = isDefault
          ? 1.0
          : !useOfficialRate && customRates[code] !== undefined
            ? customRates[code]
            : customRates[code] !== undefined
              ? customRates[code]
              : officialRatio;

        return {
          code,
          currency_code: code,
          is_default: isDefault,
          exchange_rate: computedRate,
          use_official_rate: useOfficialRate,
          name: meta.name,
          symbol: meta.symbol,
        };
      }),
    )
      .sort((a, b) => (a.is_default === b.is_default ? 0 : a.is_default ? -1 : 1))
      .map(({ code: _c, ...rest }) => rest);

    return {
      defaultCurrency: normalizedDefault,
      supportedCurrencies: entries.map((e) => e.currency_code),
      entries,
    };
  }

  private cleanOptionalStr(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private parseOptionalDecimal(val: unknown): number | null {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  }

  private parseOptionalDate(val: unknown): Date | null {
    if (val === null || val === undefined || val === '') return null;
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
    const parsed = new Date(String(val));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private toNullableNumber(val: unknown): number | null {
    if (val === null || val === undefined) return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  }

  private mapCompanyAdmin(row: any) {
    return {
      id: row.id,
      companyId: row.company_id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone ?? null,
      role: row.role,
      isActive: Boolean(row.is_active),
      lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
      createdAt: row.createdAt,
    };
  }

  private async maybeCreateInitialCompanyAdmin(
    controlPrisma: any,
    company: { id: string; razon_social: string },
    input: {
      email?: string | null;
      password?: string | null;
      fullName?: string | null;
      phone?: string | null;
    },
    actor?: IUserPayload,
    ipAddress?: string,
  ) {
    const cleanEmail = this.cleanOptionalStr(input.email)?.toLowerCase();
    const cleanPassword = this.cleanOptionalStr(input.password);
    if (!cleanEmail || !cleanPassword) {
      return null;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new BadRequestException('El correo electrónico del SuperAdmin de empresa no es válido');
    }

    if (cleanPassword.length < 8) {
      throw new BadRequestException(
        'La contraseña del SuperAdmin de empresa debe tener al menos 8 caracteres',
      );
    }

    if (!controlPrisma?.companyUser?.findUnique) {
      return null;
    }

    const existing = await controlPrisma.companyUser.findUnique({
      where: { email: cleanEmail },
    });

    if (existing) {
      if (existing.company_id === company.id) {
        return this.mapCompanyAdmin(existing);
      }
      throw new ConflictException(
        `El correo '${cleanEmail}' ya pertenece a un administrador de otra empresa`,
      );
    }

    const fullName =
      this.cleanOptionalStr(input.fullName) || `SuperAdmin ${company.razon_social}`;

    const created = await controlPrisma.companyUser.create({
      data: {
        company_id: company.id,
        email: cleanEmail,
        password_hash: bcrypt.hashSync(cleanPassword, 10),
        full_name: fullName,
        phone: this.cleanOptionalStr(input.phone),
        role: 'COMPANY_SUPERADMIN',
        is_active: true,
      },
    });

    await this.recordAudit(
      actor,
      'COMPANY_ADMIN_CREATED',
      'CompanyUser',
      created.id,
      {
        companyId: company.id,
        companyName: company.razon_social,
        email: created.email,
        role: created.role,
      },
      ipAddress,
    );

    return this.mapCompanyAdmin(created);
  }

  private buildUnifiedHotelUrls(code: string) {
    const encoded = encodeURIComponent(code);
    return {
      portalUrl: `/h/${encoded}`,
      adminUrl: `/h/${encoded}/admin`,
      loginUrl: `/h/${encoded}/login`,
      frontendUrl: `/h/${encoded}/admin`,
    };
  }

  async getDirectory() {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      const hotels = await controlPrisma.hotel.findMany({
        where: { status: 'ACTIVE' },
        include: {
          company: true,
          tenant_mapping: true,
          currencies: { where: { is_active: true }, include: { currency: true } },
        },
        orderBy: { createdAt: 'asc' },
      });

      return hotels.map((h) => {
        const currencyInfo = this.mapHotelCurrencies(h);
        const urls = this.buildUnifiedHotelUrls(h.code);
        return {
          id: h.id,
          code: h.code,
          name: h.name,
          tradeName: h.trade_name || h.name,
          city: h.city,
          department: h.department ?? null,
          province: h.province ?? null,
          district: h.district ?? null,
          ubigeo: h.ubigeo ?? h.company?.ubigeo ?? null,
          postalCode: h.postal_code ?? h.company?.postal_code ?? null,
          latitude: this.toNullableNumber(h.latitude ?? h.company?.latitude),
          longitude: this.toNullableNumber(h.longitude ?? h.company?.longitude),
          country: h.company?.country || 'Perú',
          currency: currencyInfo.defaultCurrency,
          defaultCurrency: currencyInfo.defaultCurrency,
          supportedCurrencies: currencyInfo.supportedCurrencies,
          currencies: currencyInfo.currencies,
          address: h.address || '',
          phone: h.phone ?? h.company?.phone ?? null,
          email: h.email ?? h.company?.email ?? null,
          website: h.website ?? h.company?.website ?? null,
          ...urls,
          rating: 4.9,
          imageUrl: (h.settings as any)?.imageUrl || '',
          database: h.tenant_mapping
            ? {
                dbHost: h.tenant_mapping.db_host,
                dbPort: h.tenant_mapping.db_port,
                dbName: h.tenant_mapping.db_name,
                containerName: h.tenant_mapping.db_container_name || h.company?.db_container_name || 'pms_postgres',
                status: h.tenant_mapping.status,
                lastHealthCheck: h.tenant_mapping.last_health_check,
              }
            : undefined,
          settings: h.settings,
        };
      });
    } catch (err: any) {
      this.logger.warn(`Could not read hotels from Control DB: ${err.message}`);
      return [];
    }
  }

  async getHotelDetails(hotelId: string) {
    const directory = await this.getDirectory();
    const found = directory.find(
      (h) => h.id === hotelId || h.code.toLowerCase() === hotelId.toLowerCase(),
    );
    if (!found) {
      throw new NotFoundException(`Hotel '${hotelId}' no encontrado`);
    }
    return found;
  }

  /**
   * Returns real visual, commercial, location/contact & multi-currency configuration
   * from Control Plane DB + real roomTypes from the hotel's isolated tenant DB (zero fake Cusco/Lima fallbacks).
   */
  async getHotelConfig(codeOrId: string): Promise<HotelPublicConfig> {
    const rawIdentifier = (codeOrId || '').trim();
    if (!rawIdentifier) {
      throw new NotFoundException('Identificador de hotel requerido');
    }

    const controlPrisma = this.connectionManager.getControlClient();
    const dbHotel = await controlPrisma.hotel.findFirst({
      where: {
        OR: [
          { id: rawIdentifier },
          { code: { equals: rawIdentifier, mode: 'insensitive' } },
        ],
      },
      include: {
        company: true,
        tenant_mapping: true,
        currencies: { where: { is_active: true }, include: { currency: true } },
      },
    });

    if (!dbHotel) {
      throw new NotFoundException(`Sede hotelera '${rawIdentifier}' no encontrada en la plataforma`);
    }

    let dbRoomTypes: any[] = [];
    try {
      const tenantPrisma = await this.connectionManager.getTenantClient(dbHotel.id);
      dbRoomTypes = await tenantPrisma.roomType.findMany({
        where: { is_active: true },
        orderBy: { base_price: 'asc' },
      });
    } catch (err: any) {
      this.logger.debug(`Could not read room types from tenant DB ${dbHotel.code}: ${err.message}`);
    }

    const currencyInfo = this.mapHotelCurrencies(dbHotel);
    const settings: any = dbHotel.settings || {};
    const urls = this.buildUnifiedHotelUrls(dbHotel.code);

    return {
      id: dbHotel.id,
      code: dbHotel.code,
      name: dbHotel.name,
      tradeName: dbHotel.trade_name ?? dbHotel.name,
      tagline: settings.tagline || `Hospitalidad profesional en ${dbHotel.city}`,
      description:
        settings.description ||
        `${dbHotel.name} en ${dbHotel.city}, operando con gestión hotelera integral multi-moneda y facturación electrónica SUNAT.`,
      city: dbHotel.city,
      department: dbHotel.department ?? dbHotel.company?.department ?? null,
      province: dbHotel.province ?? dbHotel.company?.province ?? null,
      district: dbHotel.district ?? dbHotel.company?.district ?? null,
      ubigeo: dbHotel.ubigeo ?? dbHotel.company?.ubigeo ?? null,
      postalCode: dbHotel.postal_code ?? dbHotel.company?.postal_code ?? null,
      latitude: this.toNullableNumber(dbHotel.latitude ?? dbHotel.company?.latitude),
      longitude: this.toNullableNumber(dbHotel.longitude ?? dbHotel.company?.longitude),
      country: dbHotel.company?.country || 'Perú',
      address: dbHotel.address || '',
      ruc: dbHotel.ruc || dbHotel.company?.ruc || '',
      phone: dbHotel.phone ?? dbHotel.company?.phone ?? null,
      email: dbHotel.email ?? dbHotel.company?.email ?? null,
      website: dbHotel.website ?? dbHotel.company?.website ?? null,
      companyId: dbHotel.company_id,
      companyName: dbHotel.company?.razon_social,
      portalUrl: urls.portalUrl,
      adminUrl: urls.adminUrl,
      loginUrl: urls.loginUrl,
      currency: currencyInfo.defaultCurrency,
      defaultCurrency: currencyInfo.defaultCurrency,
      supportedCurrencies: currencyInfo.supportedCurrencies,
      currencies: currencyInfo.currencies,
      timezone: dbHotel.timezone || 'America/Lima',
      theme: settings.theme === 'cusco' ? 'cusco' : 'lima',
      accentColor: settings.accentColor || '#D4AF37',
      checkInTime: settings.checkInTime || '14:00',
      checkOutTime: settings.checkOutTime || '12:00',
      sunatSeries: {
        factura: settings.sunatSeries?.factura || 'F001',
        boleta: settings.sunatSeries?.boleta || 'B001',
      },
      highlights: Array.isArray(settings.highlights) ? settings.highlights : [],
      policies: Array.isArray(settings.policies)
        ? settings.policies
        : [
            {
              title: 'Exoneración de IGV (D.L. 919)',
              description:
                'Turistas extranjeros no domiciliados con Pasaporte o Carné de Extranjería y estadía menor a 60 días están exonerados del 18% de IGV.',
            },
            {
              title: 'Check-in y Check-out',
              description: 'Check-in a partir de las 14:00 hrs. Check-out hasta las 12:00 hrs.',
            },
          ],
      roomTypes: dbRoomTypes.map((rt: any) => ({
        id: rt.id,
        name: rt.name,
        code: rt.code,
        basePrice: Number(rt.base_price),
        capacity: rt.max_capacity || rt.base_capacity || 2,
        bedType: rt.bed_type || 'Estándar',
        description: rt.description || '',
        amenities: Array.isArray(rt.default_amenities) ? rt.default_amenities : [],
        imageUrl: rt.image_url || '',
      })),
    };
  }

  async getCentralMetrics() {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      if (controlPrisma) {
        const [companiesCount, hotelsCount, mappingsCount, plans, hotels] = await Promise.all([
          controlPrisma.company.count(),
          controlPrisma.hotel.count(),
          controlPrisma.tenantDatabaseMapping.count(),
          controlPrisma.subscriptionPlan.findMany({ where: { is_active: true } }),
          controlPrisma.hotel.findMany({
            include: {
              company: true,
              tenant_mapping: true,
              currencies: { where: { is_active: true }, include: { currency: true } },
            },
          }),
        ]);

        return {
          companiesCount,
          hotelsCount,
          mappingsCount,
          activeDatabases: mappingsCount,
          plans,
          hotels: hotels.map((h) => {
            const currencyInfo = this.mapHotelCurrencies(h);
            const urls = this.buildUnifiedHotelUrls(h.code);
            return {
              id: h.id,
              code: h.code,
              name: h.name,
              city: h.city,
              currency: currencyInfo.defaultCurrency,
              defaultCurrency: currencyInfo.defaultCurrency,
              supportedCurrencies: currencyInfo.supportedCurrencies,
              currencies: currencyInfo.currencies,
              status: h.status,
              company: h.company?.razon_social,
              dbName: h.tenant_mapping?.db_name || `pms_tenant_${h.code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
              dbHost: h.tenant_mapping?.db_host || h.company?.db_host || 'localhost',
              dbPort: h.tenant_mapping?.db_port || h.company?.db_port || 5433,
              dbContainerName: h.tenant_mapping?.db_container_name || h.company?.db_container_name || 'pms_postgres',
              dbStatus: h.tenant_mapping?.status || 'ACTIVE',
              lastHealthCheck: h.tenant_mapping?.last_health_check || new Date(),
              ...urls,
            };
          }),
        };
      }
    } catch (err: any) {
      this.logger.error(`Error fetching central metrics: ${err.message}`);
    }

    return {
      companiesCount: 0,
      hotelsCount: 0,
      mappingsCount: 0,
      activeDatabases: 0,
      plans: [],
      hotels: [],
    };
  }

  async getCompaniesWithHotels() {
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      if (controlPrisma) {
        const companies = await controlPrisma.company.findMany({
          include: {
            hotels: {
              include: {
                tenant_mapping: true,
                currencies: { where: { is_active: true }, include: { currency: true } },
              },
              orderBy: { createdAt: 'asc' },
            },
            subscriptions: {
              include: {
                plan: true,
              },
              orderBy: { createdAt: 'desc' },
            },
            company_users: {
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        });

        const mappedCompanies = await Promise.all(
          companies.map(async (c) => {
            const activeSub = c.subscriptions.find((s) => s.status === 'ACTIVE') || c.subscriptions[0];
            const isDedicated = Boolean(
              c.db_container_name && c.db_container_name.startsWith('pms_company_pg_'),
            );
            const liveState = isDedicated
              ? await this.dockerProvisioner.inspectContainerState(c.db_container_name!)
              : 'shared';

            return {
              id: c.id,
              ruc: c.ruc,
              razonSocial: c.razon_social,
              tradeName: c.trade_name ?? null,
              legalName: c.legal_name,
              country: c.country ?? 'Perú',
              department: c.department ?? null,
              province: c.province ?? null,
              district: c.district ?? null,
              ubigeo: c.ubigeo ?? null,
              address: c.address ?? null,
              postalCode: c.postal_code ?? null,
              sunatStatus: c.sunat_status ?? null,
              sunatCondition: c.sunat_condition ?? null,
              latitude: this.toNullableNumber(c.latitude),
              longitude: this.toNullableNumber(c.longitude),
              sunatVerifiedAt: c.sunat_verified_at ? c.sunat_verified_at.toISOString() : null,
              phone: c.phone ?? null,
              email: c.email ?? null,
              website: c.website ?? null,
              contactName: c.contact_name ?? null,
              contactPhone: c.contact_phone ?? null,
              isActive: c.is_active,
              createdAt: c.createdAt,
              container: {
                name: c.db_container_name ?? null,
                id: c.db_container_id ?? null,
                volume: c.db_volume_name ?? null,
                host: c.db_host || 'localhost',
                port: c.db_port || 5433,
                status: isDedicated
                  ? liveState === 'running'
                    ? 'RUNNING'
                    : liveState === 'exited'
                      ? 'STOPPED'
                      : c.db_container_status || 'ERROR'
                  : 'SHARED',
                liveState,
                isDedicated,
              },
              subscription: activeSub
                ? {
                    id: activeSub.id,
                    planName: activeSub.plan?.name || 'Enterprise Multi-Property',
                    maxHotels: activeSub.plan?.max_hotels || 10,
                    maxRoomsPerHotel: activeSub.plan?.max_rooms_per_hotel || 100,
                    price: Number(activeSub.plan?.price || 0),
                    status: activeSub.status,
                    autoRenew: activeSub.auto_renew,
                    startDate: activeSub.start_date,
                    endDate: activeSub.end_date,
                  }
                : null,
              subscriptions: c.subscriptions.map((s) => ({
                id: s.id,
                planName: s.plan?.name || 'Enterprise Multi-Property',
                maxHotels: s.plan?.max_hotels || 10,
                maxRoomsPerHotel: s.plan?.max_rooms_per_hotel || 100,
                price: Number(s.plan?.price || 0),
                status: s.status,
                autoRenew: s.auto_renew,
                startDate: s.start_date,
                endDate: s.end_date,
              })),
              hotelsCount: c.hotels.length,
              companyAdmins: Array.isArray((c as any).company_users)
                ? (c as any).company_users.map((u: any) => this.mapCompanyAdmin(u))
                : [],
              hotels: c.hotels.map((h) => {
                const currencyInfo = this.mapHotelCurrencies(h);
                const urls = this.buildUnifiedHotelUrls(h.code);
                const containerName =
                  h.tenant_mapping?.db_container_name ||
                  c.db_container_name ||
                  'pms_postgres';
                return {
                  id: h.id,
                  companyId: h.company_id,
                  code: h.code,
                  name: h.name,
                  tradeName: h.trade_name || h.name,
                  city: h.city,
                  department: h.department ?? null,
                  province: h.province ?? null,
                  district: h.district ?? null,
                  ubigeo: h.ubigeo ?? null,
                  postalCode: h.postal_code ?? null,
                  latitude: this.toNullableNumber(h.latitude),
                  longitude: this.toNullableNumber(h.longitude),
                  address: h.address,
                  ruc: h.ruc || c.ruc,
                  phone: h.phone ?? null,
                  email: h.email ?? null,
                  website: h.website ?? null,
                  timezone: h.timezone,
                  currency: currencyInfo.defaultCurrency,
                  defaultCurrency: currencyInfo.defaultCurrency,
                  supportedCurrencies: currencyInfo.supportedCurrencies,
                  currencies: currencyInfo.currencies,
                  status: h.status,
                  roomsCount: (h.settings as any)?.roomsCount || 20,
                  sunatSeries: (h.settings as any)?.sunatSeries
                    ? `${(h.settings as any).sunatSeries.factura || 'F001'} / ${(h.settings as any).sunatSeries.boleta || 'B001'}`
                    : 'F001 / B001',
                  dbName: h.tenant_mapping?.db_name || `pms_tenant_${h.code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
                  dbHost: h.tenant_mapping?.db_host || c.db_host || 'localhost',
                  dbPort: h.tenant_mapping?.db_port || c.db_port || 5433,
                  dbContainerName: containerName,
                  dbStatus: h.tenant_mapping?.status || 'ACTIVE',
                  lastHealthCheck: h.tenant_mapping?.last_health_check || new Date(),
                  database: h.tenant_mapping
                    ? {
                        dbName: h.tenant_mapping.db_name,
                        dbHost: h.tenant_mapping.db_host,
                        dbPort: h.tenant_mapping.db_port,
                        containerName,
                        status: h.tenant_mapping.status,
                        lastHealthCheck: h.tenant_mapping.last_health_check,
                      }
                    : null,
                  ...urls,
                  settings: h.settings,
                };
              }),
            };
          }),
        );

        return mappedCompanies;
      }
    } catch (err: any) {
      this.logger.error(`Error fetching companies with hotels: ${err.message}`);
    }

    return [];
  }

  async provisionHotel(payload: any, actor?: IUserPayload, ipAddress?: string) {
    this.logger.log(`Provisioning database and tenant for hotel: ${payload.name || payload.code || payload.hotelName}`);
    try {
      const controlPrisma = this.connectionManager.getControlClient();
      if (controlPrisma) {
        // Resolve or create company
        let company: any = null;
        if (payload.companyId) {
          company = await controlPrisma.company.findUnique({ where: { id: payload.companyId } });
        }
        if (!company && (payload.companyRuc || payload.ruc)) {
          const searchRuc = payload.companyRuc || payload.ruc;
          company = await controlPrisma.company.findUnique({ where: { ruc: searchRuc } });
        }
        if (!company && (payload.companyName || payload.razonSocial)) {
          const companyRuc = payload.companyRuc || payload.ruc || `20${Math.floor(100000000 + Math.random() * 900000000)}`;
          company = await controlPrisma.company.create({
            data: {
              ruc: companyRuc,
              razon_social: (payload.companyName || payload.razonSocial).trim(),
              trade_name: this.cleanOptionalStr(payload.companyTradeName || payload.tradeName),
              legal_name: (payload.legalName || payload.companyName || payload.razonSocial).trim(),
              country: this.cleanOptionalStr(payload.companyCountry || payload.country) || 'Perú',
              department: this.cleanOptionalStr(payload.companyDepartment || payload.department),
              province: this.cleanOptionalStr(payload.companyProvince || payload.province),
              district: this.cleanOptionalStr(payload.companyDistrict || payload.district),
              ubigeo: this.cleanOptionalStr(payload.companyUbigeo || payload.ubigeo),
              address: this.cleanOptionalStr(payload.companyAddress || payload.address),
              postal_code: this.cleanOptionalStr(payload.companyPostalCode || payload.postalCode),
              sunat_status: this.cleanOptionalStr(payload.companySunatStatus || payload.sunatStatus),
              sunat_condition: this.cleanOptionalStr(payload.companySunatCondition || payload.sunatCondition),
              latitude: this.parseOptionalDecimal(payload.companyLatitude ?? payload.latitude),
              longitude: this.parseOptionalDecimal(payload.companyLongitude ?? payload.longitude),
              sunat_verified_at: this.parseOptionalDate(payload.companySunatVerifiedAt ?? payload.sunatVerifiedAt),
              phone: this.cleanOptionalStr(payload.companyPhone),
              email: this.cleanOptionalStr(payload.companyEmail),
              website: this.cleanOptionalStr(payload.companyWebsite || payload.website),
              contact_name: this.cleanOptionalStr(payload.contactName || payload.companyContactName),
              contact_phone: this.cleanOptionalStr(payload.contactPhone || payload.companyContactPhone),
              is_active: true,
              db_container_status: 'PROVISIONING',
            },
          });
        }
        if (!company) {
          company = await controlPrisma.company.findFirst();
        }
        if (!company) {
          throw new BadRequestException(
            'No existe ninguna empresa registrada. Proporcione companyName/razonSocial o companyId para aprovisionar el hotel.',
          );
        }

        // Validate multi-currency configuration BEFORE creating container/hotel
        const currencyPlan = await this.resolveAndValidateHotelCurrencies(
          controlPrisma,
          payload.supportedCurrencies,
          payload.defaultCurrency || payload.currency,
          payload.exchangeRates,
          payload.useOfficialRates,
        );

        // Assign plan if requested
        if (payload.planName || payload.planId) {
          const plan = payload.planId
            ? await controlPrisma.subscriptionPlan.findUnique({ where: { id: payload.planId } })
            : await controlPrisma.subscriptionPlan.findFirst({
                where: { name: { contains: payload.planName, mode: 'insensitive' } },
              });
          if (plan && company) {
            const existingSub = await controlPrisma.companySubscription.findFirst({
              where: { company_id: company.id, status: 'ACTIVE' },
            });
            if (!existingSub) {
              await controlPrisma.companySubscription.create({
                data: {
                  company_id: company.id,
                  plan_id: plan.id,
                  start_date: new Date(),
                  end_date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                  status: 'ACTIVE',
                  auto_renew: true,
                },
              });
            }
          }
        }

        // Ensure dedicated PostgreSQL 16 Docker container for the company (Container-per-Company)
        const {
          company: syncedCompany,
          container,
          dbUser,
          dbPassword,
          encryptedPassword,
        } = await this.ensureCompanyDedicatedContainer(controlPrisma, company, payload.dbPassword);
        company = syncedCompany;

        const code = (payload.code || `HOTEL-${Date.now().toString().slice(-4)}`).toUpperCase();
        let existingHotel = await controlPrisma.hotel.findUnique({
          where: { code },
        });

        const dbName = (
          payload.db_name ||
          payload.dbName ||
          `pms_tenant_${code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`
        ).toLowerCase();

        const mergedSettings = {
          ...(payload.settings || {
            tagline: payload.tagline || 'Experiencia hotelera de primer nivel',
            theme: payload.theme || 'lima',
            accentColor: payload.accentColor || '#D4AF37',
            roomsCount: payload.roomsCount || 20,
          }),
          supportedCurrencies: currencyPlan.supportedCurrencies,
        };

        if (!existingHotel) {
          existingHotel = await controlPrisma.hotel.create({
            data: {
              company_id: company.id,
              code,
              name: payload.name || payload.hotelName || `Hotel ${code}`,
              trade_name: this.cleanOptionalStr(payload.hotelTradeName || payload.tradeName) || payload.name || payload.hotelName,
              city: payload.city || payload.hotelDistrict || payload.district || 'Lima',
              department: this.cleanOptionalStr(payload.hotelDepartment || payload.department),
              province: this.cleanOptionalStr(payload.hotelProvince || payload.province),
              district: this.cleanOptionalStr(payload.hotelDistrict || payload.district),
              ubigeo: this.cleanOptionalStr(payload.hotelUbigeo || payload.ubigeo),
              postal_code: this.cleanOptionalStr(payload.hotelPostalCode || payload.postalCode),
              latitude: this.parseOptionalDecimal(payload.hotelLatitude ?? payload.latitude),
              longitude: this.parseOptionalDecimal(payload.hotelLongitude ?? payload.longitude),
              address: this.cleanOptionalStr(payload.hotelAddress || payload.address) || '',
              ruc: this.cleanOptionalStr(payload.hotelRuc || payload.ruc) || company.ruc,
              phone: this.cleanOptionalStr(payload.hotelPhone || payload.phone),
              email: this.cleanOptionalStr(payload.hotelEmail || payload.email),
              website: this.cleanOptionalStr(payload.hotelWebsite || payload.website),
              timezone: payload.timezone || 'America/Lima',
              default_currency: currencyPlan.defaultCurrency,
              status: 'ACTIVE',
              settings: mergedSettings,
            },
          });
        } else {
          existingHotel = await controlPrisma.hotel.update({
            where: { id: existingHotel.id },
            data: {
              default_currency: currencyPlan.defaultCurrency,
              settings: {
                ...((existingHotel.settings as Record<string, any>) || {}),
                supportedCurrencies: currencyPlan.supportedCurrencies,
              },
            },
          });
        }

        // Persist HotelCurrency rows in Control Plane
        if (controlPrisma.hotelCurrency) {
          await controlPrisma.hotelCurrency.deleteMany({
            where: {
              hotel_id: existingHotel.id,
              currency_code: { notIn: currencyPlan.supportedCurrencies },
            },
          });

          for (const entry of currencyPlan.entries) {
            await controlPrisma.hotelCurrency.upsert({
              where: {
                hotel_id_currency_code: {
                  hotel_id: existingHotel.id,
                  currency_code: entry.currency_code,
                },
              },
              update: {
                is_default: entry.is_default,
                exchange_rate: entry.exchange_rate,
                use_official_rate: entry.use_official_rate,
                is_active: true,
              },
              create: {
                hotel_id: existingHotel.id,
                currency_code: entry.currency_code,
                is_default: entry.is_default,
                exchange_rate: entry.exchange_rate,
                use_official_rate: entry.use_official_rate,
                is_active: true,
              },
            });
          }
        }

        const currenciesResponse: IHotelCurrency[] = currencyPlan.entries.map((e) => ({
          code: e.currency_code,
          name: e.name,
          symbol: e.symbol,
          isDefault: e.is_default,
          exchangeRate: e.exchange_rate,
          isActive: true,
          useOfficialRate: e.use_official_rate,
        }));

        // Create tenant database INSIDE the company's dedicated container and push Prisma tenant schema
        await this.dockerProvisioner.createDatabaseInContainer(
          container.containerName,
          dbUser,
          dbName,
        );

        const tenantDbUrl = buildTenantDatabaseUrl({
          hotelId: existingHotel.id,
          dbHost: container.host,
          dbPort: container.port,
          dbName,
          dbUser,
          dbPassword,
          sslMode: 'disable',
        });

        await this.dockerProvisioner.pushTenantSchema(tenantDbUrl);

        await controlPrisma.tenantDatabaseMapping.upsert({
          where: { hotel_id: existingHotel.id },
          update: {
            db_host: container.host,
            db_port: container.port,
            db_name: dbName,
            db_user: dbUser,
            db_password_encrypted: encryptedPassword,
            db_container_name: container.containerName,
            ssl_mode: 'disable',
            status: 'ACTIVE',
            last_health_check: new Date(),
          },
          create: {
            hotel_id: existingHotel.id,
            db_host: container.host,
            db_port: container.port,
            db_name: dbName,
            db_user: dbUser,
            db_password_encrypted: encryptedPassword,
            db_container_name: container.containerName,
            ssl_mode: 'disable',
            status: 'ACTIVE',
            last_health_check: new Date(),
          },
        });

        if (typeof this.connectionManager.invalidateTenantCache === 'function') {
          await this.connectionManager.invalidateTenantCache([existingHotel.id, existingHotel.code]);
        }

        // Seed foundational Per-Hotel RBAC Matrix (8 default roles + 37 permissions, 0 fake operational records)
        let tenantPrisma: any = null;
        try {
          if (typeof this.connectionManager.getTenantClient === 'function') {
            tenantPrisma = await this.connectionManager.getTenantClient(existingHotel.id);
            if (tenantPrisma && typeof seedHotelRbacFoundation === 'function') {
              await seedHotelRbacFoundation(tenantPrisma);
              this.logger.log(
                `Seeded foundational RBAC matrix (roles + permissions, zero fake rooms/guests) for hotel [${existingHotel.code}]`,
              );
            }
          }
        } catch (seedErr: any) {
          this.logger.warn(
            `Could not seed foundational RBAC matrix for hotel ${existingHotel.code}: ${seedErr.message}`,
          );
        }

        // Optional: create initial local GERENTE user inside the hotel's isolated tenant_users table
        let initialAdminCreated: {
          id: string;
          email: string;
          fullName: string;
          role: string;
        } | null = null;

        const initEmail = this.cleanOptionalStr(payload.initialAdminEmail)?.toLowerCase();
        const initPassword = this.cleanOptionalStr(payload.initialAdminPassword);
        const initName =
          this.cleanOptionalStr(payload.initialAdminName) ||
          `Gerente ${existingHotel.name}`;

        if (initEmail && initPassword) {
          if (initPassword.length < 8) {
            throw new BadRequestException(
              'La contraseña del gerente inicial debe tener al menos 8 caracteres',
            );
          }
          try {
            if (!tenantPrisma) {
              tenantPrisma = await this.connectionManager.getTenantClient(existingHotel.id);
            }
            const existingAdmin = await tenantPrisma.tenantUser.findUnique({
              where: { email: initEmail },
            });
            if (!existingAdmin) {
              let gerenteRoleId: string | null = null;
              if (tenantPrisma?.hotelRole?.findUnique) {
                try {
                  const gerenteRole = await tenantPrisma.hotelRole.findUnique({
                    where: { code: 'GERENTE' },
                    select: { id: true },
                  });
                  gerenteRoleId = gerenteRole?.id ?? null;
                } catch {}
              }

              const createdAdmin = await tenantPrisma.tenantUser.create({
                data: {
                  email: initEmail,
                  password_hash: bcrypt.hashSync(initPassword, 10),
                  full_name: initName,
                  role: 'GERENTE',
                  ...(gerenteRoleId ? { role_id: gerenteRoleId } : {}),
                  is_active: true,
                },
              });
              initialAdminCreated = {
                id: createdAdmin.id,
                email: createdAdmin.email,
                fullName: createdAdmin.full_name,
                role: createdAdmin.role,
              };
            }
          } catch (adminErr: any) {
            this.logger.warn(
              `Could not create initial tenant GERENTE for ${existingHotel.code}: ${adminErr.message}`,
            );
          }
        }

        // Optional: create independent COMPANY_SUPERADMIN for the company
        const companyAdminCreated = await this.maybeCreateInitialCompanyAdmin(
          controlPrisma,
          company,
          {
            email: payload.companyAdminEmail,
            password: payload.companyAdminPassword,
            fullName: payload.companyAdminName,
            phone: payload.companyAdminPhone,
          },
          actor,
          ipAddress,
        );

        await this.recordAudit(
          actor,
          'HOTEL_PROVISIONED',
          'Hotel',
          existingHotel.id,
          {
            code: existingHotel.code,
            name: existingHotel.name,
            companyId: company.id,
            companyRuc: company.ruc,
            dbName,
            dbContainerName: container.containerName,
            dbPort: container.port,
            initialAdminEmail: initialAdminCreated?.email ?? null,
            companyAdminEmail: companyAdminCreated?.email ?? null,
          },
          ipAddress,
        );

        const urls = this.buildUnifiedHotelUrls(existingHotel.code);

        return {
          status: 'PROVISIONED',
          hotelId: existingHotel.id,
          code: existingHotel.code,
          name: existingHotel.name,
          city: existingHotel.city,
          department: existingHotel.department ?? null,
          province: existingHotel.province ?? null,
          district: existingHotel.district ?? null,
          ubigeo: existingHotel.ubigeo ?? null,
          postalCode: existingHotel.postal_code ?? null,
          latitude: this.toNullableNumber(existingHotel.latitude),
          longitude: this.toNullableNumber(existingHotel.longitude),
          address: existingHotel.address,
          phone: existingHotel.phone ?? null,
          email: existingHotel.email ?? null,
          website: existingHotel.website ?? null,
          currency: currencyPlan.defaultCurrency,
          defaultCurrency: currencyPlan.defaultCurrency,
          supportedCurrencies: currencyPlan.supportedCurrencies,
          currencies: currenciesResponse,
          databaseCreated: dbName,
          dbPort: container.port,
          dbContainerName: container.containerName,
          container: {
            name: container.containerName,
            id: container.containerId,
            volume: container.volumeName,
            host: container.host,
            port: container.port,
            status: container.status,
            liveState: 'running',
            isDedicated: true,
          },
          companyId: company.id,
          companyName: company.razon_social,
          companyRuc: company.ruc,
          initialAdminCreated,
          companyAdminCreated,
          ...urls,
        };
      }
      throw new BadRequestException('Control Plane database client is not initialized');
    } catch (err: any) {
      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException ||
        err instanceof ConflictException
      ) {
        throw err;
      }
      this.logger.error(`Error in provisionHotel: ${err.message}`, err.stack);
      throw err;
    }
  }

  // ==========================================================================
  // COMPANIES CRUD & DEDICATED DOCKER CONTAINER MANAGEMENT
  // ==========================================================================

  async createCompany(dto: CreateCompanyDto, actor: IUserPayload, ipAddress?: string) {
    const controlPrisma = this.connectionManager.getControlClient();
    const cleanRuc = dto.ruc.trim();

    const existing = await controlPrisma.company.findUnique({ where: { ruc: cleanRuc } });
    if (existing) {
      throw new ConflictException(`Ya existe una empresa matriz registrada con el RUC '${cleanRuc}'`);
    }

    const created = await controlPrisma.company.create({
      data: {
        ruc: cleanRuc,
        razon_social: dto.razonSocial.trim(),
        trade_name: this.cleanOptionalStr(dto.tradeName),
        legal_name: (dto.legalName || dto.razonSocial).trim(),
        country: this.cleanOptionalStr(dto.country) || 'Perú',
        department: this.cleanOptionalStr(dto.department),
        province: this.cleanOptionalStr(dto.province),
        district: this.cleanOptionalStr(dto.district),
        ubigeo: this.cleanOptionalStr(dto.ubigeo),
        address: this.cleanOptionalStr(dto.address),
        postal_code: this.cleanOptionalStr(dto.postalCode),
        sunat_status: this.cleanOptionalStr(dto.sunatStatus),
        sunat_condition: this.cleanOptionalStr(dto.sunatCondition),
        latitude: this.parseOptionalDecimal(dto.latitude),
        longitude: this.parseOptionalDecimal(dto.longitude),
        sunat_verified_at: this.parseOptionalDate(dto.sunatVerifiedAt),
        phone: this.cleanOptionalStr(dto.phone),
        email: this.cleanOptionalStr(dto.email),
        website: this.cleanOptionalStr(dto.website),
        contact_name: this.cleanOptionalStr(dto.contactName),
        contact_phone: this.cleanOptionalStr(dto.contactPhone),
        is_active: dto.isActive ?? true,
        db_container_status: 'PROVISIONING',
      },
    });

    const { company: synced, container } = await this.ensureCompanyDedicatedContainer(
      controlPrisma,
      created,
    );

    const companyAdminCreated = await this.maybeCreateInitialCompanyAdmin(
      controlPrisma,
      synced,
      {
        email: dto.companyAdminEmail,
        password: dto.companyAdminPassword,
        fullName: dto.companyAdminName,
        phone: dto.companyAdminPhone,
      },
      actor,
      ipAddress,
    );

    await this.recordAudit(
      actor,
      'COMPANY_CREATED',
      'Company',
      synced.id,
      {
        ruc: synced.ruc,
        razonSocial: synced.razon_social,
        containerName: container.containerName,
        port: container.port,
        companyAdminEmail: companyAdminCreated?.email ?? null,
      },
      ipAddress,
    );

    return {
      id: synced.id,
      ruc: synced.ruc,
      razonSocial: synced.razon_social,
      tradeName: synced.trade_name ?? null,
      legalName: synced.legal_name,
      country: synced.country ?? 'Perú',
      department: synced.department ?? null,
      province: synced.province ?? null,
      district: synced.district ?? null,
      ubigeo: synced.ubigeo ?? null,
      address: synced.address ?? null,
      postalCode: synced.postal_code ?? null,
      sunatStatus: synced.sunat_status ?? null,
      sunatCondition: synced.sunat_condition ?? null,
      latitude: this.toNullableNumber(synced.latitude),
      longitude: this.toNullableNumber(synced.longitude),
      sunatVerifiedAt: synced.sunat_verified_at ? synced.sunat_verified_at.toISOString() : null,
      phone: synced.phone ?? null,
      email: synced.email ?? null,
      website: synced.website ?? null,
      contactName: synced.contact_name ?? null,
      contactPhone: synced.contact_phone ?? null,
      isActive: synced.is_active,
      createdAt: synced.createdAt,
      container: {
        name: container.containerName,
        id: container.containerId,
        volume: container.volumeName,
        host: container.host,
        port: container.port,
        status: container.status,
        liveState: 'running',
        isDedicated: true,
      },
      companyAdminCreated,
      companyAdmins: companyAdminCreated ? [companyAdminCreated] : [],
      hotelsCount: 0,
      hotels: [],
    };
  }

  async updateCompany(
    id: string,
    dto: UpdateCompanyDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma = this.connectionManager.getControlClient();
    const existing = await controlPrisma.company.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Empresa con ID '${id}' no encontrada`);
    }

    const updateData: any = {};

    if (dto.ruc !== undefined) {
      const cleanRuc = dto.ruc.trim();
      if (cleanRuc !== existing.ruc) {
        const conflict = await controlPrisma.company.findUnique({ where: { ruc: cleanRuc } });
        if (conflict) {
          throw new ConflictException(`Ya existe otra empresa registrada con el RUC '${cleanRuc}'`);
        }
        updateData.ruc = cleanRuc;
      }
    }

    if (dto.razonSocial !== undefined) updateData.razon_social = dto.razonSocial.trim();
    if (dto.tradeName !== undefined) updateData.trade_name = this.cleanOptionalStr(dto.tradeName);
    if (dto.legalName !== undefined) updateData.legal_name = dto.legalName.trim();
    if (dto.country !== undefined) updateData.country = this.cleanOptionalStr(dto.country) || 'Perú';
    if (dto.department !== undefined) updateData.department = this.cleanOptionalStr(dto.department);
    if (dto.province !== undefined) updateData.province = this.cleanOptionalStr(dto.province);
    if (dto.district !== undefined) updateData.district = this.cleanOptionalStr(dto.district);
    if (dto.ubigeo !== undefined) updateData.ubigeo = this.cleanOptionalStr(dto.ubigeo);
    if (dto.address !== undefined) updateData.address = this.cleanOptionalStr(dto.address);
    if (dto.postalCode !== undefined) updateData.postal_code = this.cleanOptionalStr(dto.postalCode);
    if (dto.sunatStatus !== undefined) updateData.sunat_status = this.cleanOptionalStr(dto.sunatStatus);
    if (dto.sunatCondition !== undefined) updateData.sunat_condition = this.cleanOptionalStr(dto.sunatCondition);
    if (dto.latitude !== undefined) updateData.latitude = this.parseOptionalDecimal(dto.latitude);
    if (dto.longitude !== undefined) updateData.longitude = this.parseOptionalDecimal(dto.longitude);
    if (dto.sunatVerifiedAt !== undefined) updateData.sunat_verified_at = this.parseOptionalDate(dto.sunatVerifiedAt);
    if (dto.phone !== undefined) updateData.phone = this.cleanOptionalStr(dto.phone);
    if (dto.email !== undefined) updateData.email = this.cleanOptionalStr(dto.email);
    if (dto.website !== undefined) updateData.website = this.cleanOptionalStr(dto.website);
    if (dto.contactName !== undefined) updateData.contact_name = this.cleanOptionalStr(dto.contactName);
    if (dto.contactPhone !== undefined) updateData.contact_phone = this.cleanOptionalStr(dto.contactPhone);
    if (dto.isActive !== undefined) updateData.is_active = dto.isActive;

    const updated = await controlPrisma.company.update({
      where: { id },
      data: updateData,
    });

    await this.recordAudit(
      actor,
      'COMPANY_UPDATED',
      'Company',
      updated.id,
      {
        ruc: updated.ruc,
        razonSocial: updated.razon_social,
        updatedFields: Object.keys(updateData),
      },
      ipAddress,
    );

    return {
      id: updated.id,
      ruc: updated.ruc,
      razonSocial: updated.razon_social,
      tradeName: updated.trade_name ?? null,
      legalName: updated.legal_name,
      country: updated.country ?? 'Perú',
      department: updated.department ?? null,
      province: updated.province ?? null,
      district: updated.district ?? null,
      ubigeo: updated.ubigeo ?? null,
      address: updated.address ?? null,
      postalCode: updated.postal_code ?? null,
      sunatStatus: updated.sunat_status ?? null,
      sunatCondition: updated.sunat_condition ?? null,
      latitude: this.toNullableNumber(updated.latitude),
      longitude: this.toNullableNumber(updated.longitude),
      sunatVerifiedAt: updated.sunat_verified_at ? updated.sunat_verified_at.toISOString() : null,
      phone: updated.phone ?? null,
      email: updated.email ?? null,
      website: updated.website ?? null,
      contactName: updated.contact_name ?? null,
      contactPhone: updated.contact_phone ?? null,
      isActive: updated.is_active,
      updatedAt: updated.updatedAt,
    };
  }

  async deleteCompany(id: string, actor: IUserPayload, ipAddress?: string) {
    const controlPrisma = this.connectionManager.getControlClient();
    const company = await controlPrisma.company.findUnique({
      where: { id },
      include: {
        hotels: {
          include: { tenant_mapping: true },
        },
      },
    });

    if (!company) {
      throw new NotFoundException(`Empresa con ID '${id}' no encontrada`);
    }

    // 1. Evict & disconnect all pooled tenant Prisma clients for this company's hotels
    for (const hotel of company.hotels || []) {
      if (typeof this.connectionManager.evictHotelConnection === 'function') {
        await this.connectionManager.evictHotelConnection(hotel.id, hotel.code);
      }
    }

    let containerRemoved = false;
    let volumeRemoved = false;

    const isDedicated = Boolean(
      company.db_container_name && company.db_container_name.startsWith('pms_company_pg_'),
    );

    // 2. Remove dedicated Docker container + volume, or drop only legacy pms_tenant_* DBs in shared pms_postgres
    if (isDedicated && company.db_container_name) {
      const removal = await this.dockerProvisioner.removeCompanyContainer(
        company.db_container_name,
        company.db_volume_name,
      );
      containerRemoved = removal.containerRemoved;
      volumeRemoved = removal.volumeRemoved;

      // Also clean up any legacy hotel DB that might still live in pms_postgres
      for (const hotel of company.hotels || []) {
        const mapping = hotel.tenant_mapping;
        if (
          mapping?.db_name?.startsWith('pms_tenant_') &&
          mapping.db_container_name === 'pms_postgres'
        ) {
          await this.dockerProvisioner
            .dropDatabaseInContainer(
              'pms_postgres',
              mapping.db_user || process.env.POSTGRES_USER || 'pms_admin',
              mapping.db_name,
            )
            .catch((err) => this.logger.warn(`Legacy DB cleanup notice: ${err.message}`));
        }
      }
    } else {
      for (const hotel of company.hotels || []) {
        const mapping = hotel.tenant_mapping;
        if (mapping?.db_name?.startsWith('pms_tenant_')) {
          const targetContainer = mapping.db_container_name || 'pms_postgres';
          const dbUser = mapping.db_user || process.env.POSTGRES_USER || 'pms_admin';
          await this.dockerProvisioner
            .dropDatabaseInContainer(targetContainer, dbUser, mapping.db_name)
            .catch((err) => this.logger.warn(`Tenant DB drop notice (${mapping.db_name}): ${err.message}`));
        }
      }
    }

    // 3. Delete company in Control Plane (cascade removes hotels, currencies, mappings, subscriptions)
    await controlPrisma.company.delete({ where: { id: company.id } });

    await this.recordAudit(
      actor,
      'COMPANY_DELETED',
      'Company',
      company.id,
      {
        ruc: company.ruc,
        razonSocial: company.razon_social,
        hotelsRemoved: company.hotels.length,
        containerName: company.db_container_name,
        containerRemoved,
        volumeRemoved,
      },
      ipAddress,
    );

    return {
      deleted: true,
      id: company.id,
      razonSocial: company.razon_social,
      hotelsRemoved: company.hotels.length,
      containerRemoved,
      volumeRemoved,
    };
  }

  async provisionCompanyContainer(id: string, actor: IUserPayload, ipAddress?: string) {
    const controlPrisma = this.connectionManager.getControlClient();
    const company = await controlPrisma.company.findUnique({
      where: { id },
      include: {
        hotels: {
          include: { tenant_mapping: true },
        },
      },
    });

    if (!company) {
      throw new NotFoundException(`Empresa con ID '${id}' no encontrada`);
    }

    const {
      company: syncedCompany,
      container,
      dbUser,
      dbPassword,
      encryptedPassword,
    } = await this.ensureCompanyDedicatedContainer(controlPrisma, company);

    let hotelsMigrated = 0;

    for (const hotel of company.hotels || []) {
      const dbName = (
        hotel.tenant_mapping?.db_name ||
        `pms_tenant_${hotel.code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`
      ).toLowerCase();

      await this.dockerProvisioner.createDatabaseInContainer(
        container.containerName,
        dbUser,
        dbName,
      );

      const tenantDbUrl = buildTenantDatabaseUrl({
        hotelId: hotel.id,
        dbHost: container.host,
        dbPort: container.port,
        dbName,
        dbUser,
        dbPassword,
        sslMode: 'disable',
      });

      await this.dockerProvisioner.pushTenantSchema(tenantDbUrl);

      await controlPrisma.tenantDatabaseMapping.upsert({
        where: { hotel_id: hotel.id },
        update: {
          db_host: container.host,
          db_port: container.port,
          db_name: dbName,
          db_user: dbUser,
          db_password_encrypted: encryptedPassword,
          db_container_name: container.containerName,
          ssl_mode: 'disable',
          status: 'ACTIVE',
          last_health_check: new Date(),
        },
        create: {
          hotel_id: hotel.id,
          db_host: container.host,
          db_port: container.port,
          db_name: dbName,
          db_user: dbUser,
          db_password_encrypted: encryptedPassword,
          db_container_name: container.containerName,
          ssl_mode: 'disable',
          status: 'ACTIVE',
          last_health_check: new Date(),
        },
      });

      if (typeof this.connectionManager.evictHotelConnection === 'function') {
        await this.connectionManager.evictHotelConnection(hotel.id, hotel.code);
      }

      hotelsMigrated++;
    }

    await this.recordAudit(
      actor,
      'COMPANY_CONTAINER_PROVISIONED',
      'Company',
      syncedCompany.id,
      {
        ruc: syncedCompany.ruc,
        razonSocial: syncedCompany.razon_social,
        containerName: container.containerName,
        port: container.port,
        hotelsMigrated,
      },
      ipAddress,
    );

    return {
      companyId: syncedCompany.id,
      razonSocial: syncedCompany.razon_social,
      ruc: syncedCompany.ruc,
      container: {
        name: container.containerName,
        id: container.containerId,
        volume: container.volumeName,
        host: container.host,
        port: container.port,
        status: container.status,
        liveState: 'running',
        isDedicated: true,
      },
      hotelsMigrated,
    };
  }

  // ==========================================================================
  // COMPANY INDEPENDENT SUPERADMINS / ADMINS CRUD (CompanyUser)
  // ==========================================================================

  async listCompanyAdmins(companyId: string) {
    const controlPrisma = this.connectionManager.getControlClient();
    const company = await controlPrisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, razon_social: true },
    });

    if (!company) {
      throw new NotFoundException(`Empresa con ID '${companyId}' no encontrada`);
    }

    const rows = await (controlPrisma as any).companyUser.findMany({
      where: { company_id: companyId },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row: any) => this.mapCompanyAdmin(row));
  }

  async createCompanyAdmin(
    companyId: string,
    dto: CreateCompanyAdminDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma = this.connectionManager.getControlClient();
    const company = await controlPrisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, razon_social: true },
    });

    if (!company) {
      throw new NotFoundException(`Empresa con ID '${companyId}' no encontrada`);
    }

    const cleanEmail = dto.email.toLowerCase().trim();
    const existing = await (controlPrisma as any).companyUser.findUnique({
      where: { email: cleanEmail },
    });

    if (existing) {
      throw new ConflictException(
        `Ya existe un administrador de empresa registrado con el correo '${cleanEmail}'`,
      );
    }

    const created = await (controlPrisma as any).companyUser.create({
      data: {
        company_id: companyId,
        email: cleanEmail,
        password_hash: bcrypt.hashSync(dto.password, 10),
        full_name: dto.fullName.trim(),
        phone: this.cleanOptionalStr(dto.phone),
        role: dto.role || 'COMPANY_SUPERADMIN',
        is_active: dto.isActive ?? true,
      },
    });

    await this.recordAudit(
      actor,
      'COMPANY_ADMIN_CREATED',
      'CompanyUser',
      created.id,
      {
        companyId: company.id,
        companyName: company.razon_social,
        email: created.email,
        role: created.role,
      },
      ipAddress,
    );

    return this.mapCompanyAdmin(created);
  }

  async updateCompanyAdmin(
    companyId: string,
    adminId: string,
    dto: UpdateCompanyAdminDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma = this.connectionManager.getControlClient();
    const existing = await (controlPrisma as any).companyUser.findFirst({
      where: { id: adminId, company_id: companyId },
    });

    if (!existing) {
      throw new NotFoundException(
        `Administrador de empresa '${adminId}' no encontrado en la empresa '${companyId}'`,
      );
    }

    const updateData: any = {};

    if (dto.email !== undefined) {
      const cleanEmail = dto.email.toLowerCase().trim();
      if (cleanEmail !== existing.email) {
        const conflict = await (controlPrisma as any).companyUser.findUnique({
          where: { email: cleanEmail },
        });
        if (conflict) {
          throw new ConflictException(
            `El correo '${cleanEmail}' ya está registrado por otro administrador de empresa`,
          );
        }
        updateData.email = cleanEmail;
      }
    }

    if (dto.fullName !== undefined) updateData.full_name = dto.fullName.trim();
    if (dto.phone !== undefined) updateData.phone = this.cleanOptionalStr(dto.phone);
    if (dto.role !== undefined) updateData.role = dto.role;
    if (dto.isActive !== undefined) updateData.is_active = dto.isActive;
    if (dto.newPassword !== undefined && dto.newPassword.trim().length > 0) {
      if (dto.newPassword.trim().length < 8) {
        throw new BadRequestException('La nueva contraseña debe tener al menos 8 caracteres');
      }
      updateData.password_hash = bcrypt.hashSync(dto.newPassword.trim(), 10);
    }

    const updated = await (controlPrisma as any).companyUser.update({
      where: { id: existing.id },
      data: updateData,
    });

    await this.recordAudit(
      actor,
      'COMPANY_ADMIN_UPDATED',
      'CompanyUser',
      updated.id,
      {
        companyId,
        email: updated.email,
        updatedFields: Object.keys(updateData).filter((k) => k !== 'password_hash'),
        passwordChanged: Boolean(updateData.password_hash),
      },
      ipAddress,
    );

    return this.mapCompanyAdmin(updated);
  }

  async deleteCompanyAdmin(
    companyId: string,
    adminId: string,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma = this.connectionManager.getControlClient();
    const existing = await (controlPrisma as any).companyUser.findFirst({
      where: { id: adminId, company_id: companyId },
    });

    if (!existing) {
      throw new NotFoundException(
        `Administrador de empresa '${adminId}' no encontrado en la empresa '${companyId}'`,
      );
    }

    await (controlPrisma as any).companyUser.delete({
      where: { id: existing.id },
    });

    await this.recordAudit(
      actor,
      'COMPANY_ADMIN_DELETED',
      'CompanyUser',
      existing.id,
      {
        companyId,
        email: existing.email,
        role: existing.role,
      },
      ipAddress,
    );

    return {
      deleted: true,
      id: existing.id,
      email: existing.email,
      companyId,
    };
  }

  // ==========================================================================
  // HOTELS UPDATE & DELETE
  // ==========================================================================

  async updateHotel(
    idOrCode: string,
    dto: UpdateHotelDto,
    actor: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma = this.connectionManager.getControlClient();
    const existing = await controlPrisma.hotel.findFirst({
      where: {
        OR: [
          { id: idOrCode },
          { code: { equals: idOrCode, mode: 'insensitive' } },
        ],
      },
      include: {
        currencies: { where: { is_active: true }, include: { currency: true } },
        tenant_mapping: true,
      },
    });

    if (!existing) {
      throw new NotFoundException(`Sede hotelera '${idOrCode}' no encontrada`);
    }

    const updateData: any = {};

    if (dto.code !== undefined) {
      const normalizedCode = dto.code.trim().toUpperCase();
      if (normalizedCode !== existing.code) {
        const conflict = await controlPrisma.hotel.findUnique({ where: { code: normalizedCode } });
        if (conflict) {
          throw new ConflictException(`Ya existe otra sede con el código '${normalizedCode}'`);
        }
        updateData.code = normalizedCode;
      }
    }

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.tradeName !== undefined) updateData.trade_name = this.cleanOptionalStr(dto.tradeName);
    if (dto.city !== undefined) updateData.city = dto.city.trim();
    if (dto.department !== undefined) updateData.department = this.cleanOptionalStr(dto.department);
    if (dto.province !== undefined) updateData.province = this.cleanOptionalStr(dto.province);
    if (dto.district !== undefined) updateData.district = this.cleanOptionalStr(dto.district);
    if (dto.ubigeo !== undefined) updateData.ubigeo = this.cleanOptionalStr(dto.ubigeo);
    if (dto.postalCode !== undefined) updateData.postal_code = this.cleanOptionalStr(dto.postalCode);
    if (dto.latitude !== undefined) updateData.latitude = this.parseOptionalDecimal(dto.latitude);
    if (dto.longitude !== undefined) updateData.longitude = this.parseOptionalDecimal(dto.longitude);
    if (dto.address !== undefined) updateData.address = dto.address.trim();
    if (dto.ruc !== undefined) updateData.ruc = this.cleanOptionalStr(dto.ruc);
    if (dto.phone !== undefined) updateData.phone = this.cleanOptionalStr(dto.phone);
    if (dto.email !== undefined) updateData.email = this.cleanOptionalStr(dto.email);
    if (dto.website !== undefined) updateData.website = this.cleanOptionalStr(dto.website);
    if (dto.timezone !== undefined) updateData.timezone = dto.timezone.trim();
    if (dto.status !== undefined) updateData.status = dto.status;

    const currentSettings = (existing.settings as Record<string, any>) || {};
    const nextSettings = { ...currentSettings };
    let settingsChanged = false;

    if (dto.roomsCount !== undefined) {
      nextSettings.roomsCount = dto.roomsCount;
      settingsChanged = true;
    }
    if (dto.tagline !== undefined) {
      nextSettings.tagline = dto.tagline;
      settingsChanged = true;
    }
    if (dto.theme !== undefined) {
      nextSettings.theme = dto.theme;
      settingsChanged = true;
    }
    if (dto.accentColor !== undefined) {
      nextSettings.accentColor = dto.accentColor;
      settingsChanged = true;
    }

    if (settingsChanged) {
      updateData.settings = nextSettings;
    }

    const updated = await controlPrisma.hotel.update({
      where: { id: existing.id },
      data: updateData,
      include: {
        currencies: { where: { is_active: true }, include: { currency: true } },
        tenant_mapping: true,
      },
    });

    if (typeof this.connectionManager.evictHotelConnection === 'function') {
      await this.connectionManager.evictHotelConnection(existing.id, existing.code);
    }
    if (typeof this.connectionManager.invalidateTenantCache === 'function') {
      await this.connectionManager.invalidateTenantCache([updated.id, updated.code]);
    }

    await this.recordAudit(
      actor,
      'HOTEL_UPDATED',
      'Hotel',
      updated.id,
      {
        code: updated.code,
        name: updated.name,
        updatedFields: Object.keys(updateData),
      },
      ipAddress,
    );

    const currencyInfo = this.mapHotelCurrencies(updated);
    const urls = this.buildUnifiedHotelUrls(updated.code);
    return {
      id: updated.id,
      companyId: updated.company_id,
      code: updated.code,
      name: updated.name,
      tradeName: updated.trade_name || updated.name,
      city: updated.city,
      department: updated.department ?? null,
      province: updated.province ?? null,
      district: updated.district ?? null,
      ubigeo: updated.ubigeo ?? null,
      postalCode: updated.postal_code ?? null,
      latitude: this.toNullableNumber(updated.latitude),
      longitude: this.toNullableNumber(updated.longitude),
      address: updated.address,
      ruc: updated.ruc,
      phone: updated.phone ?? null,
      email: updated.email ?? null,
      website: updated.website ?? null,
      timezone: updated.timezone,
      status: updated.status,
      currency: currencyInfo.defaultCurrency,
      defaultCurrency: currencyInfo.defaultCurrency,
      supportedCurrencies: currencyInfo.supportedCurrencies,
      currencies: currencyInfo.currencies,
      roomsCount: (updated.settings as any)?.roomsCount || 20,
      ...urls,
      settings: updated.settings,
      updatedAt: updated.updatedAt,
    };
  }

  async deleteHotel(idOrCode: string, actor: IUserPayload, ipAddress?: string) {
    const controlPrisma = this.connectionManager.getControlClient();
    const hotel = await controlPrisma.hotel.findFirst({
      where: {
        OR: [
          { id: idOrCode },
          { code: { equals: idOrCode, mode: 'insensitive' } },
        ],
      },
      include: {
        company: true,
        tenant_mapping: true,
      },
    });

    if (!hotel) {
      throw new NotFoundException(`Sede hotelera '${idOrCode}' no encontrada`);
    }

    // 1. Evict & disconnect pooled Prisma client + Redis cache
    if (typeof this.connectionManager.evictHotelConnection === 'function') {
      await this.connectionManager.evictHotelConnection(hotel.id, hotel.code);
    }

    // 2. Drop tenant database inside its corresponding container (company container or legacy pms_postgres)
    const dbName = hotel.tenant_mapping?.db_name;
    const targetContainer =
      hotel.tenant_mapping?.db_container_name ||
      hotel.company?.db_container_name ||
      'pms_postgres';
    const dbUser =
      hotel.tenant_mapping?.db_user ||
      hotel.company?.db_user ||
      process.env.POSTGRES_USER ||
      'pms_admin';

    let droppedDatabase: string | null = null;
    if (dbName && dbName.startsWith('pms_tenant_')) {
      try {
        await this.dockerProvisioner.dropDatabaseInContainer(targetContainer, dbUser, dbName);
        droppedDatabase = dbName;
      } catch (err: any) {
        this.logger.warn(`Could not drop DB '${dbName}' in '${targetContainer}': ${err.message}`);
      }
    }

    // 3. Delete hotel from Control Plane (cascade removes mapping & hotel_currencies)
    await controlPrisma.hotel.delete({ where: { id: hotel.id } });

    await this.recordAudit(
      actor,
      'HOTEL_DELETED',
      'Hotel',
      hotel.id,
      {
        code: hotel.code,
        name: hotel.name,
        companyId: hotel.company_id,
        droppedDatabase,
        containerName: targetContainer,
      },
      ipAddress,
    );

    return {
      deleted: true,
      id: hotel.id,
      code: hotel.code,
      name: hotel.name,
      droppedDatabase,
      containerName: targetContainer,
    };
  }

  /**
   * Updates enabled currencies, base currency, and exchange rates for an existing hotel atomically
   */
  async updateHotelCurrencies(hotelIdOrCode: string, dto: UpdateHotelCurrenciesDto) {
    const controlPrisma = this.connectionManager.getControlClient();

    const hotel = await controlPrisma.hotel.findFirst({
      where: {
        OR: [
          { id: hotelIdOrCode },
          { code: { equals: hotelIdOrCode, mode: 'insensitive' } },
        ],
      },
      include: {
        currencies: { include: { currency: true } },
      },
    });

    if (!hotel) {
      throw new NotFoundException(`Hotel '${hotelIdOrCode}' no encontrado`);
    }

    const requestedSupported = Array.isArray(dto.supportedCurrencies)
      ? dto.supportedCurrencies.map((c) => c.trim().toUpperCase()).filter(Boolean)
      : [];

    if (requestedSupported.length === 0) {
      throw new BadRequestException('Debe habilitar al menos una moneda operativa');
    }

    const desiredDefault = dto.defaultCurrency
      ? dto.defaultCurrency.trim().toUpperCase()
      : requestedSupported.includes(hotel.default_currency.toUpperCase())
        ? hotel.default_currency.toUpperCase()
        : requestedSupported[0];

    const currencyPlan = await this.resolveAndValidateHotelCurrencies(
      controlPrisma,
      requestedSupported,
      desiredDefault,
      dto.exchangeRates,
      dto.useOfficialRates,
    );

    const existingSettings = (hotel.settings as Record<string, any>) || {};
    const updatedSettings = {
      ...existingSettings,
      supportedCurrencies: currencyPlan.supportedCurrencies,
    };

    const runSync = async (tx: any) => {
      await tx.hotel.update({
        where: { id: hotel.id },
        data: {
          default_currency: currencyPlan.defaultCurrency,
          settings: updatedSettings,
        },
      });

      await tx.hotelCurrency.deleteMany({
        where: {
          hotel_id: hotel.id,
          currency_code: { notIn: currencyPlan.supportedCurrencies },
        },
      });

      for (const entry of currencyPlan.entries) {
        await tx.hotelCurrency.upsert({
          where: {
            hotel_id_currency_code: {
              hotel_id: hotel.id,
              currency_code: entry.currency_code,
            },
          },
          update: {
            is_default: entry.is_default,
            exchange_rate: entry.exchange_rate,
            use_official_rate: entry.use_official_rate,
            is_active: true,
          },
          create: {
            hotel_id: hotel.id,
            currency_code: entry.currency_code,
            is_default: entry.is_default,
            exchange_rate: entry.exchange_rate,
            use_official_rate: entry.use_official_rate,
            is_active: true,
          },
        });
      }
    };

    if (typeof controlPrisma.$transaction === 'function') {
      await controlPrisma.$transaction(async (tx) => runSync(tx));
    } else {
      await runSync(controlPrisma);
    }

    if (typeof this.connectionManager.invalidateTenantCache === 'function') {
      await this.connectionManager.invalidateTenantCache([hotel.id, hotel.code]);
    }

    const currencies: IHotelCurrency[] = currencyPlan.entries.map((e) => ({
      code: e.currency_code,
      name: e.name,
      symbol: e.symbol,
      isDefault: e.is_default,
      exchangeRate: e.exchange_rate,
      isActive: true,
      useOfficialRate: e.use_official_rate,
    }));

    return {
      hotelId: hotel.id,
      code: hotel.code,
      name: hotel.name,
      defaultCurrency: currencyPlan.defaultCurrency,
      currency: currencyPlan.defaultCurrency,
      supportedCurrencies: currencyPlan.supportedCurrencies,
      currencies,
    };
  }
}
