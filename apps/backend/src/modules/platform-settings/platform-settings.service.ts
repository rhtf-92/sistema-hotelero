import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import Redis from 'ioredis';
import { ConnectionManagerService } from '../tenancy/connection-manager.service';
import { IUserPayload } from '../../core/interfaces';
import {
  CreateSaasPlanDto,
  UpdatePlatformSettingsDto,
  UpdateSaasPlanDto,
  UploadPlatformLogoDto,
} from './dto/platform-settings.dto';

export interface PlatformSettingResponse {
  id: string;
  code: string;
  platformName: string;
  platformShortName: string;
  platformTagline: string;
  platformDescription: string | null;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  companyLegalName: string | null;
  companyRuc: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  websiteUrl: string | null;
  address: string | null;
  footerText: string;
  termsUrl: string | null;
  privacyUrl: string | null;
  defaultTimezone: string;
  defaultCurrency: string;
  solarDayStartHour: number;
  solarNightStartHour: number;
  sessionTimeoutMinutes: number;
  enforceStrongPasswords: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  updatedAt: string;
}

const MAX_LOGO_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB
const SAFE_DATA_URL_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const SAFE_DATA_URL_FAVICON_RE =
  /^data:image\/(png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/=\s]+)$/i;

@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);
  private cachedSettings: PlatformSettingResponse | null = null;

  constructor(private readonly connectionManager: ConnectionManagerService) {}

  private cleanOptionalStr(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private mapSetting(row: any): PlatformSettingResponse {
    const platformName = row.platform_name ?? 'Plataforma PMS';
    return {
      id: row.id,
      code: row.code || 'GLOBAL',
      platformName,
      platformShortName: row.platform_short_name ?? 'PMS',
      platformTagline: row.platform_tagline ?? 'Consola Central',
      platformDescription: row.platform_description ?? null,
      logoUrl: row.logo_url ?? null,
      logoDarkUrl: row.logo_dark_url ?? null,
      faviconUrl: row.favicon_url ?? null,
      primaryColor: row.primary_color ?? '#F59E0B',
      companyLegalName: row.company_legal_name ?? null,
      companyRuc: row.company_ruc ?? null,
      supportEmail: row.support_email ?? null,
      supportPhone: row.support_phone ?? null,
      websiteUrl: row.website_url ?? null,
      address: row.address ?? null,
      footerText: row.footer_text ?? `© ${new Date().getFullYear()} ${platformName}`,
      termsUrl: row.terms_url ?? null,
      privacyUrl: row.privacy_url ?? null,
      defaultTimezone: row.default_timezone ?? 'America/Lima',
      defaultCurrency: row.default_currency ?? 'PEN',
      solarDayStartHour: Number(row.solar_day_start_hour ?? 6),
      solarNightStartHour: Number(row.solar_night_start_hour ?? 18),
      sessionTimeoutMinutes: Number(row.session_timeout_minutes ?? 480),
      enforceStrongPasswords: row.enforce_strong_passwords !== false,
      maintenanceMode: Boolean(row.maintenance_mode),
      maintenanceMessage: row.maintenance_message ?? null,
      updatedAt:
        row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : row.updatedAt
            ? String(row.updatedAt)
            : new Date().toISOString(),
    };
  }

  private mapPlan(plan: any) {
    const featuresRaw = plan.features;
    let features: string[] = [];
    if (Array.isArray(featuresRaw)) {
      features = featuresRaw.map((f) => String(f));
    } else if (typeof featuresRaw === 'string') {
      try {
        const parsed = JSON.parse(featuresRaw);
        if (Array.isArray(parsed)) features = parsed.map((f) => String(f));
      } catch {
        features = [];
      }
    }

    const activeSubscriptionsCount = Array.isArray(plan.subscriptions)
      ? plan.subscriptions.filter((s: any) => s.status === 'ACTIVE').length
      : Number(plan._count?.subscriptions ?? 0);

    return {
      id: plan.id,
      name: plan.name,
      maxHotels: Number(plan.max_hotels),
      maxRoomsPerHotel: Number(plan.max_rooms_per_hotel),
      price: Number(plan.price),
      features,
      isActive: Boolean(plan.is_active),
      activeSubscriptionsCount,
      totalSubscriptionsCount: Number(plan._count?.subscriptions ?? activeSubscriptionsCount),
      createdAt: plan.createdAt,
    };
  }

  /**
   * Strict security validation for uploaded logos / favicons:
   * - Allows null / empty string (resets to default emblem)
   * - Allows base64 Data URL for image/png, image/jpeg, image/webp (and image/x-icon for favicon) <= 1.5MB
   * - Allows safe https:// URLs
   * - Strictly blocks SVG, <script>, javascript:, or spoofed payloads with 400 BadRequestException
   */
  validateLogoAsset(
    raw: string | null | undefined,
    variant: 'light' | 'dark' | 'favicon',
  ): string | null {
    if (raw === null || raw === undefined) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    const lower = trimmed.toLowerCase();
    if (
      lower.includes('<svg') ||
      lower.includes('<script') ||
      lower.includes('javascript:') ||
      lower.includes('data:image/svg') ||
      lower.includes('data:text/html') ||
      lower.includes('onerror=') ||
      lower.includes('onload=')
    ) {
      throw new BadRequestException(
        'Contenido de imagen rechazado por seguridad: SVG y scripts no están permitidos.',
      );
    }

    if (/^data:/i.test(trimmed)) {
      const matcher =
        variant === 'favicon' ? SAFE_DATA_URL_FAVICON_RE : SAFE_DATA_URL_IMAGE_RE;
      const match = trimmed.match(matcher);
      if (!match) {
        throw new BadRequestException(
          variant === 'favicon'
            ? 'Formato de favicon no permitido. Usa PNG, JPG, WEBP o ICO en base64.'
            : 'Formato de logotipo no permitido. Usa únicamente PNG, JPG o WEBP (sin SVG).',
        );
      }

      const b64Payload = match[2].replace(/\s+/g, '');
      const decoded = Buffer.from(b64Payload, 'base64');
      if (decoded.byteLength === 0) {
        throw new BadRequestException('La imagen cargada está vacía o corrupta.');
      }
      if (decoded.byteLength > MAX_LOGO_BYTES) {
        throw new BadRequestException(
          'El archivo excede el límite máximo permitido de 1.5 MB.',
        );
      }

      // Inspect decoded bytes prefix to block spoofed SVG/HTML disguised as PNG/JPEG
      const headerSnippet = decoded.subarray(0, 256).toString('utf8').toLowerCase();
      if (
        headerSnippet.includes('<svg') ||
        headerSnippet.includes('<script') ||
        headerSnippet.includes('<!doctype html') ||
        headerSnippet.includes('<html')
      ) {
        throw new BadRequestException(
          'Contenido malicioso o SVG embebido detectado dentro del archivo de imagen.',
        );
      }

      return trimmed;
    }

    if (/^https:\/\//i.test(trimmed)) {
      if (trimmed.length > 2048) {
        throw new BadRequestException('La URL del logotipo es demasiado larga.');
      }
      if (/\.svg(\?|#|$)/i.test(trimmed)) {
        throw new BadRequestException('Las URLs .svg no están permitidas por política de seguridad.');
      }
      return trimmed;
    }

    throw new BadRequestException(
      'Formato de logotipo inválido. Sube una imagen PNG/JPG/WEBP válida o una URL https:// segura.',
    );
  }

  private async recordAudit(
    actor: IUserPayload | undefined,
    action: string,
    entity: string,
    entityId?: string | null,
    details?: Record<string, any>,
    ipAddress?: string,
  ): Promise<void> {
    try {
      const controlPrisma: any = this.connectionManager.getControlClient();
      if (!controlPrisma?.globalAuditLog?.create) return;

      let validUserId: string | null = null;
      if (actor?.userId && controlPrisma.globalUser?.findUnique) {
        const exists = await controlPrisma.globalUser.findUnique({
          where: { id: actor.userId },
          select: { id: true },
        });
        if (exists) validUserId = exists.id;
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

  invalidateCache(): void {
    this.cachedSettings = null;
  }

  async getSettings(): Promise<PlatformSettingResponse> {
    if (this.cachedSettings) {
      return this.cachedSettings;
    }

    const controlPrisma: any = this.connectionManager.getControlClient();
    let row = await controlPrisma.platformSetting.findUnique({
      where: { code: 'GLOBAL' },
    });

    if (!row) {
      const defaultPlatformName = 'Plataforma PMS';
      row = await controlPrisma.platformSetting.upsert({
        where: { code: 'GLOBAL' },
        update: {},
        create: {
          code: 'GLOBAL',
          platform_name: defaultPlatformName,
          platform_short_name: 'PMS',
          platform_tagline: 'Consola Central',
          primary_color: '#F59E0B',
          footer_text: `© ${new Date().getFullYear()} ${defaultPlatformName}`,
          default_timezone: 'America/Lima',
          default_currency: 'PEN',
          solar_day_start_hour: 6,
          solar_night_start_hour: 18,
          session_timeout_minutes: 480,
          enforce_strong_passwords: true,
          maintenance_mode: false,
        },
      });
    }

    const mapped = this.mapSetting(row);
    this.cachedSettings = mapped;
    return mapped;
  }

  async updateSettings(
    dto: UpdatePlatformSettingsDto,
    actor?: IUserPayload,
    ipAddress?: string,
  ): Promise<PlatformSettingResponse> {
    const current = await this.getSettings();
    const controlPrisma: any = this.connectionManager.getControlClient();

    const nextDayHour = dto.solarDayStartHour ?? current.solarDayStartHour;
    const nextNightHour = dto.solarNightStartHour ?? current.solarNightStartHour;
    if (nextDayHour >= nextNightHour) {
      throw new BadRequestException(
        'La hora de inicio solar diurno debe ser estrictamente menor a la hora de inicio nocturno.',
      );
    }

    if (dto.companyRuc !== undefined) {
      const cleanRuc = this.cleanOptionalStr(dto.companyRuc);
      if (cleanRuc && !/^\d{11}$/.test(cleanRuc)) {
        throw new BadRequestException('El RUC de la operadora debe tener exactamente 11 dígitos numéricos.');
      }
    }

    const updateData: Record<string, any> = {
      updated_by_user_id: actor?.userId ?? null,
    };

    if (dto.platformName !== undefined) {
      const clean = dto.platformName.trim();
      if (!clean) throw new BadRequestException('El nombre de la plataforma no puede estar vacío.');
      updateData.platform_name = clean;
    }
    if (dto.platformShortName !== undefined) {
      const clean = dto.platformShortName.trim();
      if (!clean) throw new BadRequestException('La sigla de la plataforma no puede estar vacía.');
      updateData.platform_short_name = clean;
    }
    if (dto.platformTagline !== undefined) {
      updateData.platform_tagline = dto.platformTagline.trim() || 'Consola Central';
    }
    if (dto.platformDescription !== undefined) {
      updateData.platform_description = this.cleanOptionalStr(dto.platformDescription);
    }
    if (dto.logoUrl !== undefined) {
      updateData.logo_url = this.validateLogoAsset(dto.logoUrl, 'light');
    }
    if (dto.logoDarkUrl !== undefined) {
      updateData.logo_dark_url = this.validateLogoAsset(dto.logoDarkUrl, 'dark');
    }
    if (dto.faviconUrl !== undefined) {
      updateData.favicon_url = this.validateLogoAsset(dto.faviconUrl, 'favicon');
    }
    if (dto.primaryColor !== undefined) {
      updateData.primary_color = dto.primaryColor.trim().toUpperCase();
    }
    if (dto.companyLegalName !== undefined) {
      updateData.company_legal_name = this.cleanOptionalStr(dto.companyLegalName);
    }
    if (dto.companyRuc !== undefined) {
      updateData.company_ruc = this.cleanOptionalStr(dto.companyRuc);
    }
    if (dto.supportEmail !== undefined) {
      updateData.support_email = this.cleanOptionalStr(dto.supportEmail);
    }
    if (dto.supportPhone !== undefined) {
      updateData.support_phone = this.cleanOptionalStr(dto.supportPhone);
    }
    if (dto.websiteUrl !== undefined) {
      updateData.website_url = this.cleanOptionalStr(dto.websiteUrl);
    }
    if (dto.address !== undefined) {
      updateData.address = this.cleanOptionalStr(dto.address);
    }
    if (dto.footerText !== undefined) {
      const effectivePlatformName = updateData.platform_name ?? current.platformName ?? 'Plataforma PMS';
      updateData.footer_text =
        dto.footerText.trim() || `© ${new Date().getFullYear()} ${effectivePlatformName}`;
    }
    if (dto.termsUrl !== undefined) {
      updateData.terms_url = this.cleanOptionalStr(dto.termsUrl);
    }
    if (dto.privacyUrl !== undefined) {
      updateData.privacy_url = this.cleanOptionalStr(dto.privacyUrl);
    }
    if (dto.defaultTimezone !== undefined) {
      updateData.default_timezone = dto.defaultTimezone.trim() || 'America/Lima';
    }
    if (dto.defaultCurrency !== undefined) {
      updateData.default_currency = dto.defaultCurrency.trim().toUpperCase() || 'PEN';
    }
    if (dto.solarDayStartHour !== undefined) {
      updateData.solar_day_start_hour = dto.solarDayStartHour;
    }
    if (dto.solarNightStartHour !== undefined) {
      updateData.solar_night_start_hour = dto.solarNightStartHour;
    }
    if (dto.sessionTimeoutMinutes !== undefined) {
      updateData.session_timeout_minutes = dto.sessionTimeoutMinutes;
    }
    if (dto.enforceStrongPasswords !== undefined) {
      updateData.enforce_strong_passwords = dto.enforceStrongPasswords;
    }
    if (dto.maintenanceMode !== undefined) {
      updateData.maintenance_mode = dto.maintenanceMode;
    }
    if (dto.maintenanceMessage !== undefined) {
      updateData.maintenance_message = this.cleanOptionalStr(dto.maintenanceMessage);
    }

    const updated = await controlPrisma.platformSetting.upsert({
      where: { code: 'GLOBAL' },
      update: updateData,
      create: {
        code: 'GLOBAL',
        ...updateData,
      },
    });

    const mapped = this.mapSetting(updated);
    this.cachedSettings = mapped;

    await this.recordAudit(
      actor,
      'PLATFORM_SETTINGS_UPDATED',
      'PlatformSetting',
      updated.id,
      {
        updatedFields: Object.keys(updateData).filter((k) => k !== 'updated_by_user_id'),
        platformName: mapped.platformName,
      },
      ipAddress,
    );

    return mapped;
  }

  async uploadLogo(
    dto: UploadPlatformLogoDto,
    actor?: IUserPayload,
    ipAddress?: string,
  ): Promise<PlatformSettingResponse> {
    const validatedUrl = this.validateLogoAsset(dto.dataUrl ?? null, dto.variant);
    const columnMap: Record<'light' | 'dark' | 'favicon', string> = {
      light: 'logo_url',
      dark: 'logo_dark_url',
      favicon: 'favicon_url',
    };
    const column = columnMap[dto.variant];
    const controlPrisma: any = this.connectionManager.getControlClient();

    const updated = await controlPrisma.platformSetting.upsert({
      where: { code: 'GLOBAL' },
      update: {
        [column]: validatedUrl,
        updated_by_user_id: actor?.userId ?? null,
      },
      create: {
        code: 'GLOBAL',
        [column]: validatedUrl,
        updated_by_user_id: actor?.userId ?? null,
      },
    });

    const mapped = this.mapSetting(updated);
    this.cachedSettings = mapped;

    await this.recordAudit(
      actor,
      'PLATFORM_LOGO_UPDATED',
      'PlatformSetting',
      updated.id,
      {
        variant: dto.variant,
        action: validatedUrl ? 'UPLOADED' : 'RESET_DEFAULT',
        payloadBytes: validatedUrl ? validatedUrl.length : 0,
      },
      ipAddress,
    );

    return mapped;
  }

  private async checkRedisHealth(): Promise<{ status: 'CONNECTED' | 'UNAVAILABLE'; latencyMs?: number }> {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    const password = process.env.REDIS_PASSWORD || 'redis_secure_pass123';

    const client = new Redis({
      host,
      port,
      password: password || undefined,
      lazyConnect: true,
      connectTimeout: 1200,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });

    try {
      const t0 = Date.now();
      await client.connect();
      const pong = await client.ping();
      const latencyMs = Date.now() - t0;
      return { status: pong === 'PONG' ? 'CONNECTED' : 'UNAVAILABLE', latencyMs };
    } catch {
      return { status: 'UNAVAILABLE' };
    } finally {
      try {
        await client.quit();
      } catch {
        client.disconnect();
      }
    }
  }

  async getDiagnostics() {
    const controlPrisma: any = this.connectionManager.getControlClient();

    let dbStatus: 'HEALTHY' | 'ERROR' = 'HEALTHY';
    let latencyMs = 0;
    try {
      const t0 = Date.now();
      if (typeof controlPrisma.$queryRawUnsafe === 'function') {
        await controlPrisma.$queryRawUnsafe('SELECT 1');
      } else if (controlPrisma.platformSetting?.count) {
        await controlPrisma.platformSetting.count();
      }
      latencyMs = Date.now() - t0;
    } catch {
      dbStatus = 'ERROR';
    }

    const safeCount = async (model: any): Promise<number> => {
      try {
        if (model && typeof model.count === 'function') {
          return await model.count();
        }
      } catch {}
      return 0;
    };

    const [
      companies,
      hotels,
      globalUsers,
      companyUsers,
      roles,
      profiles,
      permissions,
      auditLogs,
      plans,
      redis,
      usdCurrency,
    ] = await Promise.all([
      safeCount(controlPrisma.company),
      safeCount(controlPrisma.hotel),
      safeCount(controlPrisma.globalUser),
      safeCount(controlPrisma.companyUser),
      safeCount(controlPrisma.role),
      safeCount(controlPrisma.userProfile),
      safeCount(controlPrisma.permission),
      safeCount(controlPrisma.globalAuditLog),
      safeCount(controlPrisma.subscriptionPlan),
      this.checkRedisHealth(),
      controlPrisma.currency?.findUnique
        ? controlPrisma.currency.findUnique({ where: { code: 'USD' } }).catch(() => null)
        : Promise.resolve(null),
    ]);

    const latestCurrencySync = usdCurrency
      ? {
          rateSource: usdCurrency.rate_source ?? null,
          lastSyncedAt: usdCurrency.last_synced_at
            ? new Date(usdCurrency.last_synced_at).toISOString()
            : null,
          usdSellRate: Number(usdCurrency.sell_rate ?? usdCurrency.exchange_rate_to_pen ?? 0),
        }
      : null;

    return {
      controlDb: {
        status: dbStatus,
        latencyMs,
      },
      redis,
      counts: {
        companies,
        hotels,
        globalUsers,
        companyUsers,
        roles,
        profiles,
        permissions,
        auditLogs,
        plans,
      },
      latestCurrencySync,
      serverTime: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
    };
  }

  // ==========================================================================
  // SAAS SUBSCRIPTION PLANS CRUD
  // ==========================================================================

  async listPlans() {
    const controlPrisma: any = this.connectionManager.getControlClient();
    const plans = await controlPrisma.subscriptionPlan.findMany({
      include: {
        _count: { select: { subscriptions: true } },
        subscriptions: {
          where: { status: 'ACTIVE' },
          select: { id: true, status: true },
        },
      },
      orderBy: { price: 'asc' },
    });
    return plans.map((p: any) => this.mapPlan(p));
  }

  async createPlan(
    dto: CreateSaasPlanDto,
    actor?: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma: any = this.connectionManager.getControlClient();
    const cleanName = dto.name.trim();

    const existing = await controlPrisma.subscriptionPlan.findFirst({
      where: { name: { equals: cleanName, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Ya existe un plan SaaS con el nombre '${cleanName}'`);
    }

    const created = await controlPrisma.subscriptionPlan.create({
      data: {
        name: cleanName,
        max_hotels: dto.maxHotels,
        max_rooms_per_hotel: dto.maxRoomsPerHotel,
        price: dto.price,
        features: Array.isArray(dto.features)
          ? dto.features.map((f) => f.trim()).filter(Boolean)
          : [],
        is_active: dto.isActive ?? true,
      },
    });

    await this.recordAudit(
      actor,
      'SAAS_PLAN_CREATED',
      'SubscriptionPlan',
      created.id,
      { name: created.name, price: Number(created.price), maxHotels: created.max_hotels },
      ipAddress,
    );

    return this.mapPlan({ ...created, subscriptions: [], _count: { subscriptions: 0 } });
  }

  async updatePlan(
    id: string,
    dto: UpdateSaasPlanDto,
    actor?: IUserPayload,
    ipAddress?: string,
  ) {
    const controlPrisma: any = this.connectionManager.getControlClient();
    const existing = await controlPrisma.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Plan SaaS '${id}' no encontrado`);
    }

    const updateData: Record<string, any> = {};
    if (dto.name !== undefined) {
      const cleanName = dto.name.trim();
      if (!cleanName) throw new BadRequestException('El nombre del plan no puede estar vacío');
      if (cleanName.toLowerCase() !== existing.name.toLowerCase()) {
        const conflict = await controlPrisma.subscriptionPlan.findFirst({
          where: { name: { equals: cleanName, mode: 'insensitive' }, id: { not: id } },
        });
        if (conflict) {
          throw new ConflictException(`Ya existe otro plan SaaS con el nombre '${cleanName}'`);
        }
      }
      updateData.name = cleanName;
    }
    if (dto.maxHotels !== undefined) updateData.max_hotels = dto.maxHotels;
    if (dto.maxRoomsPerHotel !== undefined) updateData.max_rooms_per_hotel = dto.maxRoomsPerHotel;
    if (dto.price !== undefined) updateData.price = dto.price;
    if (dto.features !== undefined) {
      updateData.features = dto.features.map((f) => f.trim()).filter(Boolean);
    }
    if (dto.isActive !== undefined) updateData.is_active = dto.isActive;

    const updated = await controlPrisma.subscriptionPlan.update({
      where: { id },
      data: updateData,
      include: {
        _count: { select: { subscriptions: true } },
        subscriptions: { where: { status: 'ACTIVE' }, select: { id: true, status: true } },
      },
    });

    await this.recordAudit(
      actor,
      'SAAS_PLAN_UPDATED',
      'SubscriptionPlan',
      updated.id,
      { name: updated.name, updatedFields: Object.keys(updateData) },
      ipAddress,
    );

    return this.mapPlan(updated);
  }

  async deletePlan(id: string, actor?: IUserPayload, ipAddress?: string) {
    const controlPrisma: any = this.connectionManager.getControlClient();
    const existing = await controlPrisma.subscriptionPlan.findUnique({
      where: { id },
      include: {
        subscriptions: { where: { status: 'ACTIVE' }, select: { id: true } },
        _count: { select: { subscriptions: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Plan SaaS '${id}' no encontrado`);
    }

    const activeCount = Array.isArray(existing.subscriptions) ? existing.subscriptions.length : 0;
    const totalCount = Number(existing._count?.subscriptions ?? activeCount);

    if (activeCount > 0) {
      throw new ConflictException(
        `No se puede eliminar el plan '${existing.name}' porque tiene ${activeCount} suscripción(es) activa(s).`,
      );
    }

    if (totalCount > 0) {
      throw new ConflictException(
        `No se puede eliminar el plan '${existing.name}' porque tiene ${totalCount} suscripción(es) histórica(s) asociada(s). Desactívelo en su lugar (isActive: false).`,
      );
    }

    await controlPrisma.subscriptionPlan.delete({ where: { id } });

    await this.recordAudit(
      actor,
      'SAAS_PLAN_DELETED',
      'SubscriptionPlan',
      existing.id,
      { name: existing.name },
      ipAddress,
    );

    return {
      deleted: true,
      id: existing.id,
      name: existing.name,
    };
  }
}
