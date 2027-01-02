import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import NotFound from '@/app/not-found'
import { I18nProvider } from '@/lib/i18n/client'
import { de, en, parseLocale } from '@/lib/i18n/messages'

// The English texts character by character, curly apostrophes (U+2019) included.
const EN_TITLE = 'Page not found'
const EN_BODY = 'The page you\u2019re looking for doesn\u2019t exist or may have moved.'
const EN_LINK = 'Back to home'

describe('global 404 page', () => {
  it('keeps the English texts word for word when no locale was chosen (context fallback)', () => {
    render(<NotFound />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_LINK })).toHaveAttribute('href', '/')
  })

  it('shows English texts with an explicit en locale', () => {
    render(
      <I18nProvider initialLocale="en">
        <NotFound />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_LINK })).toHaveAttribute('href', '/')
  })

  it('shows the German texts from the dictionary when the app language is German', () => {
    // Compared with the dictionary, not with hard-coded German texts.
    const deTitle = de['common.notFoundTitle']
    const deBody = de['common.notFoundBody']
    const deLink = de['common.backToHome']
    expect([deTitle, deBody, deLink]).toEqual([
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
    ])

    render(
      <I18nProvider initialLocale="de">
        <NotFound />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(deTitle)
    expect(screen.getByText(deBody)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: deLink })).toHaveAttribute('href', '/')
    // No English left between the German texts.
    expect(screen.queryByText(EN_TITLE)).toBeNull()
    expect(screen.queryByText(EN_BODY)).toBeNull()
    expect(screen.queryByText(EN_LINK)).toBeNull()
  })

  it('falls back to English for an unknown locale (cookie bms_locale=fr)', () => {
    const locale = parseLocale('fr')
    expect(locale).toBe('en')

    render(
      <I18nProvider initialLocale={locale}>
        <NotFound />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_LINK })).toHaveAttribute('href', '/')
  })
})

describe('common dictionary keys for the 404 page', () => {
  it('holds today\u2019s English texts for the three 404 keys', () => {
    expect(en['common.notFoundTitle']).toBe(EN_TITLE)
    expect(en['common.notFoundBody']).toBe(EN_BODY)
    expect(en['common.backToHome']).toBe(EN_LINK)
  })

  it('has a non-empty German translation for every 404 key (mirror of the type gate)', () => {
    expect([de['common.notFoundTitle'], de['common.notFoundBody'], de['common.backToHome']]).toEqual([
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
    ])
  })
})
