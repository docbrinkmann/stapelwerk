'use client'

import Link from 'next/link'
import { useT } from '@/lib/i18n/client'

export default function GlobalError({ reset }: { reset: () => void }) {
  const t = useT()
  return (
    <main role="alert" className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6">
      <h1 className="text-3xl font-semibold mb-3" tabIndex={-1}>{t('common.errorTitle')}</h1>
      <p className="text-muted-foreground mb-6 max-w-xl">
        {t('common.errorBody')}
      </p>
      <div className="flex gap-3">
        <button onClick={reset} className="px-4 py-2 rounded bg-primary text-primary-foreground">{t('common.tryAgain')}</button>
        <Link href="/" className="px-4 py-2 rounded border">{t('common.goHome')}</Link>
      </div>
    </main>
  )
}
