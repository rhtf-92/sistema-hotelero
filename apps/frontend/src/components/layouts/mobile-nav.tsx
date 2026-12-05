'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Server,
  ShieldCheck,
  CalendarDays,
  UserCheck,
  BedDouble,
  Users,
  Wallet,
  Settings,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useActiveSession } from '../../hooks/use-active-session';
import { canAccessRoute } from '../../lib/rbac';

const HQ_MOBILE_ITEMS = [
  { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard, alwaysVisible: true },
  { name: 'Empresas', href: '/admin/superadmin', icon: Server },
  { name: 'IAM', href: '/admin/iam', icon: ShieldCheck },
  { name: 'Config', href: '/admin/settings', icon: Settings },
];

const HOTEL_MOBILE_ITEMS = [
  { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard, alwaysVisible: true },
  { name: 'Gantt', href: '/admin/gantt', icon: CalendarDays },
  { name: 'Recepción', href: '/admin/frontdesk', icon: UserCheck },
  { name: 'Habs', href: '/admin/rooms', icon: BedDouble },
  { name: 'Personal', href: '/admin/staff', icon: Users },
  { name: 'Caja', href: '/admin/cashier', icon: Wallet },
];

export function MobileNav() {
  const pathname = usePathname();
  const { user, isHotelTab, basePath } = useActiveSession();

  const isHotelWorkspace = isHotelTab;

  const visibleItems = useMemo(() => {
    const source = isHotelWorkspace ? HOTEL_MOBILE_ITEMS : HQ_MOBILE_ITEMS;
    return source
      .map((item) => ({
        ...item,
        href: isHotelTab ? item.href.replace(/^\/admin(?=\/|$)/, basePath) : item.href,
      }))
      .filter((item) => {
        if (item.alwaysVisible) return true;
        if (!user) return false;
        return canAccessRoute(user, item.href);
      })
      .slice(0, 5);
  }, [user, isHotelWorkspace, isHotelTab, basePath]);

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/80 backdrop-blur-xl border-t border-border/80 text-muted-foreground px-2 py-1.5 flex items-center justify-around select-none shadow-lg">
      {visibleItems.map((item) => {
        const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
        const Icon = item.icon;
        return (
          <Link
            key={item.name}
            href={item.href}
            className={cn(
              'flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all duration-150',
              isActive ? 'text-amber-700 dark:text-amber-300 font-semibold scale-105' : 'hover:text-foreground',
            )}
          >
            <div
              className={cn(
                'p-1 rounded-lg border border-transparent',
                isActive && 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/20',
              )}
            >
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-[10px] mt-0.5 tracking-tight">{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
