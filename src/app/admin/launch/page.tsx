import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getPageSession } from '@/lib/auth';
import { trpc } from '@/lib/trpc/server';
import { getT } from '@/lib/i18n/server';

// Force dynamic rendering to avoid data fetching during build in CI
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Launch metrics | Admin',
  robots: {
    index: false,
    follow: false,
  },
};

// Thresholds from LAUNCH-METRICS.md (decision D9). Measured on the first ~150
// media builders or 60 days, whichever comes first.
const CONTINUE_PCT = 1.5;
const RETHINK_PCT = 0.8;

export default async function LaunchMetricsPage() {
  const session = await getPageSession();
  // Same gate as the admin router: users.role === 'admin'.
  if (!session?.user || (session.user as { role?: string }).role !== 'admin') {
    redirect('/403');
  }

  const m = await trpc.admin.getLaunchMetrics();
  const t = await getT();

  const decision =
    m.conversionPct === null
      ? t('catalog.adminLaunchNoData')
      : m.conversionPct >= CONTINUE_PCT
        ? t('catalog.adminLaunchContinue')
        : m.conversionPct >= RETHINK_PCT
          ? t('catalog.adminLaunchIterate')
          : t('catalog.adminLaunchRethink');

  const cells: Array<[string, string]> = [
    [t('catalog.adminLaunchMediaBuilders'), String(m.mediaBuilders)],
    [t('catalog.adminLaunchBuyers'), String(m.buyers)],
    [t('catalog.adminLaunchConversion'), m.conversionPct === null ? '—' : `${m.conversionPct} %`],
  ];

  return (
    <div className="min-h-screen bg-muted">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-bold text-foreground">{t('catalog.adminLaunchTitle')}</h1>
        <p className="mt-2 text-muted-foreground">{t('catalog.adminLaunchSubtitle')}</p>

        <dl className="mt-8 grid gap-4 sm:grid-cols-3">
          {cells.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-card p-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-6 text-sm text-foreground">
          <span className="font-medium">{decision}</span>
          <span className="text-muted-foreground"> — {t('catalog.adminLaunchRule')}</span>
        </p>
      </div>
    </div>
  );
}
