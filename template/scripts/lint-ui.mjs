import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * lint-ui: enforces the ShadCN-first UI rules without ESLint or the TypeScript compiler API.
 *
 * Scope: apps/web/src/{routes,components}/**\/*.{ts,tsx}, excluding *.test.* and *.spec.*.
 *
 * Rules:
 *   raw-primitive      <button|input|select|textarea|table|dialog> outside components/ui/
 *   as-child           `asChild` JSX attribute anywhere (base-lyra uses `render`, not Radix `asChild`)
 *   animate-pulse      hand-rolled `animate-pulse` inside className outside components/ui/
 *   interactive-div    <div|span onClick> outside components/ui/
 *   div-role           <div|span role="button|tab|dialog|listbox"> outside components/ui/
 *   exempt-*           `@shadcn-exempt` comment validation (never bypasses the rules above)
 *
 * The scanner understands comments, string/template literals, regex literals, JSX text, and
 * brace nesting, so code in comments or strings never produces a violation.
 */

const SCAN_ROOTS = ['apps/web/src/routes', 'apps/web/src/components']
const UI_PREFIX = 'apps/web/src/components/ui/'
const RAW_PRIMITIVES = new Set(['button', 'input', 'select', 'textarea', 'table', 'dialog'])
const INTERACTIVE_CONTAINERS = new Set(['div', 'span'])
const FORBIDDEN_ROLES = new Set(['button', 'tab', 'dialog', 'listbox'])
const CLICHE_REASON_REGEX =
  /\b(?:styling|simpler|faster|custom\s+layout|avoid\s+installing|easier)\b/i
const MIN_REASON_LENGTH = 10
const MAX_EXEMPTS_PER_FILE = 3

const MESSAGES = {
  'raw-primitive': (tag) =>
    `Raw <${tag}> is forbidden outside apps/web/src/components/ui/. Use the ShadCN component ('shadcn search @shadcn', 'shadcn docs <component>', 'shadcn add <component>').`,
  'as-child': () =>
    "Do not use the Radix 'asChild' prop. This project uses base-lyra (@base-ui/react); use the 'render' prop ('shadcn docs <component>').",
  'animate-pulse': () =>
    "Do not hand-roll 'animate-pulse' placeholders in className. Use the ShadCN Skeleton component ('shadcn add skeleton').",
  'interactive-div': (tag) =>
    `Do not make <${tag}> interactive with onClick. Use ShadCN Button, Tabs, Dialog, or Select/Combobox.`,
  'div-role': (tag, role) =>
    `Do not use role="${role}" on <${tag}>. Use ShadCN Button, Tabs, Dialog, or Select/Combobox.`,
}

const REGEX_PRECEDERS = new Set([
  null,
  '(',
  ',',
  '=',
  '=>',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'void',
  'delete',
  'throw',
  'yield',
  'await',
])

const JSX_PRECEDERS = new Set([
  null,
  '(',
  ',',
  '=',
  '=>',
  ':',
  '[',
  '?',
  '&',
  '|',
  '{',
  ';',
  '!',
  'return',
  'default',
  'case',
  'yield',
  'await',
  'else',
])

const isWordChar = (ch) => ch !== undefined && /[A-Za-z0-9_$]/.test(ch)
const isSpace = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f'

/**
 * Scans one source file and returns JSX elements (with attributes) and comments.
 * Never throws: malformed input degrades gracefully.
 */
function scanSource(src, { jsx }) {
  const length = src.length
  const lineStarts = [0]
  for (let k = 0; k < length; k++) if (src[k] === '\n') lineStarts.push(k + 1)

  const lineOf = (offset) => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
  const columnOf = (offset) => offset - lineStarts[lineOf(offset) - 1] + 1

  const elements = []
  const comments = []
  const strings = []
  let i = 0
  let lastTok = null

  function skipLineComment() {
    const start = i
    while (i < length && src[i] !== '\n') i++
    comments.push({ start, end: i, block: false, text: src.slice(start + 2, i) })
  }

  function skipBlockComment() {
    const start = i
    const close = src.indexOf('*/', i + 2)
    i = close === -1 ? length : close + 2
    comments.push({
      start,
      end: i,
      block: true,
      text: src.slice(start + 2, close === -1 ? length : close),
    })
  }

  function skipQuoted(quote) {
    const start = i
    i++
    while (i < length && src[i] !== quote && src[i] !== '\n') {
      if (src[i] === '\\') i++
      i++
    }
    const end = Math.min(i, length)
    if (src[i] === quote) i++
    strings.push({ kind: 'str', text: src.slice(start + 1, end), offset: start })
  }

  function skipTemplate() {
    i++
    let quasiStart = i
    while (i < length && src[i] !== '`') {
      if (src[i] === '\\') {
        i += 2
      } else if (src[i] === '$' && src[i + 1] === '{') {
        strings.push({ kind: 'tpl', text: src.slice(quasiStart, i), offset: quasiStart })
        i += 2
        lastTok = '{'
        parseCode(true)
        quasiStart = i
      } else {
        i++
      }
    }
    strings.push({
      kind: 'tpl',
      text: src.slice(quasiStart, Math.min(i, length)),
      offset: quasiStart,
    })
    i++
  }

  function skipRegex() {
    i++
    let inClass = false
    while (i < length && src[i] !== '\n') {
      const ch = src[i]
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '[') inClass = true
      else if (ch === ']') inClass = false
      else if (ch === '/' && !inClass) {
        i++
        break
      }
      i++
    }
    while (i < length && isWordChar(src[i])) i++
  }

  function skipWsAndComments() {
    while (i < length) {
      if (isSpace(src[i])) i++
      else if (src[i] === '/' && src[i + 1] === '/') skipLineComment()
      else if (src[i] === '/' && src[i + 1] === '*') skipBlockComment()
      else break
    }
  }

  function looksLikeGenericArrow() {
    // `<T,>(...)` or `<T extends U>(...)` in .tsx files are type parameters, not JSX.
    let j = i + 1
    while (isWordChar(src[j])) j++
    while (isSpace(src[j])) j++
    if (src[j] === ',') return true
    return /^extends\b/.test(src.slice(j, j + 8)) && src.slice(j, j + 8) !== 'extends='
  }

  function parseChildren() {
    while (i < length) {
      const ch = src[i]
      if (ch === '{') {
        i++
        lastTok = '{'
        parseCode(true)
      } else if (ch === '<') {
        if (src[i + 1] === '/') {
          while (i < length && src[i] !== '>') i++
          i++
          return
        }
        parseElement()
      } else {
        i++
      }
    }
  }

  function parseElement() {
    const elementOffset = i
    i++
    skipWsAndComments()
    const element = {
      name: '',
      offset: elementOffset,
      line: lineOf(elementOffset),
      column: columnOf(elementOffset),
      attrs: [],
    }
    if (src[i] === '>') {
      i++
      parseChildren()
      return
    }
    const nameStart = i
    while (i < length && /[\w$.:-]/.test(src[i])) i++
    element.name = src.slice(nameStart, i)
    elements.push(element)

    while (i < length) {
      skipWsAndComments()
      if (src[i] === '/' && src[i + 1] === '>') {
        i += 2
        return
      }
      if (src[i] === '>') {
        i++
        parseChildren()
        return
      }
      if (src[i] === '{') {
        i++
        lastTok = '{'
        parseCode(true)
        continue
      }
      const attrStart = i
      while (i < length && /[\w$.:-]/.test(src[i])) i++
      if (i === attrStart) {
        i++
        continue
      }
      const attr = {
        name: src.slice(attrStart, i),
        offset: attrStart,
        line: lineOf(attrStart),
        column: columnOf(attrStart),
        strings: [],
      }
      element.attrs.push(attr)
      skipWsAndComments()
      if (src[i] !== '=') continue
      i++
      skipWsAndComments()
      const stringsBefore = strings.length
      if (src[i] === '"' || src[i] === "'") {
        const quote = src[i]
        const close = src.indexOf(quote, i + 1)
        const end = close === -1 ? length : close
        strings.push({ kind: 'str', text: src.slice(i + 1, end), offset: i })
        i = close === -1 ? length : close + 1
      } else if (src[i] === '{') {
        i++
        lastTok = '{'
        parseCode(true)
      } else if (src[i] === '<') {
        parseElement()
      }
      attr.strings = strings.slice(stringsBefore)
    }
  }

  function parseCode(untilBrace) {
    let depth = 0
    while (i < length) {
      const ch = src[i]
      if (isSpace(ch)) {
        i++
      } else if (ch === '/' && src[i + 1] === '/') {
        skipLineComment()
      } else if (ch === '/' && src[i + 1] === '*') {
        skipBlockComment()
      } else if (ch === '"' || ch === "'") {
        skipQuoted(ch)
        lastTok = '"'
      } else if (ch === '`') {
        skipTemplate()
        lastTok = '"'
      } else if (ch === '{') {
        depth++
        i++
        lastTok = '{'
      } else if (ch === '}') {
        i++
        lastTok = '}'
        if (depth === 0) {
          if (untilBrace) return
        } else {
          depth--
        }
      } else if (
        jsx &&
        ch === '<' &&
        (/[A-Za-z_$]/.test(src[i + 1] ?? '') || src[i + 1] === '>') &&
        JSX_PRECEDERS.has(lastTok) &&
        !(isWordChar(src[i + 1]) && looksLikeGenericArrow())
      ) {
        parseElement()
        lastTok = ')'
      } else if (ch === '/' && REGEX_PRECEDERS.has(lastTok)) {
        skipRegex()
        lastTok = '"'
      } else if (isWordChar(ch)) {
        const start = i
        while (i < length && isWordChar(src[i])) i++
        lastTok = src.slice(start, i)
      } else if (ch === '=' && src[i + 1] === '>') {
        i += 2
        lastTok = '=>'
      } else {
        i++
        lastTok = ch
      }
    }
  }

  parseCode(false)
  return { elements, comments, strings, lineOf, columnOf, lineStarts }
}

function normalizePath(relPath) {
  return relPath.split(sep).join('/').replace(/^\.\//, '')
}

function isScannedPath(relPath) {
  if (!/\.tsx?$/.test(relPath)) return false
  if (/\.(?:test|spec)\.[^/]+$/.test(relPath)) return false
  return SCAN_ROOTS.some((root) => relPath.startsWith(`${root}/`))
}

/**
 * Lints one file. `relPath` is relative to the project root (for example
 * `apps/web/src/routes/_app/profile.tsx`). Returns an array of diagnostics
 * `{ file, line, column, rule, message }`.
 */
export function lintUiFile(relPath, content) {
  const file = normalizePath(relPath)
  if (!isScannedPath(file)) return []

  const inUi = file.startsWith(UI_PREFIX)
  const source = content.replace(/^\uFEFF/, '')
  const scan = scanSource(source, { jsx: file.endsWith('.tsx') })
  const diagnostics = []
  const zonaOneByElementLine = new Set()

  const report = (rule, offset, message, elementLine) => {
    diagnostics.push({
      file,
      line: scan.lineOf(offset),
      column: scan.columnOf(offset),
      rule,
      message,
    })
    if (elementLine !== undefined) zonaOneByElementLine.add(elementLine)
  }

  for (const element of scan.elements) {
    const { name } = element

    if (!inUi && RAW_PRIMITIVES.has(name)) {
      report('raw-primitive', element.offset, MESSAGES['raw-primitive'](name), element.line)
    }

    for (const attr of element.attrs) {
      if (attr.name === 'asChild') {
        report('as-child', attr.offset, MESSAGES['as-child'](), element.line)
      }
      if (inUi) continue

      if (attr.name === 'className' && attr.strings.some((s) => s.text.includes('animate-pulse'))) {
        report('animate-pulse', attr.offset, MESSAGES['animate-pulse'](), element.line)
      }
      if (INTERACTIVE_CONTAINERS.has(name)) {
        if (attr.name === 'onClick') {
          report('interactive-div', attr.offset, MESSAGES['interactive-div'](name), element.line)
        }
        if (attr.name === 'role') {
          const role = attr.strings.find((s) => s.kind === 'str' && FORBIDDEN_ROLES.has(s.text))
          if (role) {
            report('div-role', attr.offset, MESSAGES['div-role'](name, role.text), element.line)
          }
        }
      }
    }
  }

  validateExemptions({ source, scan, file, diagnostics, zonaOneByElementLine })

  return diagnostics.sort((a, b) => a.line - b.line || a.column - b.column)
}

function validateExemptions({ source, scan, file, diagnostics, zonaOneByElementLine }) {
  const lines = source.split('\n')
  const exempts = scan.comments
    .filter((comment) => /@shadcn-exempt\b/i.test(comment.text))
    .sort((a, b) => a.start - b.start)

  const push = (comment, rule, message) => {
    diagnostics.push({
      file,
      line: scan.lineOf(comment.start),
      column: scan.columnOf(comment.start),
      rule,
      message,
    })
  }

  exempts.forEach((comment, index) => {
    const startLine = scan.lineOf(comment.start)
    const endLine = scan.lineOf(Math.max(comment.start, comment.end - 1))
    const lineText = lines[startLine - 1] ?? ''
    const before = lineText.slice(0, scan.columnOf(comment.start) - 1).trim()
    const after = (lines[endLine - 1] ?? '')
      .slice(scan.columnOf(Math.max(comment.start, comment.end - 1)))
      .trim()

    const standalone = comment.block
      ? startLine === endLine && before === '{' && after === '}'
      : before === ''
    if (!standalone) {
      push(
        comment,
        'exempt-format',
        '`@shadcn-exempt` must be a standalone next-line comment (`// @shadcn-exempt: <reason>` or `{/* @shadcn-exempt: <reason> */}`) directly above the JSX line it covers.',
      )
      return
    }

    const reason = (comment.text.match(/@shadcn-exempt\b\s*:?\s*([\s\S]*)$/i)?.[1] ?? '').trim()
    if (reason.length < MIN_REASON_LENGTH) {
      push(
        comment,
        'exempt-reason',
        `\`@shadcn-exempt\` reason is too short (${reason.length} < ${MIN_REASON_LENGTH} characters). State the specific technical reason.`,
      )
    } else if (CLICHE_REASON_REGEX.test(reason)) {
      push(
        comment,
        'exempt-reason',
        `\`@shadcn-exempt\` reason is a cliché ("${reason}"). Avoid: styling, simpler, faster, custom layout, avoid installing, easier.`,
      )
    }

    const nextLine = endLine + 1
    if (!(lines[nextLine - 1] ?? '').trim().startsWith('<')) {
      push(
        comment,
        'exempt-target',
        '`@shadcn-exempt` applies to the next line only, and that line must start with `<` (no blank line in between).',
      )
    } else if (zonaOneByElementLine.has(nextLine)) {
      push(
        comment,
        'exempt-zone1',
        '`@shadcn-exempt` can never bypass a forbidden rule (raw primitives, `asChild`, `animate-pulse`, `onClick`/`role` on div or span). Fix the violation instead.',
      )
    }

    if (index === MAX_EXEMPTS_PER_FILE) {
      push(
        comment,
        'exempt-limit',
        `Too many \`@shadcn-exempt\` comments in one file (maximum ${MAX_EXEMPTS_PER_FILE}). Use a ShadCN component instead.`,
      )
    }
  })
}

function walk(dir) {
  const files = []
  for (const entry of readdirSync(dir).sort()) {
    if (entry === 'node_modules') continue
    const fullPath = join(dir, entry)
    if (statSync(fullPath).isDirectory()) files.push(...walk(fullPath))
    else files.push(fullPath)
  }
  return files
}

/**
 * Lints every scanned file under `rootDir` (the template/project root that contains `apps/web`).
 * Returns `{ filesChecked, violations }`.
 */
export function lintUiProject(rootDir) {
  const root = resolve(rootDir)
  const violations = []
  let filesChecked = 0

  for (const scanRoot of SCAN_ROOTS) {
    const dir = join(root, scanRoot)
    if (!existsSync(dir)) continue
    for (const fullPath of walk(dir)) {
      const relPath = normalizePath(relative(root, fullPath))
      if (!isScannedPath(relPath)) continue
      filesChecked++
      violations.push(...lintUiFile(relPath, readFileSync(fullPath, 'utf8')))
    }
  }

  return { filesChecked, violations }
}

export function formatDiagnostic(d) {
  return `${d.file}:${d.line}:${d.column} ${d.rule} ${d.message}`
}

function main() {
  const root = resolve(process.argv[2] ?? process.cwd())
  const { filesChecked, violations } = lintUiProject(root)
  if (violations.length > 0) {
    for (const violation of violations) console.error(formatDiagnostic(violation))
    console.error(
      `\nlint-ui: ${violations.length} violation${violations.length === 1 ? '' : 's'} in ${filesChecked} files.`,
    )
    process.exit(1)
  }
  console.log(`lint-ui: ${filesChecked} files checked, no violations.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
