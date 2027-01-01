import { describe, expect, it } from 'vitest'
import {
  COUNTRY_DIAL_CODE_LIST,
  DEFAULT_COUNTRY_CODE,
  formatE164Phone,
  normalizePhoneLocalDigits,
  parseE164Phone,
  resolveCountryByCode,
  type CountryDialCode,
} from './phone'

const singapore: CountryDialCode = {
  code: 'SG',
  name: 'Singapura',
  englishName: 'Singapore',
  dialCode: '+65',
}

describe('COUNTRY_DIAL_CODE_LIST', () => {
  it('starts with Indonesia and has unique ISO codes with plus-prefixed dial codes', () => {
    expect(DEFAULT_COUNTRY_CODE).toBe('ID')
    expect(COUNTRY_DIAL_CODE_LIST[0]).toMatchObject({ code: 'ID', dialCode: '+62' })
    const codeList = COUNTRY_DIAL_CODE_LIST.map((country) => country.code)
    expect(new Set(codeList).size).toBe(codeList.length)
    for (const country of COUNTRY_DIAL_CODE_LIST) {
      expect(country.code).toMatch(/^[A-Z]{2}$/)
      expect(country.dialCode).toMatch(/^\+\d{1,4}$/)
    }
  })
})

describe('resolveCountryByCode', () => {
  it('finds a country by ISO code, case-insensitively', () => {
    expect(resolveCountryByCode('SG').dialCode).toBe('+65')
    expect(resolveCountryByCode('sg').code).toBe('SG')
    expect(resolveCountryByCode(' my ').dialCode).toBe('+60')
  })

  it('falls back to Indonesia for unknown, empty, or missing codes', () => {
    expect(resolveCountryByCode('ZZ').code).toBe('ID')
    expect(resolveCountryByCode('').code).toBe('ID')
    expect(resolveCountryByCode(undefined).dialCode).toBe('+62')
    expect(resolveCountryByCode(null).dialCode).toBe('+62')
  })

  it('uses a custom list and falls back to its first country when default is absent', () => {
    expect(resolveCountryByCode('SG', [singapore])).toBe(singapore)
    expect(resolveCountryByCode('ID', [singapore])).toBe(singapore)
  })

  it('falls back to the built-in list when the custom list is empty', () => {
    expect(resolveCountryByCode('SG', []).code).toBe('SG')
  })
})

describe('normalizePhoneLocalDigits', () => {
  it('strips non-digit characters', () => {
    expect(normalizePhoneLocalDigits('812-3456 (789)')).toBe('8123456789')
    expect(normalizePhoneLocalDigits('abc')).toBe('')
    expect(normalizePhoneLocalDigits('')).toBe('')
  })

  it('strips leading trunk zeros', () => {
    expect(normalizePhoneLocalDigits('08123456789')).toBe('8123456789')
    expect(normalizePhoneLocalDigits('0812 3456 789', '+62')).toBe('8123456789')
    expect(normalizePhoneLocalDigits('000812')).toBe('812')
    expect(normalizePhoneLocalDigits('0')).toBe('')
  })

  it('removes a pasted international prefix of the selected country', () => {
    expect(normalizePhoneLocalDigits('+62 812-3456-789', '+62')).toBe('8123456789')
    expect(normalizePhoneLocalDigits('0062812345', '+62')).toBe('812345')
    expect(normalizePhoneLocalDigits('+62 0812345', '+62')).toBe('812345')
  })

  it('keeps digits that merely look like a dial code without an international marker', () => {
    expect(normalizePhoneLocalDigits('6281234', '+62')).toBe('6281234')
  })

  it('does not strip a prefix of another country', () => {
    expect(normalizePhoneLocalDigits('+65 8123 4567', '+62')).toBe('6581234567')
  })

  it('caps the number at 15 digits including the dial code', () => {
    expect(normalizePhoneLocalDigits('1234567890123456789', '+62')).toBe('1234567890123')
    expect(normalizePhoneLocalDigits('1234567890123456789')).toBe('123456789012345')
  })
})

describe('formatE164Phone', () => {
  it('joins dial code and local digits', () => {
    expect(formatE164Phone('+62', '8123456789')).toBe('+628123456789')
  })

  it('strips leading zero and formatting characters from local input', () => {
    expect(formatE164Phone('+62', '0812-3456-789')).toBe('+628123456789')
    expect(formatE164Phone('+65', '8123 4567')).toBe('+6581234567')
  })

  it('accepts dial codes without a plus sign', () => {
    expect(formatE164Phone('62', '8123456789')).toBe('+628123456789')
  })

  it('returns an empty string when there are no local digits or no dial code', () => {
    expect(formatE164Phone('+62', '')).toBe('')
    expect(formatE164Phone('+62', '0')).toBe('')
    expect(formatE164Phone('+62', 'abc')).toBe('')
    expect(formatE164Phone('', '8123456789')).toBe('')
  })
})

describe('parseE164Phone', () => {
  it('parses an Indonesian E.164 number', () => {
    expect(parseE164Phone('+628123456789')).toEqual({
      countryCode: 'ID',
      dialCode: '+62',
      localNumber: '8123456789',
    })
  })

  it('tolerates spaces, dashes, and the 00 international prefix', () => {
    expect(parseE164Phone('+62 812-3456-789')?.localNumber).toBe('8123456789')
    expect(parseE164Phone('00628123456789')?.countryCode).toBe('ID')
  })

  it('prefers the longest matching dial code', () => {
    expect(parseE164Phone('+6738123456')).toMatchObject({ countryCode: 'BN', dialCode: '+673' })
    expect(parseE164Phone('+85291234567')).toMatchObject({ countryCode: 'HK', dialCode: '+852' })
    expect(parseE164Phone('+6581234567')).toMatchObject({ countryCode: 'SG' })
  })

  it('resolves shared dial codes to the first matching country', () => {
    expect(parseE164Phone('+12025550123')).toMatchObject({
      countryCode: 'US',
      localNumber: '2025550123',
    })
  })

  it('round-trips with formatE164Phone', () => {
    const parsed = parseE164Phone('+6581234567')
    expect(parsed && formatE164Phone(parsed.dialCode, parsed.localNumber)).toBe('+6581234567')
  })

  it('respects a custom country list', () => {
    expect(parseE164Phone('+6581234567', [singapore])?.countryCode).toBe('SG')
    expect(parseE164Phone('+628123456789', [singapore])).toBeNull()
  })

  it('returns null for national numbers, empty input, unknown prefixes, or missing local digits', () => {
    expect(parseE164Phone('08123456789')).toBeNull()
    expect(parseE164Phone('8123456789')).toBeNull()
    expect(parseE164Phone('')).toBeNull()
    expect(parseE164Phone('+')).toBeNull()
    expect(parseE164Phone('+9999123')).toBeNull()
    expect(parseE164Phone('+62')).toBeNull()
  })
})
