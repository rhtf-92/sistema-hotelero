import * as path from 'path';
import * as dotenv from 'dotenv';
import { execSync } from 'child_process';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

import { ControlPrismaClient, buildTenantDatabaseUrl, decryptCredentials } from '../src/index';

export async function migrateAll() {
  console.log('================================================================');
  console.log('   🛠️ PMS ENTERPRISE - MULTI-TENANT SCHEMA MIGRATION / PUSH    ');
  console.log('   Architecture: Database-per-Tenant & Centralized Control Plane');
  console.log('================================================================\n');

  const startTime = Date.now();
  const databaseDir = path.resolve(__dirname, '..');
  const controlSchema = path.resolve(databaseDir, 'prisma/schema.control.prisma');
  const tenantSchema = path.resolve(databaseDir, 'prisma/schema.tenant.prisma');
  const prismaBin = path.resolve(databaseDir, 'node_modules/prisma/build/index.js');

  // 1. Migrate / Push Control Plane Schema
  console.log('----------------------------------------------------------------');
  console.log('STEP 1: Provisioning Control Plane Schema (pms_global_control)');
  console.log('----------------------------------------------------------------');
  try {
    console.log(`Executing: prisma db push for ${controlSchema}`);
    execSync(`node "${prismaBin}" db push --schema="${controlSchema}" --accept-data-loss --skip-generate`, {
      cwd: databaseDir,
      stdio: 'inherit',
      env: { ...process.env },
      shell: true as any,
    });
    console.log('✅ Control Plane schema push succeeded!\n');
  } catch (err: any) {
    console.error('❌ Failed pushing Control Plane schema:', err.message);
    throw err;
  }

  // 2. Discover Tenant Databases
  console.log('----------------------------------------------------------------');
  console.log('STEP 2: Discovering Active Tenant Databases');
  console.log('----------------------------------------------------------------');

  const controlPrisma = new ControlPrismaClient();
  let tenantTargets: Array<{
    code: string;
    name: string;
    databaseUrl: string;
  }> = [];

  try {
    const hotels = await controlPrisma.hotel.findMany({
      where: { status: 'ACTIVE' },
      include: { tenant_mapping: true },
    });

    for (const h of hotels) {
      if (h.tenant_mapping) {
        const mapping = h.tenant_mapping;
        const decryptedPassword = decryptCredentials(mapping.db_password_encrypted);

        const databaseUrl = buildTenantDatabaseUrl({
          hotelId: h.id,
          dbHost: mapping.db_host,
          dbPort: mapping.db_port,
          dbName: mapping.db_name,
          dbUser: mapping.db_user,
          dbPassword: decryptedPassword,
          sslMode: mapping.ssl_mode,
          poolMin: mapping.pool_min,
          poolMax: mapping.pool_max,
        });

        tenantTargets.push({
          code: h.code,
          name: h.name,
          databaseUrl,
        });
      }
    }
  } catch (err: any) {
    console.warn(`⚠️ Could not query Control Plane (${err.message}). Using fallback environment tenant URLs.`);
  } finally {
    await controlPrisma.$disconnect();
  }

  // Fallback if no hotels in DB yet and TENANT_DATABASE_URL is explicitly configured
  if (tenantTargets.length === 0) {
    if (process.env.TENANT_DATABASE_URL) {
      console.log('ℹ️ Using explicit TENANT_DATABASE_URL from environment:');
      tenantTargets.push({
        code: 'TENANT-DEFAULT',
        name: 'Default Tenant',
        databaseUrl: process.env.TENANT_DATABASE_URL,
      });
    } else {
      console.log('ℹ️ No active tenant databases registered in Control Plane yet — skipping tenant push.');
    }
  }

  // 3. Migrate / Push Each Tenant Database Schema
  console.log(`\n----------------------------------------------------------------`);
  console.log(`STEP 3: Provisioning ${tenantTargets.length} Tenant Database Schemas`);
  console.log('----------------------------------------------------------------');

  for (const tenant of tenantTargets) {
    console.log(`\n📦 Provisioning Tenant: [${tenant.code}] ${tenant.name}`);
    console.log(`   Target DB: ${tenant.databaseUrl.replace(/:[^:@]+@/, ':***@')}`);

    try {
      execSync(`node "${prismaBin}" db push --schema="${tenantSchema}" --accept-data-loss --skip-generate`, {
        cwd: databaseDir,
        stdio: 'inherit',
        env: {
          ...process.env,
          TENANT_DATABASE_URL: tenant.databaseUrl,
        },
        shell: true as any,
      });
      console.log(`✅ Schema push succeeded for [${tenant.code}]`);
    } catch (err: any) {
      console.error(`❌ Failed schema push for tenant [${tenant.code}]:`, err.message);
      throw err;
    }
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('\n================================================================');
  console.log(`✨ ALL SCHEMAS MIGRATED/PUSHED SUCCESSFULLY in ${durationSec}s!`);
  console.log(`   Control Plane: Provisioned`);
  console.log(`   Tenant Databases: ${tenantTargets.length} Databases Provisioned`);
  console.log('================================================================\n');
}

// Standalone execution entrypoint
if (require.main === module) {
  migrateAll()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ [Migrate-All] Fatal error:', err);
      process.exit(1);
    });
}
