import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC_ROOT = resolve(import.meta.dirname, '../..')

const EXPECTED_SCROLL_FADE: ReadonlyArray<readonly [string, 'scroll-fade-y' | 'scroll-fade-x']> = [
  ['components/ui/combobox.tsx', 'scroll-fade-y'],
  ['components/ui/dialog.tsx', 'scroll-fade-y'],
  ['components/ui/sidebar.tsx', 'scroll-fade-y'],
  ['components/ui/table.tsx', 'scroll-fade-x'],
  ['components/ui/select.tsx', 'scroll-fade-y'],
  ['components/ui/attachment.tsx', 'scroll-fade-x'],
  ['components/layout/error-page.tsx', 'scroll-fade-y'],
  ['components/form-drawer.tsx', 'scroll-fade-y'],
  ['routes/_app/settings.audit-logs.tsx', 'scroll-fade-y'],
]

describe('scroll-fade utility coverage', () => {
  it.each(EXPECTED_SCROLL_FADE)('%s includes %s', (relPath, utilityClass) => {
    const source = readFileSync(resolve(SRC_ROOT, relPath), 'utf8')
    expect(source).toContain(utilityClass)
  })
})
