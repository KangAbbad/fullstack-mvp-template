#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const CLICHE_REASON_REGEX =
  /\b(?:styling|simpler|faster|custom\s+layout|avoid\s+installing|easier)\b/i
const ZONA_1_REGEX =
  /<(?:button|input|select|textarea|table|dialog)\b|\basChild\b|\banimate-pulse\b|<(?:div|span)\b[^>]*(?:\bonClick\s*=|\brole\s*=)/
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

function readRootPackageJson(projectRoot) {
  const pkgPath = path.join(projectRoot, 'package.json')
  if (!fs.existsSync(pkgPath)) return null
  try {
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  } catch {
    return null
  }
}

function detectPackageManager(projectRoot, pkg) {
  if (typeof pkg?.packageManager === 'string') {
    const name = pkg.packageManager.split('@')[0].trim().toLowerCase()
    if (name === 'bun' || name === 'pnpm' || name === 'npm') {
      return name
    }
  }
  if (
    fs.existsSync(path.join(projectRoot, 'bun.lock')) ||
    fs.existsSync(path.join(projectRoot, 'bun.lockb'))
  ) {
    return 'bun'
  }
  if (fs.existsSync(path.join(projectRoot, 'pnpm-lock.yaml'))) {
    return 'pnpm'
  }
  if (fs.existsSync(path.join(projectRoot, 'package-lock.json'))) {
    return 'npm'
  }
  return 'bun'
}

function getModifiedAndUntrackedTsxFiles(projectRoot, webRelPrefix) {
  const files = new Set()

  try {
    const porcelain = execFileSync('git', ['status', '--porcelain', '-uall'], {
      cwd: projectRoot,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    for (const rawLine of porcelain.split('\n')) {
      if (!rawLine || rawLine.length < 4) continue
      const status = rawLine.slice(0, 2)
      if (status.includes('D')) continue
      let filePart = rawLine.slice(3).trim()
      if (filePart.includes(' -> ')) {
        filePart = filePart.split(' -> ').pop().trim()
      }
      filePart = filePart.replace(/^"|"$/g, '')
      if (filePart) files.add(filePart)
    }
  } catch {
    // ignore if not a git repo
  }

  try {
    const diffOut = execFileSync('git', ['diff', '--name-only'], {
      cwd: projectRoot,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    for (const line of diffOut.split('\n')) {
      const f = line.trim()
      if (f) files.add(f)
    }
  } catch {
    // ignore
  }

  const routesPrefix = `${webRelPrefix}src/routes/`
  const componentsPrefix = `${webRelPrefix}src/components/`
  const uiPrefix = `${webRelPrefix}src/components/ui/`

  return Array.from(files).filter((relPath) => {
    const normalized = relPath.replace(/\\/g, '/')
    return (
      normalized.endsWith('.tsx') &&
      !/\.(?:test|spec)\.tsx$/.test(normalized) &&
      (normalized.startsWith(routesPrefix) || normalized.startsWith(componentsPrefix)) &&
      !normalized.startsWith(uiPrefix)
    )
  })
}

function scanExemptionsInFile(projectRoot, relPath) {
  const absPath = path.join(projectRoot, relPath)
  if (!fs.existsSync(absPath)) return []

  const content = fs.readFileSync(absPath, 'utf8')
  const lines = content.split('\n')
  const errors = []
  let totalExempts = 0

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]
    const lineNo = idx + 1
    if (!/@shadcn-exempt\b/i.test(line)) continue

    totalExempts++

    const standaloneSlash = line.match(/^\s*\/\/\s*@shadcn-exempt\s*:?\s*(.*)$/i)
    const standaloneJsx = line.match(/^\s*\{\/\*\s*@shadcn-exempt\s*:?\s*(.*?)\s*\*\/\}\s*$/i)
    const match = standaloneSlash || standaloneJsx

    if (!match) {
      errors.push(
        `${relPath}:${lineNo} — \`@shadcn-exempt\` must be a standalone next-line comment.`,
      )
      continue
    }

    const reason = (match[1] ?? '').trim()
    if (reason.length < 10) {
      errors.push(
        `${relPath}:${lineNo} — \`@shadcn-exempt\` reason is too short (${reason.length} < 10 chars).`,
      )
    } else if (CLICHE_REASON_REGEX.test(reason)) {
      errors.push(`${relPath}:${lineNo} — \`@shadcn-exempt\` reason is vague/cliché ("${reason}").`)
    }

    // Check next line (and multiline opening tag) for Zona 1 forbidden tags/patterns
    const nextChunk = lines.slice(idx + 1, idx + 5).join(' ')
    const openingTagChunk = nextChunk.includes('>')
      ? nextChunk.slice(0, nextChunk.indexOf('>') + 1)
      : (lines[idx + 1] ?? '')
    if (ZONA_1_REGEX.test(lines[idx + 1] ?? '') || ZONA_1_REGEX.test(openingTagChunk)) {
      errors.push(
        `${relPath}:${lineNo} — \`@shadcn-exempt\` cannot bypass Zona 1 (\`<button\`, \`<input\`, \`<select\`, \`<textarea\`, \`<table\`, \`<dialog\`, \`asChild\`, \`animate-pulse\`, or interactive \`<div\`/\`<span\` with \`onClick\`/\`role\`).`,
      )
    }
  }

  if (totalExempts > MAX_EXEMPTS_PER_FILE) {
    errors.push(
      `${relPath} — too many \`@shadcn-exempt\` annotations (${totalExempts}/${MAX_EXEMPTS_PER_FILE}).`,
    )
  }

  return errors
}

function runPackageScript(projectRoot, pm, scriptName) {
  try {
    execFileSync(pm, ['run', scriptName], {
      cwd: projectRoot,
      encoding: 'utf8',
      timeout: 45000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { ok: true, output: '' }
  } catch (err) {
    const stdout = typeof err?.stdout === 'string' ? err.stdout : ''
    const stderr = typeof err?.stderr === 'string' ? err.stderr : ''
    const combined = `${stdout}\n${stderr}`.trim()
    const truncated =
      combined.length > 2500 ? combined.slice(0, 2500) + '\n... (truncated)' : combined
    return { ok: false, output: truncated || (err instanceof Error ? err.message : String(err)) }
  }
}

function main() {
  const raw = fs.readFileSync(0, 'utf8').trim()
  const input = raw ? JSON.parse(raw) : {}

  // Prevent infinite loop when Stop hook already forced continuation
  if (input?.continuationActive === true) {
    return emit({})
  }

  // Respect explicit user cancellation
  if (input?.terminationReason === 'USER_CANCELED') {
    return emit({})
  }

  const projectRoot = resolveProjectRoot(input)
  const { webRelPrefix } = resolveWebRoot(projectRoot)
  const pkg = readRootPackageJson(projectRoot)
  const pm = detectPackageManager(projectRoot, pkg)
  const problems = []

  // 1. Run `<pm> run lint`
  const lintRes = runPackageScript(projectRoot, pm, 'lint')
  if (!lintRes.ok) {
    problems.push(`Lint failed (\`${pm} run lint\`):\n${lintRes.output}`)
  }

  // 2. Run `<pm> run lint:ui` if defined in root package.json
  if (pkg?.scripts && typeof pkg.scripts['lint:ui'] === 'string') {
    const lintUiRes = runPackageScript(projectRoot, pm, 'lint:ui')
    if (!lintUiRes.ok) {
      problems.push(`UI lint failed (\`${pm} run lint:ui\`):\n${lintUiRes.output}`)
    }
  }

  // 3. Scan modified/untracked .tsx files for invalid @shadcn-exempt and Zona 1 bypasses
  const tsxFiles = getModifiedAndUntrackedTsxFiles(projectRoot, webRelPrefix)
  const exemptErrors = []
  for (const relPath of tsxFiles) {
    exemptErrors.push(...scanExemptionsInFile(projectRoot, relPath))
  }
  if (exemptErrors.length > 0) {
    problems.push(
      `Invalid \`@shadcn-exempt\` or Zona 1 bypass found:\n${exemptErrors.map((e) => `- ${e}`).join('\n')}`,
    )
  }

  if (problems.length > 0) {
    return emit({
      decision: 'continue',
      reason: `[ShadCN Stop Gate] Fix the following issues before finishing:\n\n${problems.join('\n\n')}`,
    })
  }

  return emit({})
}

try {
  main()
} catch {
  emit({})
}
