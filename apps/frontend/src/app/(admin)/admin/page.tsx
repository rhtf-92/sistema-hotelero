'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function AdminIndexPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/dashboard');
  }, [router]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-muted-foreground gap-3">
      <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
      <span className="text-xs font-semibold uppercase tracking-wider">
        Redirigiendo al Dashboard Ejecutivo...
      </span>
    </div>
  );
}
