import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type DockerLiveState = 'running' | 'exited' | 'missing' | 'unknown';

export interface EnsureCompanyContainerParams {
  companyId: string;
  ruc: string;
  dbUser: string;
  dbPassword: string;
  preferredPort: number;
}

export interface ProvisionedContainerInfo {
  containerName: string;
  containerId: string;
  volumeName: string;
  host: string;
  port: number;
  status: 'RUNNING';
}

const MANAGED_CONTAINER_REGEX = /^pms_company_pg_[a-z0-9_]+$/;
const MANAGED_VOLUME_REGEX = /^pms_company_vol_[a-z0-9_]+$/;
const SAFE_DB_NAME_REGEX = /^[a-z0-9_]+$/;
const PROTECTED_CONTAINERS = new Set(['pms_postgres', 'pms_redis']);

@Injectable()
export class DockerProvisionerService {
  private readonly logger = new Logger(DockerProvisionerService.name);
  private readonly dockerNetwork = process.env.PMS_DOCKER_NETWORK || 'pms_network';
  private readonly postgresImage = process.env.PMS_POSTGRES_IMAGE || 'postgres:16-alpine';

  /**
   * Builds deterministic, validated container and volume names for a company
   */
  buildCompanyResourceNames(rucOrSlug: string): {
    containerName: string;
    volumeName: string;
  } {
    const clean = (rucOrSlug || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (!clean) {
      throw new BadRequestException('Identificador RUC/slug inválido para el contenedor de empresa');
    }
    const containerName = `pms_company_pg_${clean}`;
    const volumeName = `pms_company_vol_${clean}`;
    this.assertManagedContainerName(containerName);
    this.assertManagedVolumeName(volumeName);
    return { containerName, volumeName };
  }

  private assertManagedContainerName(containerName: string): void {
    if (
      !containerName ||
      PROTECTED_CONTAINERS.has(containerName) ||
      !MANAGED_CONTAINER_REGEX.test(containerName)
    ) {
      throw new BadRequestException(
        `Nombre de contenedor no permitido o protegido: '${containerName}'`,
      );
    }
  }

  private assertManagedVolumeName(volumeName: string): void {
    if (!volumeName || !MANAGED_VOLUME_REGEX.test(volumeName)) {
      throw new BadRequestException(
        `Nombre de volumen no permitido o protegido: '${volumeName}'`,
      );
    }
  }

  private assertAllowedDatabaseTargetContainer(containerName: string): void {
    if (containerName === 'pms_postgres') {
      return;
    }
    this.assertManagedContainerName(containerName);
  }

  private assertSafeDbName(dbName: string, requireTenantPrefix = false): void {
    if (!dbName || !SAFE_DB_NAME_REGEX.test(dbName)) {
      throw new BadRequestException(`Nombre de base de datos inválido: '${dbName}'`);
    }
    if (requireTenantPrefix && !dbName.startsWith('pms_tenant_')) {
      throw new BadRequestException(
        `Por seguridad, solo se permite eliminar bases de datos con prefijo 'pms_tenant_' (recibido: '${dbName}')`,
      );
    }
  }

  private async runDocker(
    args: string[],
    timeoutMs = 30000,
  ): Promise<{ stdout: string; stderr: string }> {
    const result = await execFileAsync('docker', args, {
      timeout: timeoutMs,
      windowsHide: true,
    });
    return {
      stdout: (result.stdout || '').toString().trim(),
      stderr: (result.stderr || '').toString().trim(),
    };
  }

  private isPortFreeOnOs(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.unref();
      server.once('error', () => {
        resolve(false);
      });
      server.once('listening', () => {
        server.close(() => resolve(true));
      });
      server.listen(port, '127.0.0.1');
    });
  }

  /**
   * Finds the first available TCP port >= startPort not in usedPorts and free on the OS
   */
  async allocateAvailablePort(usedPorts: number[], startPort = 5440): Promise<number> {
    const usedSet = new Set(usedPorts.filter((p) => Number.isInteger(p) && p > 0));
    const maxPort = startPort + 500;

    for (let port = startPort; port <= maxPort; port++) {
      if (usedSet.has(port)) continue;
      const free = await this.isPortFreeOnOs(port);
      if (free) {
        return port;
      }
    }

    throw new BadRequestException(
      `No se encontró un puerto TCP disponible entre ${startPort} y ${maxPort} para aprovisionar el contenedor PostgreSQL`,
    );
  }

  /**
   * Inspects Docker container state ('running' | 'exited' | 'missing' | 'unknown')
   */
  async inspectContainerState(containerName: string): Promise<DockerLiveState> {
    if (!containerName) return 'missing';
    try {
      const { stdout } = await this.runDocker(
        ['inspect', '--format', '{{.State.Status}}', containerName],
        5000,
      );
      const status = stdout.toLowerCase().trim();
      if (status === 'running') return 'running';
      if (status === 'exited' || status === 'created' || status === 'paused' || status === 'dead') {
        return 'exited';
      }
      return 'unknown';
    } catch (err: any) {
      const msg = `${err?.stderr || ''} ${err?.message || ''}`.toLowerCase();
      if (msg.includes('no such object') || msg.includes('no such container')) {
        return 'missing';
      }
      return 'unknown';
    }
  }

  private async waitForPostgresReady(
    containerName: string,
    dbUser: string,
    maxWaitMs = 25000,
  ): Promise<void> {
    const deadline = Date.now() + maxWaitMs;
    let lastErr = '';

    while (Date.now() < deadline) {
      try {
        await this.runDocker(['exec', containerName, 'pg_isready', '-U', dbUser], 5000);
        // Small grace pause so initial postgres restart after initdb completes cleanly
        await new Promise((r) => setTimeout(r, 400));
        await this.runDocker(
          ['exec', containerName, 'psql', '-U', dbUser, '-d', 'postgres', '-tAc', 'SELECT 1'],
          5000,
        );
        return;
      } catch (err: any) {
        lastErr = err?.stderr || err?.message || 'not ready';
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    throw new Error(
      `PostgreSQL dentro del contenedor '${containerName}' no respondió listo tras ${maxWaitMs / 1000}s (${lastErr})`,
    );
  }

  private async readContainerHostPort(containerName: string, fallbackPort: number): Promise<number> {
    try {
      const { stdout } = await this.runDocker(['port', containerName, '5432/tcp'], 5000);
      const match = stdout.match(/:(\d+)/);
      if (match && match[1]) {
        return parseInt(match[1], 10);
      }
    } catch {}
    return fallbackPort;
  }

  /**
   * Ensures an independent PostgreSQL 16 Docker container exists and is running for a company
   */
  async ensureCompanyContainer(
    params: EnsureCompanyContainerParams,
  ): Promise<ProvisionedContainerInfo> {
    const { containerName, volumeName } = this.buildCompanyResourceNames(
      params.ruc || params.companyId,
    );
    const dbUser = (params.dbUser || 'pms_admin').replace(/[^a-zA-Z0-9_]/g, '');
    const dbPassword = params.dbPassword || process.env.POSTGRES_PASSWORD || 'pms_secure_pass123';

    const state = await this.inspectContainerState(containerName);

    if (state !== 'missing') {
      if (state !== 'running') {
        this.logger.log(`Starting existing company container '${containerName}'...`);
        await this.runDocker(['start', containerName], 20000);
      }
      const { stdout: containerId } = await this.runDocker(
        ['inspect', '--format', '{{.Id}}', containerName],
        5000,
      );
      const actualPort = await this.readContainerHostPort(containerName, params.preferredPort);
      await this.waitForPostgresReady(containerName, dbUser, 25000);

      return {
        containerName,
        containerId: containerId.trim(),
        volumeName,
        host: 'localhost',
        port: actualPort,
        status: 'RUNNING',
      };
    }

    this.logger.log(
      `Provisioning dedicated PostgreSQL 16 container '${containerName}' on port ${params.preferredPort}...`,
    );

    const runArgs = [
      'run',
      '-d',
      '--name',
      containerName,
      '--restart',
      'unless-stopped',
      '--network',
      this.dockerNetwork,
      '-p',
      `${params.preferredPort}:5432`,
      '-e',
      `POSTGRES_USER=${dbUser}`,
      '-e',
      `POSTGRES_PASSWORD=${dbPassword}`,
      '-e',
      'POSTGRES_DB=postgres',
      '-v',
      `${volumeName}:/var/lib/postgresql/data`,
      '--label',
      'pms.managed=true',
      '--label',
      `pms.company_id=${params.companyId}`,
      '--label',
      `pms.company_ruc=${params.ruc}`,
      this.postgresImage,
    ];

    const { stdout: containerId } = await this.runDocker(runArgs, 60000);
    await this.waitForPostgresReady(containerName, dbUser, 25000);

    const actualPort = await this.readContainerHostPort(containerName, params.preferredPort);
    this.logger.log(
      `Company container '${containerName}' is RUNNING on localhost:${actualPort} (ID: ${containerId.slice(0, 12)})`,
    );

    return {
      containerName,
      containerId: containerId.trim(),
      volumeName,
      host: 'localhost',
      port: actualPort,
      status: 'RUNNING',
    };
  }

  /**
   * Creates a hotel tenant database inside the target company PostgreSQL container
   * and enables uuid-ossp + pgcrypto extensions
   */
  async createDatabaseInContainer(
    containerName: string,
    dbUser: string,
    dbName: string,
  ): Promise<void> {
    this.assertAllowedDatabaseTargetContainer(containerName);
    const cleanDb = dbName.toLowerCase().trim();
    this.assertSafeDbName(cleanDb, false);
    const cleanUser = (dbUser || 'pms_admin').replace(/[^a-zA-Z0-9_]/g, '');

    const { stdout: existsOut } = await this.runDocker(
      [
        'exec',
        containerName,
        'psql',
        '-U',
        cleanUser,
        '-d',
        'postgres',
        '-tAc',
        `SELECT 1 FROM pg_database WHERE datname='${cleanDb}'`,
      ],
      15000,
    );

    if (existsOut.trim() !== '1') {
      await this.runDocker(
        [
          'exec',
          containerName,
          'psql',
          '-U',
          cleanUser,
          '-d',
          'postgres',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          `CREATE DATABASE "${cleanDb}"`,
        ],
        15000,
      );
      this.logger.log(`Created database '${cleanDb}' inside container '${containerName}'`);
    }

    await this.runDocker(
      [
        'exec',
        containerName,
        'psql',
        '-U',
        cleanUser,
        '-d',
        cleanDb,
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; CREATE EXTENSION IF NOT EXISTS "pgcrypto";',
      ],
      15000,
    );
  }

  private resolveDatabasePackagePaths(): {
    databaseDir: string;
    tenantSchemaPath: string;
    prismaBin: string;
  } {
    const candidates = [
      path.resolve(__dirname, '../../../../../packages/database'),
      path.resolve(__dirname, '../../../../packages/database'),
      path.resolve(process.cwd(), '../../packages/database'),
      path.resolve(process.cwd(), 'packages/database'),
    ];

    for (const dir of candidates) {
      const schemaPath = path.resolve(dir, 'prisma/schema.tenant.prisma');
      if (fs.existsSync(schemaPath)) {
        const localBin = path.resolve(dir, 'node_modules/prisma/build/index.js');
        const prismaBin = fs.existsSync(localBin)
          ? localBin
          : require.resolve('prisma/build/index.js');
        return {
          databaseDir: dir,
          tenantSchemaPath: schemaPath,
          prismaBin,
        };
      }
    }

    throw new Error('No se encontró packages/database/prisma/schema.tenant.prisma en el monorepo');
  }

  /**
   * Pushes the Prisma Tenant schema to a freshly created hotel database
   */
  async pushTenantSchema(databaseUrl: string): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    const { databaseDir, tenantSchemaPath, prismaBin } = this.resolveDatabasePackagePaths();
    this.logger.log(`Pushing tenant Prisma schema to ${databaseUrl.replace(/:[^:@]+@/, ':***@')}...`);

    await execFileAsync(
      process.execPath,
      [
        prismaBin,
        'db',
        'push',
        '--schema',
        tenantSchemaPath,
        '--skip-generate',
        '--accept-data-loss',
      ],
      {
        cwd: databaseDir,
        env: {
          ...process.env,
          TENANT_DATABASE_URL: databaseUrl,
        },
        timeout: 60000,
        windowsHide: true,
      },
    );

    this.logger.log('Tenant Prisma schema pushed successfully');
  }

  /**
   * Terminates active connections and drops a hotel tenant database inside its container
   */
  async dropDatabaseInContainer(
    containerName: string,
    dbUser: string,
    dbName: string,
  ): Promise<void> {
    this.assertAllowedDatabaseTargetContainer(containerName);
    const cleanDb = dbName.toLowerCase().trim();
    this.assertSafeDbName(cleanDb, true);
    const cleanUser = (dbUser || 'pms_admin').replace(/[^a-zA-Z0-9_]/g, '');

    const state = await this.inspectContainerState(containerName);
    if (state !== 'running') {
      this.logger.warn(
        `Container '${containerName}' is '${state}'; skipping DROP DATABASE for '${cleanDb}'`,
      );
      return;
    }

    await this.runDocker(
      [
        'exec',
        containerName,
        'psql',
        '-U',
        cleanUser,
        '-d',
        'postgres',
        '-c',
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${cleanDb}' AND pid <> pg_backend_pid();`,
      ],
      15000,
    );

    await this.runDocker(
      [
        'exec',
        containerName,
        'psql',
        '-U',
        cleanUser,
        '-d',
        'postgres',
        '-c',
        `DROP DATABASE IF EXISTS "${cleanDb}";`,
      ],
      15000,
    );

    this.logger.log(`Dropped database '${cleanDb}' from container '${containerName}'`);
  }

  /**
   * Permanently removes a company's dedicated PostgreSQL container and its persistent volume
   */
  async removeCompanyContainer(
    containerName: string,
    volumeName?: string | null,
  ): Promise<{ containerRemoved: boolean; volumeRemoved: boolean }> {
    this.assertManagedContainerName(containerName);
    if (volumeName) {
      this.assertManagedVolumeName(volumeName);
    }

    let containerRemoved = false;
    let volumeRemoved = false;

    try {
      await this.runDocker(['rm', '-f', containerName], 20000);
      containerRemoved = true;
      this.logger.log(`Removed company container '${containerName}'`);
    } catch (err: any) {
      const msg = `${err?.stderr || ''} ${err?.message || ''}`.toLowerCase();
      if (!msg.includes('no such container')) {
        this.logger.warn(`Could not remove container '${containerName}': ${msg}`);
      }
    }

    if (volumeName) {
      try {
        await this.runDocker(['volume', 'rm', '-f', volumeName], 15000);
        volumeRemoved = true;
        this.logger.log(`Removed company volume '${volumeName}'`);
      } catch (err: any) {
        const msg = `${err?.stderr || ''} ${err?.message || ''}`.toLowerCase();
        if (!msg.includes('no such volume')) {
          this.logger.warn(`Could not remove volume '${volumeName}': ${msg}`);
        }
      }
    }

    return { containerRemoved, volumeRemoved };
  }
}
