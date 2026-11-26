'use client'

import { useState } from 'react'
import Link from 'next/link'
import { parse as parseYaml } from 'yaml'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/client'
import { verifyComposeKillSwitch, type StructuralVerdict } from '@/lib/deploy/kill-switch-attestation'
import { auditCompose, type SafetyAuditVerdict } from '@/lib/deploy/safety-audit'
import { statusBadge, AuditSection } from '@/components/deployments/VerifiedDeployPanel'

/**
 * Public, account-free compose check. The same static checks the signed
 * report uses, run in the visitor's browser — the file is never uploaded.
 */

// A typical guide-copied stack: gluetun is present, but qBittorrent keeps its
// own network, so the kill-switch protects nothing. Shows the red verdict.
export const EXAMPLE_COMPOSE = `services:
  gluetun:
    image: qmcgaw/gluetun:v3
    cap_add: [NET_ADMIN]
    devices: [/dev/net/tun]
    environment:
      VPN_SERVICE_PROVIDER: protonvpn
      VPN_TYPE: wireguard
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:latest
    ports: ["8080:8080"]
    volumes: [./data:/data]
  sonarr:
    image: lscr.io/linuxserver/sonarr:latest
    ports: ["8989:8989"]
    volumes: [./data:/data]
`

export type CheckResult = { verdict: StructuralVerdict; audit: SafetyAuditVerdict } | { error: true }

export function check(yaml: string): CheckResult {
  try {
    const parsed: unknown = parseYaml(yaml)
    if (!parsed || typeof parsed !== 'object' || !('services' in parsed)) return { error: true }
    return { verdict: verifyComposeKillSwitch(parsed), audit: auditCompose(parsed) }
  } catch {
    return { error: true }
  }
}

function findingClass(verdict: string): string {
  if (verdict === 'leak') return 'text-destructive'
  if (verdict === 'warn') return 'text-warning'
  if (verdict === 'ok') return 'text-success'
  return 'text-muted-foreground'
}

export default function VerifyContent() {
  const t = useT()
  const [yaml, setYaml] = useState('')
  const [result, setResult] = useState<CheckResult | null>(null)

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold tracking-tight">{t('landing.verifyTitle')}</h1>
      <p className="mt-2 text-muted-foreground">{t('landing.verifyIntro')}</p>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault()
          setResult(check(yaml))
        }}
      >
        <label htmlFor="compose" className="text-sm font-medium">
          docker-compose.yml
        </label>
        <Textarea
          id="compose"
          value={yaml}
          onChange={(e) => setYaml(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder={t('landing.verifyPlaceholder')}
          className="mt-1 font-mono text-xs"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="submit" disabled={!yaml.trim()}>
            {t('landing.verifyCheck')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setYaml(EXAMPLE_COMPOSE)
              setResult(check(EXAMPLE_COMPOSE))
            }}
          >
            {t('landing.verifyLoadExample')}
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t('landing.verifyPrivacyNote')}</p>
      </form>

      {result && 'error' in result && (
        <p role="alert" className="mt-6 text-sm text-destructive">
          {t('landing.verifyInvalidYaml')}
        </p>
      )}

      {result && 'verdict' in result && (
        <section aria-live="polite" className="mt-8 rounded-lg border border-border bg-card p-4">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium">{t('landing.verifyKillSwitchHeading')}</h2>
            {statusBadge(result.verdict.status, t)}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{result.verdict.summary}</p>
          {result.verdict.findings.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {result.verdict.findings.map((f, i) => (
                <li key={`${f.service}-${i}`} className={findingClass(f.verdict)}>
                  {f.verdict === 'ok' ? '✓' : f.verdict === 'skip' ? '–' : '✗'} {f.service}: {f.detail}
                </li>
              ))}
            </ul>
          )}
          <AuditSection audit={result.audit} t={t} />
          <p className="mt-4 text-xs text-muted-foreground">{t('landing.verifyLimits')}</p>
        </section>
      )}

      <section className="mt-10 space-y-2 text-sm text-muted-foreground">
        <p>
          {t('landing.verifyCtaBuilderPre')}{' '}
          <Link href="/stack-builder" className="text-primary hover:underline">
            {t('landing.verifyCtaBuilderLink')}
          </Link>
        </p>
        <p>
          {t('landing.verifyCtaReportPre')}{' '}
          <Link href="/pricing" className="text-primary hover:underline">
            {t('landing.verifyCtaReportLink')}
          </Link>
        </p>
      </section>
    </main>
  )
}
