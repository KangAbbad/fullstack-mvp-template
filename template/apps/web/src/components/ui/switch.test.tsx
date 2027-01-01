import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Field, FieldContent, FieldDescription, FieldLabel } from './field'
import { Switch } from './switch'

describe('Switch', () => {
  it('renders default size unchecked switch with base-lyra data attributes', () => {
    const html = renderToStaticMarkup(<Switch aria-label="Status aktif" />)

    expect(html).toContain('role="switch"')
    expect(html).toContain('data-slot="switch"')
    expect(html).toContain('data-size="default"')
    expect(html).toContain('data-unchecked=""')
    expect(html).toContain('aria-checked="false"')
    expect(html).toContain('aria-label="Status aktif"')
    expect(html).toContain('data-slot="switch-thumb"')
  })

  it('renders sm size variant', () => {
    const html = renderToStaticMarkup(<Switch size="sm" aria-label="Mode ringkas" />)

    expect(html).toContain('data-slot="switch"')
    expect(html).toContain('data-size="sm"')
    expect(html).toContain('data-slot="switch-thumb"')
  })

  it('renders checked and defaultChecked states', () => {
    const checkedHtml = renderToStaticMarkup(<Switch checked aria-label="Aktif" />)
    const defaultCheckedHtml = renderToStaticMarkup(
      <Switch defaultChecked aria-label="Aktif bawaan" />,
    )

    for (const html of [checkedHtml, defaultCheckedHtml]) {
      expect(html).toContain('data-checked=""')
      expect(html).toContain('aria-checked="true"')
      expect(html).not.toContain('data-unchecked=""')
    }
  })

  it('forwards disabled, aria-invalid, and custom className', () => {
    const html = renderToStaticMarkup(
      <Switch disabled aria-invalid className="custom-switch-class" aria-label="Status" />,
    )

    expect(html).toContain('data-disabled=""')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('custom-switch-class')
  })

  it('applies destructive track styling when checked and invalid', () => {
    const html = renderToStaticMarkup(<Switch checked aria-invalid aria-label="Invalid aktif" />)

    expect(html).toContain('data-checked=""')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('aria-invalid:data-checked:bg-destructive')
    expect(html).toContain('dark:aria-invalid:data-checked:bg-destructive')
    expect(html).toContain('dark:aria-invalid:data-checked:border-destructive')
  })

  it('composes cleanly with horizontal and responsive Field layouts', () => {
    const horizontalHtml = renderToStaticMarkup(
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="active-toggle">Status aktif</FieldLabel>
          <FieldDescription>
            Nonaktifkan untuk menyembunyikan data dari pilihan baru.
          </FieldDescription>
        </FieldContent>
        <Switch id="active-toggle" defaultChecked />
      </Field>,
    )

    const responsiveHtml = renderToStaticMarkup(
      <Field orientation="responsive">
        <FieldContent>
          <FieldLabel htmlFor="auto-sync-toggle">Sinkronisasi otomatis</FieldLabel>
          <FieldDescription>Perbarui ringkasan secara berkala.</FieldDescription>
        </FieldContent>
        <Switch id="auto-sync-toggle" />
      </Field>,
    )

    expect(horizontalHtml).toContain('data-orientation="horizontal"')
    expect(horizontalHtml).toContain('data-slot="field-content"')
    expect(horizontalHtml).toContain('for="active-toggle"')
    expect(horizontalHtml).toContain('id="active-toggle"')
    expect(horizontalHtml).toContain('Status aktif')
    expect(horizontalHtml).toContain('Nonaktifkan untuk menyembunyikan data dari pilihan baru.')
    expect(horizontalHtml).toContain('data-checked=""')

    expect(responsiveHtml).toContain('data-orientation="responsive"')
    expect(responsiveHtml).toContain('data-slot="field-content"')
    expect(responsiveHtml).toContain('for="auto-sync-toggle"')
    expect(responsiveHtml).toContain('id="auto-sync-toggle"')
    expect(responsiveHtml).toContain('Sinkronisasi otomatis')
    expect(responsiveHtml).toContain('Perbarui ringkasan secara berkala.')
    expect(responsiveHtml).toContain('data-unchecked=""')
  })
})
