import * as path from 'path';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcryptjs';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

import { ControlPrismaClient } from '../index';
import { SYSTEM_PERMISSIONS } from '../constants/permissions';
import { DEFAULT_CURRENCIES } from '../constants/currencies';
import { seedUbigeo } from './seed-ubigeo';

export async function seedControl(prismaClient?: ControlPrismaClient) {
  const prisma = prismaClient || new ControlPrismaClient();

  console.log('🚀 [Control Plane] Iniciando siembra limpia de IAM, Monedas y SuperAdmin...');

  try {
    // 1. Limpieza de tablas previas
    console.log('  🧹 Limpiando registros previos en Control Plane...');
    await prisma.userPermission.deleteMany({});
    await prisma.profileRole.deleteMany({});
    await prisma.rolePermission.deleteMany({});
    await prisma.globalAuditLog.deleteMany({});
    await prisma.globalUser.deleteMany({});
    await prisma.userProfile.deleteMany({});
    await prisma.role.deleteMany({});
    await prisma.permission.deleteMany({});
    await prisma.hotelCurrency.deleteMany({});
    await prisma.tenantDatabaseMapping.deleteMany({});
    await prisma.hotel.deleteMany({});
    await prisma.companyUser.deleteMany({});
    await prisma.companySubscription.deleteMany({});
    await prisma.company.deleteMany({});
    await prisma.subscriptionPlan.deleteMany({});
    await prisma.currency.deleteMany({
      where: { code: { notIn: DEFAULT_CURRENCIES.map((c) => c.code) } },
    });

    // 1b. Upsert del Catálogo Maestro de Monedas (ISO 4217)
    console.log('  💱 Sembrando catálogo maestro de monedas (ISO 4217)...');
    for (const c of DEFAULT_CURRENCIES) {
      await prisma.currency.upsert({
        where: { code: c.code },
        update: {
          name: c.name,
          symbol: c.symbol,
          decimal_places: c.decimal_places,
          exchange_rate_to_pen: c.exchange_rate_to_pen,
          is_active: c.is_active,
          is_system: c.is_system,
        },
        create: {
          code: c.code,
          name: c.name,
          symbol: c.symbol,
          decimal_places: c.decimal_places,
          exchange_rate_to_pen: c.exchange_rate_to_pen,
          is_active: c.is_active,
          is_system: c.is_system,
        },
      });
    }

    // 1c. Catálogo Oficial Ubigeo Perú (INEI)
    const ubigeoStats = await seedUbigeo(prisma);

    // 2. Siembra de Permisos del Sistema (~18 permisos)
    console.log('  🔐 Sembrando catálogo de permisos...');
    const permissions: any[] = [];
    for (const p of SYSTEM_PERMISSIONS) {
      const perm = await prisma.permission.create({
        data: {
          code: p.code,
          name: p.name,
          description: p.description,
          module: p.module,
          action: p.action,
          is_system: true,
        },
      });
      permissions.push(perm);
    }

    // 3. Siembra de Rol SUPERADMIN
    console.log('  👑 Sembrando rol SUPERADMIN...');
    const superAdminRole = await prisma.role.create({
      data: {
        code: 'SUPERADMIN',
        name: 'Super Administrador',
        description: 'Acceso total y sin restricciones a todos los recursos y módulos de la plataforma central',
        color: '#ef4444',
        hierarchy_level: 100,
        is_system: true,
        is_active: true,
      },
    });

    for (const perm of permissions) {
      await prisma.rolePermission.create({
        data: {
          role_id: superAdminRole.id,
          permission_id: perm.id,
        },
      });
    }

    // 4. Siembra de Perfil SUPERADMIN_GLOBAL
    console.log('  🛡️  Sembrando perfil SUPERADMIN_GLOBAL...');
    const superAdminProfile = await prisma.userProfile.create({
      data: {
        code: 'SUPERADMIN_GLOBAL',
        name: 'Perfil Super Administrador Global',
        description: 'Perfil de seguridad con alcance global para administración de la plataforma central',
        scope: 'GLOBAL',
        session_timeout_minutes: 480,
        max_concurrent_sessions: 5,
        require_mfa: false,
        allowed_modules: ['dashboard', 'companies', 'hotels', 'subscriptions', 'iam', 'audit', 'settings'],
        is_system: true,
        is_active: true,
      },
    });

    await prisma.profileRole.create({
      data: {
        profile_id: superAdminProfile.id,
        role_id: superAdminRole.id,
      },
    });

    // 5. Siembra del ÚNICO GlobalUser: admin@hotel-pms.com / SuperAdmin2026!
    console.log('  👤 Sembrando único SuperAdmin: admin@hotel-pms.com...');
    const passwordHash = await bcrypt.hash('SuperAdmin2026!', 10);
    const superAdminUser = await prisma.globalUser.create({
      data: {
        email: 'admin@hotel-pms.com',
        password_hash: passwordHash,
        full_name: 'Super Administrador Central',
        phone: '+51 987654321',
        role: 'SUPERADMIN',
        job_title: 'Chief Information Security Officer',
        department: 'IT & Security Infrastructure',
        document_type: 'DNI',
        document_number: '00000001',
        role_id: superAdminRole.id,
        profile_id: superAdminProfile.id,
        is_active: true,
        mfa_enabled: false,
      },
    });

    // 5b. Upsert idempotente de PlatformSetting singleton (GLOBAL)
    console.log('  ⚙️  Sincronizando configuración general de la plataforma (GLOBAL)...');
    const platformSetting = await prisma.platformSetting.upsert({
      where: { code: 'GLOBAL' },
      update: {},
      create: {
        code: 'GLOBAL',
        updated_by_user_id: superAdminUser.id,
      },
    });

    await prisma.globalAuditLog.create({
      data: {
        user_id: superAdminUser.id,
        action: 'IAM_SYSTEM_INITIALIZATION',
        entity: 'System',
        entity_id: 'SYSTEM_ROOT',
        ip_address: '127.0.0.1',
        details: {
          message: 'Sistema inicializado con credenciales limpias de SuperAdmin',
          email: superAdminUser.email,
          role: superAdminRole.code,
        },
      },
    });

    console.log('✨ [Control Plane] Siembra limpia culminada exitosamente.\n');
    return {
      superAdminUser,
      superAdminRole,
      superAdminProfile,
      platformSetting,
      permissionsCount: permissions.length,
      currenciesCount: DEFAULT_CURRENCIES.length,
      ubigeo: ubigeoStats,
    };
  } finally {
    if (!prismaClient) {
      await prisma.$disconnect();
    }
  }
}

if (require.main === module) {
  seedControl()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Error en seedControl:', err);
      process.exit(1);
    });
}
