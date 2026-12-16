#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n')
}

function deny(reason) {
  emit({ decision: 'deny', reason })
  process.exit(0)
}

function allow() {
  emit({ decision: 'allow' })
  process.exit(0)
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

function extractWrittenText(toolName, args) {
  if (!args || typeof args !== 'object') return ''
  if (toolName === 'write_file') {
    return typeof args.Content === 'string' ? args.Content : ''
  }
  const parts = []
  if (typeof args.Replacement === 'string') {
    parts.push(args.Replacement)
  }
  if (Array.isArray(args.Edits)) {
    for (const edit of args.Edits) {
      if (edit && typeof edit.Replacement === 'string') {
        parts.push(edit.Replacement)
      }
    }
  }
  return parts.join('\n')
}

function findForbiddenLintDisable(text) {
  const regex = /(eslint|oxlint|lint-ui)-disable(?:-(?:next-)?line)?([^\r\n]*)/g
  let match
  while ((match = regex.exec(text)) !== null) {
    const kind = match[1]
    if (kind === 'lint-ui') {
      return `Bypassing UI lint guardrails (${match[0].trim()}) is forbidden. Use official ShadCN components instead of disabling the rule.`
    }
    let rest = match[2] ?? ''
    // Strip closing block comment and `-- reason` suffix
    rest = rest
      .replace(/\*\/.*$/, '')
      .replace(/\s--.*$/, '')
      .trim()
    if (!rest) {
      return `Bare \`${kind}-disable\` without a specific rule name is forbidden because it can bypass ShadCN guardrails.`
    }
    if (/\b(?:no-restricted-syntax|shadcn|lint-ui)\b/i.test(rest)) {
      return `Bypassing lint guardrails (${match[0].trim()}) is forbidden. Use official ShadCN components instead of disabling the rule.`
    }
  }
  return null
}

function hasPriorShadcnResearch(transcriptContent) {
  const researchRegex =
    /\bshadcn(?:@[^\s"']+)?\s+(?:search|list|docs|add)\b|mcp_shadcn|"ServerName"\s*:\s*"shadcn"|shadcn@latest/i
  return researchRegex.test(transcriptContent)
}

function checkRunCommand(input, args) {
  const cmdLine = typeof args?.CommandLine === 'string' ? args.CommandLine : ''
  const uiPathPattern = /(?:apps\/web\/)?src\/components\/ui(?:\/|\b)/
  if (!cmdLine || !uiPathPattern.test(cmdLine)) {
    return allow()
  }

  const projectRoot = resolveProjectRoot(input)
  const { webRelPrefix } = resolveWebRoot(projectRoot)
  const pmInfo = detectPackageManager(projectRoot)
  const cwdFlag = webRelPrefix ? ` --cwd ${webRelPrefix.replace(/\/$/, '')}` : ''

  // Split chained shell commands to inspect each segment independently
  const segments = cmdLine.split(/\s*(?:&&|\|\||;|\n)\s*/)
  for (const seg of segments) {
    if (!uiPathPattern.test(seg)) continue

    const isShadcnAdd = /\bshadcn(?:@[^\s]+)?\s+add\b/i.test(seg)
    const hasRedirectToUi =
      /(?:\d?>|>>)\s*['"]?[^\s'"]*(?:apps\/web\/)?src\/components\/ui(?:\/|\b)/.test(seg)
    const hasTeeToUi = /\btee\b[^|]*(?:apps\/web\/)?src\/components\/ui(?:\/|\b)/.test(seg)
    const hasFileWriteCmdToUi =
      /\b(?:touch|cp|mv|install|ln|dd)\b[^|]*(?:apps\/web\/)?src\/components\/ui(?:\/|\b)/.test(seg)
    const hasCatWriteToUi =
      /\bcat\b[^|]*(?:>|>>)[^|]*(?:apps\/web\/)?src\/components\/ui(?:\/|\b)/.test(seg)
    const hasScriptWriteToUi =
      /\b(?:writeFile|writeFileSync|open\([^)]*['"][wa])[^]*(?:apps\/web\/)?src\/components\/ui/i.test(
        seg,
      )

    if (
      hasRedirectToUi ||
      hasTeeToUi ||
      hasCatWriteToUi ||
      hasScriptWriteToUi ||
      (hasFileWriteCmdToUi && !isShadcnAdd)
    ) {
      return deny(
        `Creating or writing files in ${webRelPrefix}src/components/ui/ via shell command is forbidden. Use \`${pmInfo.runnerDisplay} shadcn add <component> -y${cwdFlag}\`.`,
      )
    }
  }

  return allow()
}

function checkWriteOrEdit(input, toolName, args) {
  const rawPath = args?.Path ?? args?.path
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return allow()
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

  const inRoutes = relPath.startsWith(routesPrefix)
  const inComponents = relPath.startsWith(componentsPrefix)
  if (!inRoutes && !inComponents) {
    return allow()
  }

  const inUiDir = relPath.startsWith(uiPrefix)
  const isTestFile = /\.(?:test|spec)\.tsx?$/.test(relPath)
  const writtenText = extractWrittenText(toolName, args)

  // (a) Lock new files in apps/web/src/components/ui/
  if (inUiDir && !fs.existsSync(absPath)) {
    return deny(
      `Manually creating new files in ${uiPrefix} is forbidden. Install registry primitives with \`${pmInfo.runnerDisplay} shadcn add <component> -y${cwdFlag}\` or place feature wrappers in ${componentsPrefix}.`,
    )
  }

  // (b) Block eslint-disable, oxlint-disable, and lint-ui-disable bypasses
  const lintBypassReason = findForbiddenLintDisable(writtenText)
  if (lintBypassReason) {
    return deny(lintBypassReason)
  }

  // (c) Block Radix `asChild` in .tsx files under routes/ or components/
  if (relPath.endsWith('.tsx') && /\basChild\b/.test(writtenText)) {
    return deny(
      `The Radix \`asChild\` prop is forbidden. This project uses \`@base-ui/react\` (\`style: "base-lyra"\`). Run \`${pmInfo.runnerDisplay} shadcn docs <component>${cwdFlag}\` to check the \`render\` prop API.`,
    )
  }

  // Existing files in ui/ are allowed for customization once (b) & (c) pass
  if (inUiDir) {
    return allow()
  }

  // (d) Stateful Research-First Gate for .tsx files in routes/ or components/ (excluding ui/ and test files)
  if (
    relPath.endsWith('.tsx') &&
    !isTestFile &&
    typeof input?.transcriptPath === 'string' &&
    input.transcriptPath.trim()
  ) {
    const transcriptPath = input.transcriptPath.trim()
    if (fs.existsSync(transcriptPath)) {
      const transcriptContent = fs.readFileSync(transcriptPath, 'utf8')
      if (!hasPriorShadcnResearch(transcriptContent)) {
        return deny(
          `Research-First Gate: Before writing or editing UI \`.tsx\` files, research ShadCN components first with \`${pmInfo.runnerDisplay} shadcn search @shadcn -q "<query>"${cwdFlag}\` or \`${pmInfo.runnerDisplay} shadcn docs <component>${cwdFlag}\` (or use the \`shadcn\` MCP server).`,
        )
      }
    }
  }

  return allow()
}

function main() {
  const raw = fs.readFileSync(0, 'utf8').trim()
  if (!raw) {
    return allow()
  }
  const input = JSON.parse(raw)
  const toolCall = input?.toolCall
  const toolName = toolCall?.name
  const args = toolCall?.args ?? {}

  if (toolName === 'run_command') {
    return checkRunCommand(input, args)
  }

  if (toolName === 'write_file' || toolName === 'edit_file') {
    return checkWriteOrEdit(input, toolName, args)
  }

  return allow()
}

try {
  main()
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err)
  emit({
    decision: 'deny',
    reason: `ShadCN hook internal error (fail-closed): ${msg}`,
  })
  process.exit(0)
}
