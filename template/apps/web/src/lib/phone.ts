export type CountryDialCode = {
  /** ISO 3166-1 alpha-2 code, uppercase (e.g. `ID`). */
  code: string
  /** Country name shown in the option list (Indonesian). */
  name: string
  /** English country name, used for search. */
  englishName: string
  /** International dial code with a leading plus sign (e.g. `+62`). */
  dialCode: string
}

export const DEFAULT_COUNTRY_CODE = 'ID'

/** E.164 allows at most 15 digits including the country calling code. */
const E164_MAX_DIGITS = 15

/** Curated list of common countries; Indonesia is first (default). */
export const COUNTRY_DIAL_CODE_LIST: readonly CountryDialCode[] = [
  { code: 'ID', name: 'Indonesia', englishName: 'Indonesia', dialCode: '+62' },
  { code: 'SG', name: 'Singapura', englishName: 'Singapore', dialCode: '+65' },
  { code: 'MY', name: 'Malaysia', englishName: 'Malaysia', dialCode: '+60' },
  { code: 'BN', name: 'Brunei Darussalam', englishName: 'Brunei', dialCode: '+673' },
  { code: 'TH', name: 'Thailand', englishName: 'Thailand', dialCode: '+66' },
  { code: 'PH', name: 'Filipina', englishName: 'Philippines', dialCode: '+63' },
  { code: 'VN', name: 'Vietnam', englishName: 'Vietnam', dialCode: '+84' },
  { code: 'TL', name: 'Timor Leste', englishName: 'Timor-Leste', dialCode: '+670' },
  { code: 'KH', name: 'Kamboja', englishName: 'Cambodia', dialCode: '+855' },
  { code: 'US', name: 'Amerika Serikat', englishName: 'United States', dialCode: '+1' },
  { code: 'GB', name: 'Inggris', englishName: 'United Kingdom', dialCode: '+44' },
  { code: 'AU', name: 'Australia', englishName: 'Australia', dialCode: '+61' },
  { code: 'NZ', name: 'Selandia Baru', englishName: 'New Zealand', dialCode: '+64' },
  { code: 'JP', name: 'Jepang', englishName: 'Japan', dialCode: '+81' },
  { code: 'KR', name: 'Korea Selatan', englishName: 'South Korea', dialCode: '+82' },
  { code: 'CN', name: 'Tiongkok', englishName: 'China', dialCode: '+86' },
  { code: 'HK', name: 'Hong Kong', englishName: 'Hong Kong', dialCode: '+852' },
  { code: 'TW', name: 'Taiwan', englishName: 'Taiwan', dialCode: '+886' },
  { code: 'IN', name: 'India', englishName: 'India', dialCode: '+91' },
  { code: 'SA', name: 'Arab Saudi', englishName: 'Saudi Arabia', dialCode: '+966' },
  { code: 'AE', name: 'Uni Emirat Arab', englishName: 'United Arab Emirates', dialCode: '+971' },
  { code: 'DE', name: 'Jerman', englishName: 'Germany', dialCode: '+49' },
  { code: 'FR', name: 'Prancis', englishName: 'France', dialCode: '+33' },
  { code: 'NL', name: 'Belanda', englishName: 'Netherlands', dialCode: '+31' },
  { code: 'IT', name: 'Italia', englishName: 'Italy', dialCode: '+39' },
  { code: 'ES', name: 'Spanyol', englishName: 'Spain', dialCode: '+34' },
]

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

/**
 * Find a country by ISO code (case-insensitive). Unknown or empty codes fall back to
 * `DEFAULT_COUNTRY_CODE`, then to the first country of the list.
 */
export function resolveCountryByCode(
  countryCode: string | null | undefined,
  countryList: readonly CountryDialCode[] = COUNTRY_DIAL_CODE_LIST,
): CountryDialCode {
  const list = countryList.length > 0 ? countryList : COUNTRY_DIAL_CODE_LIST
  const normalizedCode = countryCode?.trim().toUpperCase()
  const matched = normalizedCode
    ? list.find((country) => country.code === normalizedCode)
    : undefined
  if (matched) return matched
  const fallback = list.find((country) => country.code === DEFAULT_COUNTRY_CODE)
  return fallback ?? list[0] ?? COUNTRY_DIAL_CODE_LIST[0]!
}

/**
 * Normalize typed/pasted local phone input into national digits:
 * strips non-digits and trunk leading zeros (`0812-3456` -> `8123456`), and removes a
 * pasted international prefix (`+62…` / `0062…`) when `dialCode` is given.
 */
export function normalizePhoneLocalDigits(rawValue: string, dialCode?: string): string {
  let raw = rawValue.trim()
  const dialDigits = dialCode ? digitsOnly(dialCode) : ''

  if (dialDigits) {
    const international = raw.startsWith('+')
      ? digitsOnly(raw)
      : raw.startsWith('00')
        ? digitsOnly(raw).slice(2)
        : ''
    if (international.startsWith(dialDigits)) {
      raw = international.slice(dialDigits.length)
    }
  }

  const maxLength = Math.max(E164_MAX_DIGITS - dialDigits.length, 0)
  return digitsOnly(raw).replace(/^0+/, '').slice(0, maxLength)
}

/** Build an E.164 number (`+628123456789`); returns an empty string without local digits. */
export function formatE164Phone(dialCode: string, localNumber: string): string {
  const dialDigits = digitsOnly(dialCode)
  const localDigits = normalizePhoneLocalDigits(localNumber, dialCode)
  if (!dialDigits || !localDigits) return ''
  return `+${dialDigits}${localDigits}`
}

export type ParsedPhone = {
  countryCode: string
  dialCode: string
  localNumber: string
}

/**
 * Split an international number (`+62…` or `0062…`) into country and local digits using the
 * longest matching dial code in `countryList`. Returns `null` when no country matches.
 * Shared dial codes (e.g. `+1`) resolve to the first matching country in the list.
 */
export function parseE164Phone(
  rawValue: string,
  countryList: readonly CountryDialCode[] = COUNTRY_DIAL_CODE_LIST,
): ParsedPhone | null {
  const raw = rawValue.trim()
  const digits = raw.startsWith('+')
    ? digitsOnly(raw)
    : raw.startsWith('00')
      ? digitsOnly(raw).slice(2)
      : ''
  if (!digits) return null

  let bestMatch: CountryDialCode | null = null
  for (const country of countryList) {
    const dialDigits = digitsOnly(country.dialCode)
    if (!digits.startsWith(dialDigits)) continue
    if (!bestMatch || dialDigits.length > digitsOnly(bestMatch.dialCode).length) {
      bestMatch = country
    }
  }
  if (!bestMatch) return null

  const localNumber = digits.slice(digitsOnly(bestMatch.dialCode).length).replace(/^0+/, '')
  if (!localNumber) return null
  return {
    countryCode: bestMatch.code,
    dialCode: bestMatch.dialCode,
    localNumber: localNumber.slice(
      0,
      Math.max(E164_MAX_DIGITS - digitsOnly(bestMatch.dialCode).length, 0),
    ),
  }
}
