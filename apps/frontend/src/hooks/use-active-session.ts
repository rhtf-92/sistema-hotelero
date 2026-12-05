'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useAuthStore, UserSession } from '../stores/auth-store';
import {
  extractHotelCodeFromPathname,
  isHotelAdminPath,
  getHotelAdminBasePath,
  getHotelSessionUser,
  HOTEL_SESSION_EVENT,
} from '../lib/hotel-session';

export interface ActiveSessionContext {
  user: UserSession | null;
  isHotelTab: boolean;
  hotelCode: string | null;
  basePath: string;
}

/**
 * Devuelve el usuario y prefijo de navegación activos según la pestaña:
 * - En `/h/[hotelCode]/admin/*`: lee EXCLUSIVAMENTE de `sessionStorage` (`getHotelSessionUser`).
 * - En `/admin/*`: lee de `useAuthStore` (Control Plane HQ en `localStorage`).
 */
export function useActiveSession(): ActiveSessionContext {
  const pathname = usePathname();
  const hqUser = useAuthStore((s) => s.user);

  const isHotelTab = isHotelAdminPath(pathname);
  const hotelCode = isHotelTab ? extractHotelCodeFromPathname(pathname) : null;
  const basePath = isHotelTab && hotelCode ? getHotelAdminBasePath(hotelCode) : '/admin';

  const [hotelUser, setHotelUser] = useState<UserSession | null>(() =>
    isHotelTab && hotelCode ? getHotelSessionUser(hotelCode) : null,
  );

  useEffect(() => {
    if (!isHotelTab || !hotelCode) {
      setHotelUser(null);
      return;
    }

    const sync = () => {
      setHotelUser(getHotelSessionUser(hotelCode));
    };

    sync();
    window.addEventListener(HOTEL_SESSION_EVENT, sync);
    return () => {
      window.removeEventListener(HOTEL_SESSION_EVENT, sync);
    };
  }, [isHotelTab, hotelCode]);

  return {
    user: isHotelTab ? hotelUser : hqUser,
    isHotelTab,
    hotelCode,
    basePath,
  };
}
