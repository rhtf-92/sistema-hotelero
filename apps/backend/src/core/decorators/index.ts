import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ITenantContext, IUserPayload, UserRole } from '../interfaces';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: (UserRole | string)[]) => SetMetadata(ROLES_KEY, roles);

export const PERMISSIONS_KEY = 'permissions';
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);

export const ANY_PERMISSIONS_KEY = 'any_permissions';
export const RequireAnyPermission = (...permissions: string[]) => SetMetadata(ANY_PERMISSIONS_KEY, permissions);

export const CurrentTenant = createParamDecorator(
  (data: keyof ITenantContext | undefined, ctx: ExecutionContext): ITenantContext | any => {
    const request = ctx.switchToHttp().getRequest();
    const tenant: ITenantContext = request.tenant;
    return data && tenant ? tenant[data] : tenant;
  },
);

export const CurrentUser = createParamDecorator(
  (data: keyof IUserPayload | undefined, ctx: ExecutionContext): IUserPayload | any => {
    const request = ctx.switchToHttp().getRequest();
    const user: IUserPayload = request.user;
    return data && user ? user[data] : user;
  },
);
