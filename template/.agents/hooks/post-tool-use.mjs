#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const CLICHE_REASON_REGEX =
  /\b(?:styling|simpler|faster|custom\s+layout|avoid\s+installing|easier)\b/i
const MAX_EXEMPTS_PER_FILE = 3

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n')
}

function resolveProjectRoot(input) {
  if (input?.cwd && fs.existsSync(input.cwd)) {
    return path.resolve(input.cwd)
  }
  if (
    Array.isArray(input?.workspacePaths) &&
    input.workspacePaths[0] &&
    fs.existsSync(input.workspacePaths[0])
  ) {
    return path.resolve(input.workspacePaths[0])
  }
  return path.resolve(__dirname, '../..')
}

function resolveWebRoot(projectRoot) {
  const appsWeb = path.join(projectRoot, 'apps', 'web')
  if (fs.existsSync(path.join(appsWeb, 'components.json'))) {
    return { webRoot: appsWeb, webRelPrefix: 'apps/web/' }
  }
  if (fs.existsSync(path.join(projectRoot, 'components.json'))) {
    return { webRoot: projectRoot, webRelPrefix: '' }
  }
  if (fs.existsSync(appsWeb)) {
    return { webRoot: appsWeb, webRelPrefix: 'apps/web/' }
  }
  return { webRoot: projectRoot, webRelPrefix: '' }
}

function detectPackageManager(projectRoot) {
  let pm = null
  const pkgPath = path.join(projectRoot, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
      if (typeof pkg?.packageManager === 'string') {
        const name = pkg.packageManager.split('@')[0].trim().toLowerCase()
        if (name === 'bun' || name === 'pnpm' || name === 'npm') {
          pm = name
        }
      }
    } catch {
      // ignore invalid package.json
    }
  }

  if (!pm) {
    if (
      fs.existsSync(path.join(projectRoot, 'bun.lock')) ||
      fs.existsSync(path.join(projectRoot, 'bun.lockb'))
    ) {
      pm = 'bun'
    } else if (fs.existsSync(path.join(projectRoot, 'pnpm-lock.yaml'))) {
      pm = 'pnpm'
    } else if (fs.existsSync(path.join(projectRoot, 'package-lock.json'))) {
      pm = 'npm'
    } else {
      pm = 'bun'
    }
  }

  if (pm === 'pnpm') {
    return { pm, runnerDisplay: 'pnpm dlx' }
  }
  if (pm === 'npm') {
    return { pm, runnerDisplay: 'npx' }
  }
  return { pm: 'bun', runnerDisplay: 'bunx' }
}

function parseExemptionComments(lines) {
  const validByTargetLine = new Map() // 1-based target line -> reason
  const invalidExempts = []
  let totalExempts = 0

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]
    const lineNo = idx + 1
    if (!/@shadcn-exempt\b/i.test(line)) continue

    totalExempts++

    // Must be a standalone next-line comment (`// @shadcn-exempt: ...` or `{/* @shadcn-exempt: ... */}`)
    const standaloneSlash = line.match(/^\s*\/\/\s*@shadcn-exempt\s*:?\s*(.*)$/i)
    const standaloneJsx = line.match(/^\s*\{\/\*\s*@shadcn-exempt\s*:?\s*(.*?)\s*\*\/\}\s*$/i)
    const match = standaloneSlash || standaloneJsx

    if (!match) {
      invalidExempts.push({
        line: lineNo,
        message:
          '`@shadcn-exempt` must be a standalone next-line comment directly above the JSX line (not inline).',
      })
      continue
    }

    const reason = (match[1] ?? '').trim()
    if (reason.length < 10) {
      invalidExempts.push({
        line: lineNo,
        message: `\`@shadcn-exempt\` reason is too short (${reason.length} chars, minimum 10 chars with a specific technical reason).`,
      })
      continue
    }

    if (CLICHE_REASON_REGEX.test(reason)) {
      invalidExempts.push({
        line: lineNo,
        message: `\`@shadcn-exempt\` reason is too vague/cliché ("${reason}"). Avoid: styling, simpler, faster, custom layout, avoid installing, easier.`,
      })
      continue
    }

    // Check that the immediately following line is a JSX opening line
    const nextLine = lines[idx + 1] ?? ''
    if (!/^\s*</.test(nextLine)) {
      invalidExempts.push({
        line: lineNo,
        message:
          '`@shadcn-exempt` applies next-line only (directly above the opening JSX tag, with no blank line or file-level scope).',
      })
      continue
    }

    validByTargetLine.set(lineNo + 1, reason)
  }

  if (totalExempts > MAX_EXEMPTS_PER_FILE) {
    invalidExempts.push({
      line: 1,
      message: `Too many \`@shadcn-exempt\` annotations in one file (${totalExempts}/${MAX_EXEMPTS_PER_FILE} max). Use official ShadCN components.`,
    })
  }

  return { validByTargetLine, invalidExempts }
}

function extractOpeningTags(content) {
  const tags = []
  const regex = /<(div|span|hr|img)\b([^>]*)>/gs
  let match

  while ((match = regex.exec(content)) !== null) {
    const tag = match[1]
    const attrs = match[2] ?? ''
    const startIndex = match.index
    const line = content.slice(0, startIndex).split('\n').length
    const endLine = content.slice(0, startIndex + match[0].length).split('\n').length
    tags.push({ tag, attrs, line, endLine, startIndex, full: match[0] })
  }

  return tags
}

function extractClassName(attrs) {
  // Capture className="..." or className={'...'} or className={`...`} or className={cn(...)}
  const dq = attrs.match(/className\s*=\s*"([^"]*)"/s)
  if (dq) return dq[1]
  const sq = attrs.match(/className\s*=\s*'([^']*)'/s)
  if (sq) return sq[1]
  const expr = attrs.match(/className\s*=\s*\{([\s\S]*?)\}/)
  if (expr) return expr[1]
  return ''
}

function isPureLayoutClass(cls) {
  if (!cls) return true
  const hasLayout = /\b(?:flex|inline-flex|grid|inline-grid|space-[xy]-|gap-)\b/.test(cls)
  const hasVisualChrome =
    /\b(?:rounded-|border(?:-[^\s"']+)?|shadow|bg-card|bg-border|fixed|inset-0|z-50|overflow-hidden|h-px|w-px)\b/.test(
      cls,
    )
  return hasLayout && !hasVisualChrome
}

function analyzeFile(relPath, content) {
  const lines = content.split('\n')
  const { validByTargetLine, invalidExempts } = parseExemptionComments(lines)

  const hasCardImport = /from\s+['"]@\/components\/ui\/card['"]/.test(content)
  const hasSeparatorImport = /from\s+['"]@\/components\/ui\/separator['"]/.test(content)
  const hasAnyUiImport = /from\s+['"]@\/components\/ui\/[^'"]+['"]/.test(content)

  const findings = []
  const tags = extractOpeningTags(content)

  for (const item of tags) {
    // Automatic exemption: external library mount (<div ref={...}>)
    if (item.tag === 'div' && /\bref\s*=\s*\{/.test(item.attrs)) {
      continue
    }

    // Valid next-line @shadcn-exempt skips this element
    if (validByTargetLine.has(item.line)) {
      continue
    }

    const cls = extractClassName(item.attrs)
    if (!cls && item.tag !== 'hr') continue

    // Automatic exemption: pure layout container
    if (item.tag === 'div' && isPureLayoutClass(cls)) {
      continue
    }

    // 1. Manual Card: rounded- + border + (shadow or bg-card) on <div without Card import
    const hasRounded = /\brounded(?:-[^\s"'`]+)?\b/.test(cls)
    const hasBorder = /\bborder\b(?!-0\b|-none\b)/.test(cls)
    const hasShadowOrBgCard = /\b(?:shadow(?:-[^\s"'`]+)?|bg-card)\b/.test(cls)
    if (item.tag === 'div' && !hasCardImport && hasRounded && hasBorder && hasShadowOrBgCard) {
      findings.push({
        line: item.line,
        component: 'card',
        message:
          'Detected manual Card (`<div` with `rounded-*`, `border`, and `shadow`/`bg-card`).',
      })
    }

    // 2. Manual Separator: <hr> OR (h-px or w-px) + bg-border
    const hasHairline = /\b(?:h-px|w-px)\b/.test(cls)
    const hasBgBorder = /\bbg-border\b/.test(cls)
    if (item.tag === 'hr') {
      findings.push({
        line: item.line,
        component: 'separator',
        message: 'Detected raw `<hr>` separator. Use ShadCN `Separator` instead.',
      })
    } else if (!hasSeparatorImport && hasHairline && hasBgBorder) {
      findings.push({
        line: item.line,
        component: 'separator',
        message: 'Detected manual Separator (`h-px`/`w-px` + `bg-border`).',
      })
    }

    // 3. Manual Overlay / Modal: fixed inset-0 OR z-50 on <div
    const hasFixedInset = /\bfixed\b/.test(cls) && /\binset-0\b/.test(cls)
    const hasZ50 = /\bz-50\b/.test(cls)
    if (item.tag === 'div' && (hasFixedInset || hasZ50)) {
      findings.push({
        line: item.line,
        component: 'dialog',
        message:
          'Detected manual overlay/modal (`<div` with `fixed inset-0` or `z-50`). Consider `Dialog`, `Sheet`, `Drawer`, or `Popover`.',
      })
    }

    // 4. Manual Avatar: rounded-full + overflow-hidden + fixed size (size-* or w-* h-*)
    const hasRoundedFull = /\brounded-full\b/.test(cls)
    const hasOverflowHidden = /\boverflow-hidden\b/.test(cls)
    const hasFixedSize =
      /\bsize-(?:\d+|\[[^\]]+\])\b/.test(cls) ||
      (/\bw-(?:\d+|\[[^\]]+\])\b/.test(cls) && /\bh-(?:\d+|\[[^\]]+\])\b/.test(cls))
    if (hasRoundedFull && hasOverflowHidden && hasFixedSize) {
      findings.push({
        line: item.line,
        component: 'avatar',
        message: 'Detected manual Avatar (`rounded-full` + `overflow-hidden` + fixed size).',
      })
    }

    // 5. Manual Progress: rounded-full + style={{ width ... }}
    const hasInlineWidthStyle = /style\s*=\s*\{\s*\{[^}]*\bwidth\s*:/s.test(item.attrs)
    if (item.tag === 'div' && hasRoundedFull && hasInlineWidthStyle) {
      findings.push({
        line: item.line,
        component: 'progress',
        message: 'Detected manual Progress bar (`rounded-full` + `style={{ width }}`).',
      })
    }

    // 6. Manual Badge: <span with rounded-full + (text-xs or text-sm) + px-
    if (
      item.tag === 'span' &&
      hasRoundedFull &&
      /\btext-(?:xs|sm)\b/.test(cls) &&
      /\bpx-/.test(cls)
    ) {
      findings.push({
        line: item.line,
        component: 'badge',
        message:
          'Detected manual Badge (`<span` with `rounded-full`, `text-xs`/`text-sm`, `px-*`).',
      })
    }
  }

  // 7. UI-heavy file with zero @/components/ui/* imports
  const totalJsxTags = (content.match(/<[A-Za-z][A-Za-z0-9.]*\b/g) || []).length
  const isRootShell = path.basename(relPath) === '__root.tsx'
  if (!hasAnyUiImport && !isRootShell && totalJsxTags >= 8 && /\bclassName\s*=/.test(content)) {
    findings.push({
      line: 1,
      component: null,
      message: `UI-heavy file (${totalJsxTags} JSX elements) imports zero components from \`@/components/ui/*\`. Verify you are not hand-rolling ShadCN components.`,
    })
  }

  return { findings, invalidExempts }
}

function main() {
  const raw = fs.readFileSync(0, 'utf8').trim()
  if (!raw) {
    return emit({})
  }
  const input = JSON.parse(raw)
  if (input?.error) {
    return emit({})
  }

  const args = input?.toolCall?.args ?? {}
  const rawPath = args?.Path ?? args?.path
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return emit({})
  }

  const projectRoot = resolveProjectRoot(input)
  const { webRelPrefix } = resolveWebRoot(projectRoot)
  const pmInfo = detectPackageManager(projectRoot)
  const cwdFlag = webRelPrefix ? ` --cwd ${webRelPrefix.replace(/\/$/, '')}` : ''

  const absPath = path.isAbsolute(rawPath)
    ? path.resolve(rawPath)
    : path.resolve(projectRoot, rawPath)
  const relPath = path.relative(projectRoot, absPath).replace(/\\/g, '/')

  const routesPrefix = `${webRelPrefix}src/routes/`
  const componentsPrefix = `${webRelPrefix}src/components/`
  const uiPrefix = `${webRelPrefix}src/components/ui/`

  const isTargetDir =
    (relPath.startsWith(routesPrefix) || relPath.startsWith(componentsPrefix)) &&
    !relPath.startsWith(uiPrefix)
  const isTestFile = /\.(?:test|spec)\.tsx?$/.test(relPath)

  if (!isTargetDir || !relPath.endsWith('.tsx') || isTestFile || !fs.existsSync(absPath)) {
    return emit({})
  }

  const content = fs.readFileSync(absPath, 'utf8')
  const { findings, invalidExempts } = analyzeFile(relPath, content)

  if (findings.length === 0 && invalidExempts.length === 0) {
    return emit({})
  }

  const outLines = [`[ShadCN Post-Build Audit] Findings in ${relPath}:`]

  for (const inv of invalidExempts) {
    outLines.push(`- Line ${inv.line} [INVALID @shadcn-exempt]: ${inv.message}`)
  }

  const suggestedComponents = new Set()
  for (const f of findings) {
    if (f.component) {
      suggestedComponents.add(f.component)
      outLines.push(
        `- Line ${f.line} [Suggest: ${f.component}]: ${f.message} -> \`${pmInfo.runnerDisplay} shadcn docs ${f.component}${cwdFlag}\` && \`${pmInfo.runnerDisplay} shadcn add ${f.component} -y${cwdFlag}\``,
      )
    } else {
      outLines.push(
        `- Line ${f.line} [UI Audit]: ${f.message} -> \`${pmInfo.runnerDisplay} shadcn search @shadcn -q "<query>"${cwdFlag}\``,
      )
    }
  }

  if (suggestedComponents.size > 0) {
    const list = Array.from(suggestedComponents).join(' ')
    outLines.push(
      `Quick command: \`${pmInfo.runnerDisplay} shadcn add ${list} -y${cwdFlag}\` (or add \`// @shadcn-exempt: <specific technical reason >=10 chars>\` directly above the JSX line if genuinely exempt).`,
    )
  }

  emit({ overwriteResult: outLines.join('\n') })
}

try {
  main()
} catch {
  emit({})
}
