import * as path from 'path';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcryptjs';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import {
  ControlPrismaClient,
  SYSTEM_PERMISSIONS,
  DEFAULT_CURRENCIES,
} from '../src/index';
import { seedUbigeo } from '../src/seed/seed-ubigeo';

export async function resetCleanSuperAdmin() {
  console.log('================================================================');
  console.log('🧹 REINICIO TOTAL Y SIEMBRA DE SUPERADMIN MÍNIMO (LIMPIEZA ZERO)');
  console.log('================================================================\n');

  const control = new ControlPrismaClient();

  try {
    // ------------------------------------------------------------------------
    // 1. Limpieza Total de Control Plane (pms_global_control)
    // ------------------------------------------------------------------------
    console.log('🗑️  1. Vaciando tablas en Control Plane (pms_global_control)...');
    await control.userPermission.deleteMany({});
    await control.profileRole.deleteMany({});
    await control.rolePermission.deleteMany({});
    await control.globalAuditLog.deleteMany({});
    await control.globalUser.deleteMany({});
    await control.userProfile.deleteMany({});
    await control.role.deleteMany({});
    await control.permission.deleteMany({});
    await control.hotelCurrency.deleteMany({});
    await control.tenantDatabaseMapping.deleteMany({});
    await control.hotel.deleteMany({});
    await control.companyUser.deleteMany({});
    await control.companySubscription.deleteMany({});
    await control.company.deleteMany({});
    await control.subscriptionPlan.deleteMany({});
    await control.currency.deleteMany({
      where: { code: { notIn: DEFAULT_CURRENCIES.map((c) => c.code) } },
    });
    console.log('  ✅ Control Plane vaciado por completo (0 registros previos).');

    // ------------------------------------------------------------------------
    // 1b. Upsert del Catálogo Maestro de Monedas (ISO 4217)
    // ------------------------------------------------------------------------
    console.log('\n💱 1b. Sembrando catálogo maestro de monedas (ISO 4217)...');
    for (const c of DEFAULT_CURRENCIES) {
      await control.currency.upsert({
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
    console.log(`  ✅ ${DEFAULT_CURRENCIES.length} monedas maestras sincronizadas (${DEFAULT_CURRENCIES.map((c) => c.code).join(', ')}).`);

    // ------------------------------------------------------------------------
    // 1c. Catálogo Oficial Ubigeo Perú (INEI)
    // ------------------------------------------------------------------------
    console.log('\n🗺️  1c. Sincronizando catálogo oficial Ubigeo Perú (INEI)...');
    await seedUbigeo(control);

    // ------------------------------------------------------------------------
    // 2. Siembra del Catálogo Base de Permisos IAM
    // ------------------------------------------------------------------------
    console.log('\n🔐 2. Sembrando catálogo base de permisos IAM (~18 permisos)...');
    const createdPermissions: any[] = [];
    for (const p of SYSTEM_PERMISSIONS) {
      const perm = await control.permission.create({
        data: {
          code: p.code,
          name: p.name,
          description: p.description,
          module: p.module,
          action: p.action,
          is_system: true,
        },
      });
      createdPermissions.push(perm);
    }
    console.log(`  ✅ ${createdPermissions.length} permisos del sistema creados.`);

    // ------------------------------------------------------------------------
    // 3. Siembra del Único Rol: SUPERADMIN
    // ------------------------------------------------------------------------
    console.log('\n👑 3. Creando Rol Único: SUPERADMIN...');
    const superAdminRole = await control.role.create({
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

    // Asignar todos los permisos al rol SUPERADMIN
    for (const perm of createdPermissions) {
      await control.rolePermission.create({
        data: {
          role_id: superAdminRole.id,
          permission_id: perm.id,
        },
      });
    }
    console.log(`  ✅ Rol SUPERADMIN creado con ${createdPermissions.length} permisos vinculados.`);

    // ------------------------------------------------------------------------
    // 4. Siembra del Único Perfil de Seguridad: SUPERADMIN_GLOBAL
    // ------------------------------------------------------------------------
    console.log('\n🛡️  4. Creando Perfil de Seguridad Único: SUPERADMIN_GLOBAL...');
    const superAdminProfile = await control.userProfile.create({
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

    // Vincular rol al perfil
    await control.profileRole.create({
      data: {
        profile_id: superAdminProfile.id,
        role_id: superAdminRole.id,
      },
    });
    console.log('  ✅ Perfil SUPERADMIN_GLOBAL creado y vinculado al rol SUPERADMIN.');

    // ------------------------------------------------------------------------
    // 5. Siembra del ÚNICO GlobalUser: admin@hotel-pms.com / SuperAdmin2026!
    // ------------------------------------------------------------------------
    console.log('\n👤 5. Creando ÚNICO Usuario SuperAdmin Central...');
    const passwordHash = await bcrypt.hash('SuperAdmin2026!', 10);
    const superAdminUser = await control.globalUser.create({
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

    // Upsert idempotente de configuración general de la plataforma (GLOBAL)
    await control.platformSetting.upsert({
      where: { code: 'GLOBAL' },
      update: {},
      create: {
        code: 'GLOBAL',
        updated_by_user_id: superAdminUser.id,
      },
    });
    console.log('  ✅ Configuración general de plataforma (GLOBAL) sincronizada.');

    // Registrar en auditoría
    await control.globalAuditLog.create({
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
          profile: superAdminProfile.code,
        },
      },
    });
    console.log(`  ✅ Usuario SuperAdmin creado: ${superAdminUser.email} (Rol: ${superAdminRole.code}, Perfil: ${superAdminProfile.code})`);

    // ------------------------------------------------------------------------
    // 6. Verificación Forense Final de Conteos
    // ------------------------------------------------------------------------
    console.log('\n================================================================');
    console.log('📊 VERIFICACIÓN DE CONTEOS POST-LIMPIEZA EN CONTROL PLANE:');
    console.log('================================================================');
    const usersCount = await control.globalUser.count();
    const companyUsersCount = await control.companyUser.count();
    const rolesCount = await control.role.count();
    const profilesCount = await control.userProfile.count();
    const permissionsCount = await control.permission.count();
    const currenciesCount = await control.currency.count();
    const platformSettingsCount = await control.platformSetting.count();
    const hotelCurrenciesCount = await control.hotelCurrency.count();
    const ubigeoDeptsCount = await control.ubigeoDepartment.count();
    const ubigeoProvsCount = await control.ubigeoProvince.count();
    const ubigeoDistsCount = await control.ubigeoDistrict.count();
    const companiesCount = await control.company.count();
    const hotelsCount = await control.hotel.count();
    const mappingsCount = await control.tenantDatabaseMapping.count();
    const subsCount = await control.companySubscription.count();

    console.log(`  • global_users               : ${usersCount} (Esperado: 1) -> ${usersCount === 1 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • company_users              : ${companyUsersCount} (Esperado: 0) -> ${companyUsersCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • roles                      : ${rolesCount} (Esperado: 1) -> ${rolesCount === 1 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • user_profiles              : ${profilesCount} (Esperado: 1) -> ${profilesCount === 1 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • permissions                : ${permissionsCount} (Esperado: >=18) -> ${permissionsCount >= 18 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • currencies                 : ${currenciesCount} (Esperado: 7) -> ${currenciesCount === 7 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • platform_settings          : ${platformSettingsCount} (Esperado: 1) -> ${platformSettingsCount === 1 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • ubigeo_departments         : ${ubigeoDeptsCount} (Esperado: 25) -> ${ubigeoDeptsCount === 25 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • ubigeo_provinces           : ${ubigeoProvsCount} (Esperado: 196) -> ${ubigeoProvsCount === 196 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • ubigeo_districts           : ${ubigeoDistsCount} (Esperado: >=1874) -> ${ubigeoDistsCount >= 1874 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • hotel_currencies           : ${hotelCurrenciesCount} (Esperado: 0) -> ${hotelCurrenciesCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • companies                  : ${companiesCount} (Esperado: 0) -> ${companiesCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • hotels                     : ${hotelsCount} (Esperado: 0) -> ${hotelsCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • tenant_database_mappings   : ${mappingsCount} (Esperado: 0) -> ${mappingsCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);
    console.log(`  • company_subscriptions      : ${subsCount} (Esperado: 0) -> ${subsCount === 0 ? '✅ CORRECTO' : '❌ ERROR'}`);

    console.log('\n================================================================');
    console.log('✨ REINICIO LIMPIO COMPLETADO AL 100%');
    console.log('================================================================\n');

  } finally {
    await control.$disconnect();
  }
}

if (require.main === module) {
  resetCleanSuperAdmin()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Error en reset clean:', err);
      process.exit(1);
    });
}
