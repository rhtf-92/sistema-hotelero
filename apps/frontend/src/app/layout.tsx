import './globals.css';
import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Cormorant_Garamond, JetBrains_Mono } from 'next/font/google';
import { ToastProvider } from '../components/ui/toast';
import { ThemeProvider } from '../components/providers/theme-provider';
import { PlatformSettingsProvider } from '../components/providers/platform-settings-provider';

const fontSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const fontDisplay = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Plataforma Hotelera PMS',
  description:
    'Sistema Integral de Gestión Hotelera Multi-Propiedad, Database-per-Tenant, Facturación Electrónica SUNAT UBL 2.1 & Motor de Reservas Directo',
};

const ZERO_FOUC_SCRIPT = `
(function() {
  try {
    var p = window.location.pathname || '/';
    var m = p.match(/^\\/h\\/([^/]+)(?:\\/|$)/);
    var key = m ? 'pms_theme_hotel_' + decodeURIComponent(m[1]).trim().toUpperCase() : 'pms_theme_hq';
    var raw = localStorage.getItem(key);
    var pref = (raw === 'light' || raw === 'dark' || raw === 'auto') ? raw : 'auto';
    var dayStart = 6;
    var nightStart = 18;
    try {
      var cached = JSON.parse(localStorage.getItem('pms_platform_branding_cache') || '{}');
      var d = cached && typeof cached.solarDayStartHour === 'number' ? cached.solarDayStartHour : 6;
      var n = cached && typeof cached.solarNightStartHour === 'number' ? cached.solarNightStartHour : 18;
      if (Number.isInteger(d) && Number.isInteger(n) && d >= 0 && d <= 23 && n >= 0 && n <= 23 && d < n) {
        dayStart = d;
        nightStart = n;
      }
    } catch (err) {}
    var h = new Date().getHours();
    var isDark = pref === 'dark' || (pref === 'auto' && (h < dayStart || h >= nightStart));
    var root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    root.dataset.colorMode = isDark ? 'dark' : 'light';
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${fontSans.variable} ${fontDisplay.variable} ${fontMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ZERO_FOUC_SCRIPT }} />
      </head>
      <body className="min-h-screen font-sans antialiased bg-background text-foreground transition-colors duration-200">
        <ThemeProvider>
          <PlatformSettingsProvider>
            <ToastProvider>{children}</ToastProvider>
          </PlatformSettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
