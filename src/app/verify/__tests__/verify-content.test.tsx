import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import VerifyContent, { check, EXAMPLE_COMPOSE } from '../verify-content'

const CONFINED = `services:
  gluetun:
    image: qmcgaw/gluetun:v3
    environment:
      FIREWALL: "on"
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:4.6
    network_mode: service:gluetun
`

describe('check', () => {
  it('flags the guide-copied example as a leak', () => {
    const r = check(EXAMPLE_COMPOSE)
    expect('verdict' in r && r.verdict.status).toBe('leak')
  })

  it('passes a download client confined to gluetun', () => {
    const r = check(CONFINED)
    expect('verdict' in r && r.verdict.status).toBe('leak-proof')
    expect('audit' in r && r.audit.properties.length).toBeGreaterThan(0)
  })

  it('rejects broken YAML and files without services', () => {
    expect(check('nope: [')).toEqual({ error: true })
    expect(check('version: "3"')).toEqual({ error: true })
    expect(check('just a string')).toEqual({ error: true })
  })
})

describe('VerifyContent', () => {
  it('shows the leak verdict after loading the example', () => {
    render(<VerifyContent />)
    fireEvent.click(screen.getByRole('button', { name: /example/i }))
    expect(screen.getByText('Leak')).toBeInTheDocument()
    expect(screen.getByText(/deploy safety audit/i)).toBeInTheDocument()
  })

  it('reports invalid input instead of a verdict', () => {
    render(<VerifyContent />)
    fireEvent.change(screen.getByLabelText('docker-compose.yml'), { target: { value: 'nope: [' } })
    fireEvent.click(screen.getByRole('button', { name: /check compose/i }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
