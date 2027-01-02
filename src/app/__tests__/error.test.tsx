import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import GlobalError from '@/app/error'
import { I18nProvider } from '@/lib/i18n/client'
import { de, en, parseLocale } from '@/lib/i18n/messages'

// The English texts character by character.
const EN_TITLE = 'Something went wrong'
const EN_BODY = 'An unexpected error occurred. You can try again, or return to the homepage.'
const EN_RETRY = 'Try again'
const EN_HOME = 'Go home'

describe('global error page', () => {
  it('keeps the English texts word for word when no locale was chosen (context fallback)', () => {
    render(<GlobalError reset={vi.fn()} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN_RETRY })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_HOME })).toHaveAttribute('href', '/')
  })

  it('shows English texts with an explicit en locale', () => {
    render(
      <I18nProvider initialLocale="en">
        <GlobalError reset={vi.fn()} />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN_RETRY })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_HOME })).toHaveAttribute('href', '/')
  })

  it('shows the German texts from the dictionary when the app language is German', () => {
    // Compared with the dictionary, not with hard-coded German texts.
    const deTitle = de['common.errorTitle']
    const deBody = de['common.errorBody']
    const deRetry = de['common.tryAgain']
    const deHome = de['common.goHome']
    expect([deTitle, deBody, deRetry, deHome]).toEqual([
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
    ])

    render(
      <I18nProvider initialLocale="de">
        <GlobalError reset={vi.fn()} />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(deTitle)
    expect(screen.getByText(deBody)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: deRetry })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: deHome })).toHaveAttribute('href', '/')
    // No English left between the German texts.
    expect(screen.queryByText(EN_TITLE)).toBeNull()
    expect(screen.queryByText(EN_BODY)).toBeNull()
    expect(screen.queryByText(EN_RETRY)).toBeNull()
    expect(screen.queryByText(EN_HOME)).toBeNull()
  })

  it('falls back to English for an unknown locale (cookie bms_locale=fr)', () => {
    const locale = parseLocale('fr')
    expect(locale).toBe('en')

    render(
      <I18nProvider initialLocale={locale}>
        <GlobalError reset={vi.fn()} />
      </I18nProvider>,
    )

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(EN_TITLE)
    expect(screen.getByText(EN_BODY)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: EN_RETRY })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: EN_HOME })).toHaveAttribute('href', '/')
  })

  it('calls reset exactly once when the English button is clicked', () => {
    const reset = vi.fn()
    render(<GlobalError reset={reset} />)

    fireEvent.click(screen.getByRole('button', { name: EN_RETRY }))

    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('calls reset exactly once when the German button is clicked', () => {
    const deRetry = de['common.tryAgain']
    expect(deRetry).toEqual(expect.stringMatching(/\S/))

    const reset = vi.fn()
    render(
      <I18nProvider initialLocale="de">
        <GlobalError reset={reset} />
      </I18nProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: deRetry }))

    expect(reset).toHaveBeenCalledTimes(1)
  })
})

describe('common dictionary keys for the global error page', () => {
  it('holds today\u2019s English texts for the four error keys', () => {
    expect(en['common.errorTitle']).toBe(EN_TITLE)
    expect(en['common.errorBody']).toBe(EN_BODY)
    expect(en['common.tryAgain']).toBe(EN_RETRY)
    expect(en['common.goHome']).toBe(EN_HOME)
  })

  it('has a non-empty German translation for every error key (mirror of the type gate)', () => {
    expect([de['common.errorTitle'], de['common.errorBody'], de['common.tryAgain'], de['common.goHome']]).toEqual([
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
      expect.stringMatching(/\S/),
    ])
  })
})
