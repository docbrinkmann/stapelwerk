import type { Metadata } from 'next'
import VerifyContent from './verify-content'
import { getT } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  return { title: t('landing.verifyMetaTitle'), description: t('landing.verifyMetaDescription') }
}

export default function VerifyPage() {
  return <VerifyContent />
}
