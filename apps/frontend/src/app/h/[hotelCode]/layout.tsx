import type { Metadata } from 'next';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ hotelCode: string }>;
}): Promise<Metadata> {
  const resolvedParams = await Promise.resolve(params);
  let code = resolvedParams?.hotelCode || '';
  try {
    code = decodeURIComponent(code);
  } catch {}
  const normalizedCode = code.trim().toUpperCase();

  return {
    title: normalizedCode ? `Sede ${normalizedCode} · Panel Hotelero` : 'Panel Hotelero',
  };
}

export default function HotelRouteLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
