'use client';

import React, { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getHotelAdminBasePath, getHotelSessionToken } from '../../../../lib/hotel-session';

export default function DynamicHotelAdminEntryPage() {
  const params = useParams();
  const router = useRouter();
  const hotelCode = decodeURIComponent(String(params?.hotelCode || ''));

  useEffect(() => {
    if (!hotelCode) {
      router.replace('/');
      return;
    }

    const token = getHotelSessionToken(hotelCode);
    if (!token) {
      router.replace(`/h/${encodeURIComponent(hotelCode)}/login`);
      return;
    }

    router.replace(`${getHotelAdminBasePath(hotelCode)}/dashboard`);
  }, [hotelCode, router]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center gap-3">
      <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Redirigiendo al panel operativo de la sede {hotelCode}...
      </span>
    </div>
  );
}
