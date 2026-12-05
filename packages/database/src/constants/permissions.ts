export interface SystemPermissionDef {
  code: string;
  name: string;
  description: string;
  module: string;
  action: string;
}

export const SYSTEM_PERMISSIONS: SystemPermissionDef[] = [
  // Users module
  { code: 'users.read', name: 'Ver Usuarios', description: 'Listar y consultar usuarios globales de la plataforma', module: 'users', action: 'READ' },
  { code: 'users.create', name: 'Crear Usuarios', description: 'Dar de alta nuevos usuarios en la consola central', module: 'users', action: 'CREATE' },
  { code: 'users.update', name: 'Editar Usuarios', description: 'Actualizar perfiles, roles y estados de usuarios', module: 'users', action: 'UPDATE' },
  { code: 'users.delete', name: 'Eliminar Usuarios', description: 'Eliminar o desactivar usuarios del sistema', module: 'users', action: 'DELETE' },

  // Profiles module
  { code: 'profiles.read', name: 'Ver Perfiles', description: 'Consultar perfiles de seguridad y políticas de sesión', module: 'profiles', action: 'READ' },
  { code: 'profiles.manage', name: 'Gestionar Perfiles', description: 'Crear, modificar y eliminar perfiles de usuario', module: 'profiles', action: 'MANAGE' },

  // Roles module
  { code: 'roles.read', name: 'Ver Roles', description: 'Consultar roles RBAC y su jerarquía', module: 'roles', action: 'READ' },
  { code: 'roles.manage', name: 'Gestionar Roles', description: 'Crear, modificar y asignar permisos a roles', module: 'roles', action: 'MANAGE' },

  // Permissions module
  { code: 'permissions.read', name: 'Ver Permisos', description: 'Consultar catálogo granular de permisos', module: 'permissions', action: 'READ' },
  { code: 'permissions.manage', name: 'Gestionar Permisos', description: 'Crear y administrar permisos del sistema', module: 'permissions', action: 'MANAGE' },

  // Companies module
  { code: 'companies.read', name: 'Ver Empresas', description: 'Consultar holdings y cadenas hoteleras registradas', module: 'companies', action: 'READ' },
  { code: 'companies.manage', name: 'Gestionar Empresas', description: 'Crear y actualizar información de empresas matrices', module: 'companies', action: 'MANAGE' },

  // Hotels module
  { code: 'hotels.read', name: 'Ver Hoteles', description: 'Consultar sedes hoteleras y su estado de base de datos', module: 'hotels', action: 'READ' },
  { code: 'hotels.provision', name: 'Aprovisionar Hoteles', description: 'Crear nuevas propiedades y desplegar bases tenant', module: 'hotels', action: 'CREATE' },
  { code: 'hotels.manage', name: 'Gestionar Hoteles', description: 'Modificar configuración comercial y series SUNAT', module: 'hotels', action: 'UPDATE' },

  // Subscriptions module
  { code: 'subscriptions.manage', name: 'Gestionar Suscripciones', description: 'Administrar planes SaaS y vigencias', module: 'subscriptions', action: 'MANAGE' },

  // Audit module
  { code: 'audit.read', name: 'Ver Auditoría Global', description: 'Consultar registros de auditoría y trazabilidad', module: 'audit', action: 'READ' },

  // System Settings module
  { code: 'system.settings', name: 'Configuración del Sistema', description: 'Administrar parámetros globales y seguridad', module: 'settings', action: 'MANAGE' },
];
