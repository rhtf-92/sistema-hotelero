import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Public } from '../../core/decorators';
import { SunatLookupService } from './sunat-lookup.service';
import { UbigeoService } from './ubigeo.service';

@ApiTags('Geolocation, Ubigeo Peru & GPS Reverse Geocoding')
@Controller('geo')
export class GeoController {
  constructor(
    private readonly sunatLookupService: SunatLookupService,
    private readonly ubigeoService: UbigeoService,
  ) {}

  @Public()
  @Get('reverse')
  @ApiQuery({ name: 'lat', required: true, example: '-12.1191', description: 'GPS Latitude (-90..90)' })
  @ApiQuery({ name: 'lon', required: true, example: '-77.0290', description: 'GPS Longitude (-180..180)' })
  @ApiOperation({
    summary: 'Reverse geocode GPS coordinates to postalCode and structured address (Nominatim + BigDataCloud + MTC Peru)',
  })
  async reverseGeocode(@Query('lat') latStr: string, @Query('lon') lonStr: string) {
    if (latStr === undefined || lonStr === undefined || latStr === '' || lonStr === '') {
      throw new BadRequestException('Los parámetros lat y lon son obligatorios');
    }
    const lat = Number(latStr);
    const lon = Number(lonStr);
    return this.sunatLookupService.reverseGeocode(lat, lon);
  }

  @Public()
  @Get('ubigeo/departments')
  @ApiQuery({ name: 'search', required: false, example: 'Ucayali' })
  @ApiOperation({ summary: 'List all 25 Peruvian INEI departments sorted alphabetically (accent-insensitive search)' })
  async getUbigeoDepartments(@Query('search') search?: string) {
    return this.ubigeoService.getDepartments(search);
  }

  @Public()
  @Get('ubigeo/provinces')
  @ApiQuery({ name: 'departmentCode', required: false, example: '25' })
  @ApiQuery({ name: 'departmentName', required: false, example: 'Ucayali' })
  @ApiQuery({ name: 'search', required: false, example: 'Coronel' })
  @ApiOperation({ summary: 'List provinces strictly belonging to the selected department (empty array if no department selected)' })
  async getUbigeoProvinces(
    @Query('departmentCode') departmentCode?: string,
    @Query('departmentName') departmentName?: string,
    @Query('search') search?: string,
  ) {
    return this.ubigeoService.getProvinces({ departmentCode, departmentName, search });
  }

  @Public()
  @Get('ubigeo/districts')
  @ApiQuery({ name: 'provinceCode', required: false, example: '2501' })
  @ApiQuery({ name: 'departmentCode', required: false, example: '25' })
  @ApiQuery({ name: 'provinceName', required: false, example: 'Coronel Portillo' })
  @ApiQuery({ name: 'search', required: false, example: 'Calleria' })
  @ApiOperation({ summary: 'List districts strictly belonging to the selected province (empty array if no province selected)' })
  async getUbigeoDistricts(
    @Query('provinceCode') provinceCode?: string,
    @Query('departmentCode') departmentCode?: string,
    @Query('provinceName') provinceName?: string,
    @Query('search') search?: string,
  ) {
    return this.ubigeoService.getDistricts({
      provinceCode,
      departmentCode,
      provinceName,
      search,
    });
  }

  @Public()
  @Get('ubigeo/resolve')
  @ApiQuery({ name: 'ubigeo', required: false, example: '250101' })
  @ApiQuery({ name: 'department', required: false, example: 'Ucayali' })
  @ApiQuery({ name: 'province', required: false, example: 'Coronel Portillo' })
  @ApiQuery({ name: 'district', required: false, example: 'Calleria' })
  @ApiOperation({ summary: 'Resolve accent-insensitive Peruvian department/province/district names or 6-digit ubigeo into official INEI codes and postalCode' })
  async resolveUbigeo(
    @Query('ubigeo') ubigeo?: string,
    @Query('department') department?: string,
    @Query('province') province?: string,
    @Query('district') district?: string,
  ) {
    return this.ubigeoService.resolve({ ubigeo, department, province, district });
  }
}
