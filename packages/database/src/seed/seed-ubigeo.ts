import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

import { ControlPrismaClient } from '../index';

interface UbigeoDepartmentRecord {
  code: string;
  name: string;
  postal_prefix: string | null;
}

interface UbigeoProvinceRecord {
  code: string;
  department_code: string;
  name: string;
}

interface UbigeoDistrictRecord {
  code: string;
  province_code: string;
  department_code: string;
  name: string;
  postal_code: string | null;
}

interface UbigeoDataset {
  departments: UbigeoDepartmentRecord[];
  provinces: UbigeoProvinceRecord[];
  districts: UbigeoDistrictRecord[];
}

function loadUbigeoDataset(): UbigeoDataset {
  const candidates = [
    path.resolve(__dirname, '../data/ubigeo-peru.json'),
    path.resolve(__dirname, '../../src/data/ubigeo-peru.json'),
  ];

  const foundPath = candidates.find((p) => fs.existsSync(p));
  if (!foundPath) {
    throw new Error(
      `No se encontró ubigeo-peru.json en ninguna de las rutas esperadas: ${candidates.join(', ')}`,
    );
  }

  const raw = fs.readFileSync(foundPath, 'utf8');
  return JSON.parse(raw) as UbigeoDataset;
}

export async function seedUbigeo(prismaClient?: ControlPrismaClient) {
  const prisma = prismaClient || new ControlPrismaClient();
  const dataset = loadUbigeoDataset();

  console.log('🗺️  [Ubigeo INEI Perú] Sincronizando catálogo oficial de departamentos, provincias y distritos...');

  try {
    await prisma.ubigeoDepartment.createMany({
      data: dataset.departments.map((d) => ({
        code: d.code,
        name: d.name,
        postal_prefix: d.postal_prefix,
      })),
      skipDuplicates: true,
    });

    await prisma.ubigeoProvince.createMany({
      data: dataset.provinces.map((p) => ({
        code: p.code,
        department_code: p.department_code,
        name: p.name,
      })),
      skipDuplicates: true,
    });

    const batchSize = 500;
    for (let i = 0; i < dataset.districts.length; i += batchSize) {
      const batch = dataset.districts.slice(i, i + batchSize);
      await prisma.ubigeoDistrict.createMany({
        data: batch.map((dist) => ({
          code: dist.code,
          province_code: dist.province_code,
          department_code: dist.department_code,
          name: dist.name,
          postal_code: dist.postal_code,
        })),
        skipDuplicates: true,
      });
    }

    const [departmentsCount, provincesCount, districtsCount] = await Promise.all([
      prisma.ubigeoDepartment.count(),
      prisma.ubigeoProvince.count(),
      prisma.ubigeoDistrict.count(),
    ]);

    console.log(
      `  ✅ Ubigeo INEI sincronizado: ${departmentsCount} departamentos, ${provincesCount} provincias, ${districtsCount} distritos.`,
    );

    return {
      departmentsCount,
      provincesCount,
      districtsCount,
    };
  } finally {
    if (!prismaClient) {
      await prisma.$disconnect();
    }
  }
}

if (require.main === module) {
  seedUbigeo()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Error en seedUbigeo:', err);
      process.exit(1);
    });
}
