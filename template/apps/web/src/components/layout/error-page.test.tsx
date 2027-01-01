import { getMessages } from '@starter/shared/i18n'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ApiClientRequestError } from '@/services/http'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: {
      to: string
      children?: ReactNode
      [key: string]: unknown
    }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  }
})

import { ErrorPage, StatusWaveBackground, resolveErrorStatus } from './error-page'

describe('resolveErrorStatus', () => {
  it('extracts status from ApiClientRequestError instances', () => {
    const error = new ApiClientRequestError({
      status: 403,
      code: 'forbidden',
      message: 'Forbidden',
    })
    expect(resolveErrorStatus(error)).toBe(403)
  })

  it('extracts status or statusCode from plain objects', () => {
    expect(resolveErrorStatus({ status: 404 })).toBe(404)
    expect(resolveErrorStatus({ statusCode: 429 })).toBe(429)
    expect(resolveErrorStatus({ status: 503, statusCode: 500 })).toBe(503)
  })

  it('falls back when status is out of range, non-integer, or missing', () => {
    expect(resolveErrorStatus({ status: 200 })).toBe(500)
    expect(resolveErrorStatus({ status: 399 })).toBe(500)
    expect(resolveErrorStatus({ status: 600 })).toBe(500)
    expect(resolveErrorStatus({ status: 404.5 })).toBe(500)
    expect(resolveErrorStatus({ status: Number.NaN })).toBe(500)
    expect(resolveErrorStatus({ status: '404' })).toBe(500)
    expect(resolveErrorStatus(new Error('Boom'))).toBe(500)
    expect(resolveErrorStatus(null)).toBe(500)
    expect(resolveErrorStatus(undefined, 503)).toBe(503)
    expect(resolveErrorStatus({ status: 204 }, 404)).toBe(404)
  })
})

describe('StatusWaveBackground', () => {
  it('renders deterministic accessible inline SVG markup across renders', () => {
    const first = renderToStaticMarkup(<StatusWaveBackground />)
    const second = renderToStaticMarkup(<StatusWaveBackground />)

    expect(first).toBe(second)
    expect(first).toContain('aria-hidden="true"')
    expect(first).toContain('focusable="false"')
    expect(first).toContain('preserveAspectRatio="xMidYMid slice"')
    expect(first).toContain('pointer-events-none')

    const pathMatches = first.match(/<path\b/g) ?? []
    expect(pathMatches).toHaveLength(34)
  })
})

describe('ErrorPage', () => {
  const enErrors = getMessages('en').errors
  const idErrors = getMessages('id').errors

  it.each([404, 403, 401, 500, 503, 429] as const)(
    'renders status %s with matching English copy and alert role',
    (status) => {
      const html = renderToStaticMarkup(<ErrorPage status={status} locale="en" />)
      const key = String(status) as keyof typeof enErrors.statuses

      expect(html).toContain('<main')
      expect(html).toContain('role="alert"')
      expect(html).toContain(`>${status}</p>`)
      expect(html).toContain(enErrors.statuses[key].title)
      expect(html).toContain(enErrors.statuses[key].message)
    },
  )

  it('uses Indonesian catalog copy when locale is id and fallback for unmapped codes', () => {
    const html = renderToStaticMarkup(<ErrorPage status={599} locale="id" />)
    expect(html).toContain('>599</p>')
    expect(html).toContain(idErrors.fallback.title)
    expect(html).toContain(idErrors.fallback.message)
    expect(html).toContain(idErrors.actions.backToHome)
  })

  it('renders embedded mode as a bordered section inside AppLayout', () => {
    const html = renderToStaticMarkup(<ErrorPage status={403} locale="en" embedded />)
    expect(html).toContain('<section')
    expect(html).not.toContain('<main')
    expect(html).toContain('rounded-none border border-border')
    expect(html).not.toContain('rounded-3xl')
    expect(html).toContain(enErrors.actions.backToDashboard)
  })

  it('renders back-to-login primary and back-to-home secondary actions for 401', () => {
    const html = renderToStaticMarkup(<ErrorPage status={401} locale="en" />)
    expect(html).toContain('href="/login"')
    expect(html).toContain('href="/"')
    expect(html).toContain(enErrors.actions.backToLogin)
    expect(html).toContain(enErrors.actions.backToHome)
  })

  it('supports custom title, message, actions, and slots without injecting redundant reload buttons', () => {
    const html = renderToStaticMarkup(
      <ErrorPage
        status={500}
        locale="en"
        title="Custom title"
        message={'Line one\nLine two'}
        primaryAction={{ label: 'Retry now', onClick: () => undefined }}
        secondaryAction={{ label: 'Status page', href: 'https://status.example.com' }}
      />,
    )
    expect(html).toContain('Custom title')
    expect(html).toContain('Line one\nLine two')
    expect(html).toContain('Retry now')
    expect(html).toContain('href="https://status.example.com"')
    expect(html).toContain('Status page')

    const customPrimaryOnly = renderToStaticMarkup(
      <ErrorPage
        status={500}
        locale="en"
        primaryAction={{ label: 'Try again', onClick: () => undefined }}
      />,
    )
    expect(customPrimaryOnly).toContain('Try again')
    expect(customPrimaryOnly).not.toContain(enErrors.actions.reloadPage)

    const withSlots = renderToStaticMarkup(
      <ErrorPage
        status={404}
        locale="en"
        primarySlot={<span data-testid="custom-primary">Primary slot</span>}
        secondarySlot={<span data-testid="custom-secondary">Secondary slot</span>}
      />,
    )
    expect(withSlots).toContain('data-testid="custom-primary"')
    expect(withSlots).toContain('data-testid="custom-secondary"')
  })

  it('allows suppressing actions explicitly with null', () => {
    const html = renderToStaticMarkup(
      <ErrorPage status={404} locale="en" primaryAction={null} secondaryAction={null} />,
    )
    expect(html).not.toContain(enErrors.actions.backToHome)
    expect(html).not.toContain('<button')
    expect(html).not.toContain('<a ')
  })

  it('renders dev detail inside a collapsible pre block when provided', () => {
    const html = renderToStaticMarkup(
      <ErrorPage status={500} locale="en" detail="TypeError: Cannot read properties of null" />,
    )
    expect(html).toContain('<details')
    expect(html).toContain('rounded-tactile')
    expect(html).not.toContain('rounded-2xl')
    expect(html).not.toContain('rounded-full')
    expect(html).toContain('<summary')
    expect(html).toContain('Technical details')
    expect(html).toContain('<pre')
    expect(html).toContain('TypeError: Cannot read properties of null')
  })

  it('omits the detail block when detail is empty or whitespace', () => {
    const html = renderToStaticMarkup(<ErrorPage status={500} locale="en" detail="   " />)
    expect(html).not.toContain('<details')
    expect(html).not.toContain('<pre')
  })
})
