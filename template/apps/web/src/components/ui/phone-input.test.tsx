import {
  Children,
  isValidElement,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { COUNTRY_DIAL_CODE_LIST, type CountryDialCode } from '@/lib/phone'
import type { ComboboxOption } from './combobox'
import { Field, FieldError, FieldLabel } from './field'
import { InputGroupButton } from './input-group'
import { PhoneInput, type PhoneInputProps } from './phone-input'

const singleCountry: CountryDialCode = {
  code: 'ID',
  name: 'Indonesia',
  englishName: 'Indonesia',
  dialCode: '+62',
}

type ElementProps = {
  children?: ReactNode
  [key: string]: unknown
}

function findElement(
  node: ReactNode,
  predicate: (props: ElementProps) => boolean,
): ReactElement<ElementProps> | undefined {
  if (!isValidElement<ElementProps>(node)) return undefined
  if (predicate(node.props)) return node
  for (const child of Children.toArray(node.props.children)) {
    const found = findElement(child, predicate)
    if (found) return found
  }
  return undefined
}

/** Render PhoneInput once (so hooks run) and capture the element tree it returns. */
function captureTree(props: PhoneInputProps): ReactElement<ElementProps> {
  let captured: ReactNode = null
  function Capture() {
    captured = PhoneInput(props)
    return null
  }
  renderToStaticMarkup(<Capture />)
  return captured as unknown as ReactElement<ElementProps>
}

describe('PhoneInput', () => {
  it('renders tel input with default Indonesian combobox prefix inside InputGroup', () => {
    const html = renderToStaticMarkup(
      <PhoneInput id="phone" value="8123456789" onValueChange={() => {}} />,
    )

    expect(html).toContain('data-slot="input-group"')
    expect(html).toContain('type="tel"')
    expect(html).toContain('inputMode="tel"')
    expect(html).toContain('autoComplete="tel-national"')
    expect(html).toContain('value="8123456789"')
    expect(html).toContain('tabular-nums')
    expect(html).toContain('role="combobox"')
    expect(html).toContain('aria-label="Pilih kode negara"')
    expect(html).toContain('cursor-pointer')
    expect(html).toContain('>+62<')
    expect(html).not.toContain('>ID +62<')
    expect(html).toContain('data-align="inline-start"')
  })

  it('places InputGroupInput before the inline-start addon in DOM order', () => {
    const html = renderToStaticMarkup(
      <PhoneInput value="" onValueChange={() => {}} endAddon={<span>Ekstra</span>} />,
    )

    const inputIndex = html.indexOf('data-slot="input-group-control"')
    const startAddonIndex = html.indexOf('data-align="inline-start"')
    const endAddonIndex = html.indexOf('data-align="inline-end"')
    expect(inputIndex).toBeGreaterThan(-1)
    expect(startAddonIndex).toBeGreaterThan(inputIndex)
    expect(endAddonIndex).toBeGreaterThan(startAddonIndex)
  })

  it('offers searchable country options with name, ISO code, and dial code keywords', () => {
    const tree = captureTree({ value: '', onValueChange: () => {} })
    const combobox = findElement(tree, (props) => Array.isArray(props.options))
    const optionList = combobox?.props.options as ComboboxOption[]

    expect(combobox?.props.value).toBe('ID')
    expect(optionList).toHaveLength(COUNTRY_DIAL_CODE_LIST.length)
    expect(optionList[0]).toMatchObject({
      value: 'ID',
      label: 'Indonesia (ID) +62',
      triggerLabel: '+62',
    })
    expect(optionList[0]?.keywords).toEqual(
      expect.arrayContaining(['ID', 'Indonesia', '+62', '62']),
    )
    expect(combobox?.props.contentClassName).toContain('min-w-60')
  })

  it('renders a plain text prefix without a combobox in single mode', () => {
    const html = renderToStaticMarkup(
      <PhoneInput
        mode="single"
        countryList={[singleCountry]}
        value="8123456789"
        onValueChange={() => {}}
      />,
    )

    expect(html).toContain('data-slot="input-group-text"')
    expect(html).toContain('>+62<')
    expect(html).not.toContain('role="combobox"')
    expect(html).toContain('type="tel"')
  })

  it('renders a plain text prefix when countryList has one country or mode is single', () => {
    const oneCountryHtml = renderToStaticMarkup(
      <PhoneInput countryList={[singleCountry]} value="" onValueChange={() => {}} />,
    )
    const singleModeHtml = renderToStaticMarkup(
      <PhoneInput mode="single" countryCode="SG" value="" onValueChange={() => {}} />,
    )

    expect(oneCountryHtml).toContain('>+62<')
    expect(oneCountryHtml).not.toContain('role="combobox"')
    expect(singleModeHtml).toContain('>+65<')
    expect(singleModeHtml).not.toContain('role="combobox"')
  })

  it('forwards Field accessibility attributes to the underlying input', () => {
    const html = renderToStaticMarkup(
      <Field data-invalid>
        <FieldLabel htmlFor="phone-input" required>
          Nomor telepon
        </FieldLabel>
        <PhoneInput
          id="phone-input"
          name="phone"
          placeholder="8123456789"
          aria-required
          aria-invalid
          aria-describedby="phone-input-error"
          disabled
          value=""
          onValueChange={() => {}}
        />
        <FieldError id="phone-input-error">Nomor telepon wajib diisi</FieldError>
      </Field>,
    )

    expect(html).toContain('for="phone-input"')
    expect(html).toContain('id="phone-input"')
    expect(html).toContain('name="phone"')
    expect(html).toContain('placeholder="8123456789"')
    expect(html).toContain('aria-required="true"')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain('border-destructive')
    expect(html).toContain('aria-describedby="phone-input-error"')
    expect(html).toContain('disabled=""')
    expect(html).toContain('Nomor telepon wajib diisi')
  })

  it('renders optional endAddon inside inline-end InputGroupAddon', () => {
    const html = renderToStaticMarkup(
      <PhoneInput
        value="8123456789"
        onValueChange={() => {}}
        endAddon={
          <InputGroupButton variant="secondary" size="sm">
            Verifikasi
          </InputGroupButton>
        }
      />,
    )

    expect(html).toContain('data-align="inline-end"')
    expect(html).toContain('Verifikasi')
  })

  it('normalizes typed digits and forwards onChange', () => {
    const onValueChange = vi.fn()
    const onChange = vi.fn()
    const tree = captureTree({ value: '', onValueChange, onChange })
    const input = findElement(tree, (props) => props.type === 'tel')
    const handleChange = input?.props.onChange as (event: ChangeEvent<HTMLInputElement>) => void
    const event = { target: { value: '0812-3456 789abc' } } as ChangeEvent<HTMLInputElement>

    handleChange(event)

    expect(onValueChange).toHaveBeenCalledWith('8123456789')
    expect(onChange).toHaveBeenCalledWith(event)
  })

  it('strips a pasted international prefix of the selected country', () => {
    const onValueChange = vi.fn()
    const tree = captureTree({ value: '', onValueChange, countryCode: 'SG' })
    const input = findElement(tree, (props) => props.type === 'tel')
    const handleChange = input?.props.onChange as (event: ChangeEvent<HTMLInputElement>) => void

    handleChange({ target: { value: '+65 8123 4567' } } as ChangeEvent<HTMLInputElement>)

    expect(onValueChange).toHaveBeenCalledWith('81234567')
  })

  it('reports country changes with ISO code and dial code', () => {
    const onCountryCodeChange = vi.fn()
    const tree = captureTree({ value: '', onValueChange: () => {}, onCountryCodeChange })
    const combobox = findElement(tree, (props) => Array.isArray(props.options))
    const handleCountryChange = combobox?.props.onValueChange as (code: string) => void

    handleCountryChange('SG')

    expect(onCountryCodeChange).toHaveBeenCalledWith('SG', '+65')
  })

  it('shows the controlled country and falls back to Indonesia for invalid codes', () => {
    const switchedHtml = renderToStaticMarkup(
      <PhoneInput countryCode="SG" value="" onValueChange={() => {}} />,
    )
    const fallbackHtml = renderToStaticMarkup(
      <PhoneInput countryCode="ZZ" value="" onValueChange={() => {}} />,
    )
    const defaultCodeHtml = renderToStaticMarkup(
      <PhoneInput defaultCountryCode="my" value="" onValueChange={() => {}} />,
    )

    expect(switchedHtml).toContain('>+65<')
    expect(fallbackHtml).toContain('>+62<')
    expect(defaultCodeHtml).toContain('>+60<')
  })

  it('uses custom Indonesian labels for the combobox', () => {
    const tree = captureTree({
      value: '',
      onValueChange: () => {},
      searchPlaceholder: 'Cari...',
      emptyCountryMessage: 'Tidak ada',
      countryAriaLabel: 'Kode negara',
    })
    const combobox = findElement(tree, (props) => Array.isArray(props.options))

    expect(combobox?.props.searchPlaceholder).toBe('Cari...')
    expect(combobox?.props.emptyMessage).toBe('Tidak ada')
    expect(combobox?.props['aria-label']).toBe('Kode negara')
  })

  it('uses default Indonesian search and empty messages', () => {
    const tree = captureTree({ value: '', onValueChange: () => {} })
    const combobox = findElement(tree, (props) => Array.isArray(props.options))

    expect(combobox?.props.searchPlaceholder).toBe('Cari negara atau kode...')
    expect(combobox?.props.emptyMessage).toBe('Negara tidak ditemukan.')
  })
})
