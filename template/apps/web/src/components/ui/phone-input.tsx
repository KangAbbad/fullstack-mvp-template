import {
  useMemo,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import {
  COUNTRY_DIAL_CODE_LIST,
  DEFAULT_COUNTRY_CODE,
  normalizePhoneLocalDigits,
  resolveCountryByCode,
  type CountryDialCode,
} from '@/lib/phone'
import { appLocale } from '@/lib/login'
import { cn } from '@/lib/utils'

const phoneInputCopy = {
  id: {
    countryAriaLabel: 'Pilih kode negara',
    searchPlaceholder: 'Cari negara atau kode...',
    emptyCountryMessage: 'Negara tidak ditemukan.',
  },
  en: {
    countryAriaLabel: 'Select country code',
    searchPlaceholder: 'Search country or code...',
    emptyCountryMessage: 'No country found.',
  },
} as const

export type PhoneInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'type' | 'defaultValue'
> & {
  /** Local (national) phone digits, without country dial code. */
  value: string
  onValueChange: (value: string) => void
  /** Controlled ISO country code. */
  countryCode?: string
  /** Initial ISO country code when `countryCode` is not controlled. */
  defaultCountryCode?: string
  onCountryCodeChange?: (countryCode: string, dialCode: string) => void
  countryList?: readonly CountryDialCode[]
  /** `single` renders a plain text dial-code prefix; a one-country list does the same. */
  mode?: 'multi' | 'single'
  endAddon?: ReactNode
  countryAriaLabel?: string
  searchPlaceholder?: string
  emptyCountryMessage?: string
}

function toCountryOption(country: CountryDialCode): ComboboxOption {
  return {
    value: country.code,
    label: `${country.name} (${country.code}) ${country.dialCode}`,
    triggerLabel: country.dialCode,
    keywords: [
      country.code,
      country.name,
      country.englishName,
      country.dialCode,
      country.dialCode.replace('+', ''),
    ],
  }
}

/** Phone number input with a country dial-code prefix (searchable Combobox or plain text). */
export function PhoneInput({
  value,
  onValueChange,
  countryCode,
  defaultCountryCode = DEFAULT_COUNTRY_CODE,
  onCountryCodeChange,
  countryList = COUNTRY_DIAL_CODE_LIST,
  mode = 'multi',
  endAddon,
  countryAriaLabel,
  searchPlaceholder,
  emptyCountryMessage,
  inputMode = 'tel',
  autoComplete = 'tel-national',
  disabled,
  className,
  onChange,
  ...props
}: PhoneInputProps) {
  const copy = phoneInputCopy[appLocale]
  const resolvedCountryAriaLabel = countryAriaLabel ?? copy.countryAriaLabel
  const resolvedSearchPlaceholder = searchPlaceholder ?? copy.searchPlaceholder
  const resolvedEmptyCountryMessage = emptyCountryMessage ?? copy.emptyCountryMessage
  const [internalCountryCode, setInternalCountryCode] = useState(defaultCountryCode)
  const selectedCountry = resolveCountryByCode(countryCode ?? internalCountryCode, countryList)
  const countryOptionList = useMemo(() => countryList.map(toCountryOption), [countryList])
  const isSingleCountry = mode === 'single' || countryList.length === 1

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onValueChange(normalizePhoneLocalDigits(event.target.value, selectedCountry.dialCode))
    onChange?.(event)
  }

  const handleCountryChange = (nextCountryCode: string) => {
    const nextCountry = resolveCountryByCode(nextCountryCode, countryList)
    setInternalCountryCode(nextCountry.code)
    onCountryCodeChange?.(nextCountry.code, nextCountry.dialCode)
  }

  const countryPrefix = isSingleCountry ? (
    <InputGroupAddon align="inline-start">
      <InputGroupText className="tabular-nums">{selectedCountry.dialCode}</InputGroupText>
    </InputGroupAddon>
  ) : (
    <InputGroupAddon align="inline-start" className="ps-1.5">
      <Combobox
        options={countryOptionList}
        value={selectedCountry.code}
        onValueChange={handleCountryChange}
        disabled={disabled}
        aria-label={resolvedCountryAriaLabel}
        searchPlaceholder={resolvedSearchPlaceholder}
        emptyMessage={resolvedEmptyCountryMessage}
        className="h-11 gap-1 border-0 bg-transparent px-2.5 font-semibold tabular-nums hover:bg-accent focus-visible:ring-inset disabled:bg-transparent disabled:opacity-100 md:h-9"
        contentClassName="w-64 min-w-60"
      />
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
    </InputGroupAddon>
  )

  const endAddonNode = endAddon ? (
    <InputGroupAddon align="inline-end">{endAddon}</InputGroupAddon>
  ) : null

  return (
    <InputGroup>
      <InputGroupInput
        type="tel"
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        disabled={disabled}
        className={cn('tabular-nums', className)}
        onChange={handleChange}
        {...props}
      />
      {countryPrefix}
      {endAddonNode}
    </InputGroup>
  )
}
