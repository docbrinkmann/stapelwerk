'use client'

import Link from 'next/link'
import { useT } from '@/lib/i18n/client'

export default function NotFound() {
  const t = useT()
  return (
    <main aria-labelledby="nf-title" className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6">
      <h1 id="nf-title" className="text-3xl font-semibold mb-3">{t('common.notFoundTitle')}</h1>
      <p className="text-muted-foreground mb-6 max-w-xl">{t('common.notFoundBody')}</p>
      <Link href="/" className="px-4 py-2 rounded bg-primary text-primary-foreground">{t('common.backToHome')}</Link>
    </main>
  )
}
