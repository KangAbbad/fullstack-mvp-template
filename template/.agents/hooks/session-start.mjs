#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const CACHE_PATH = path.join(__dirname, '.shadcn-registry-cache.json')
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

function readStdin() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim()
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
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
    return { pm, runnerCmd: 'pnpm', runnerPrefixArgs: ['dlx'], runnerDisplay: 'pnpm dlx' }
  }
  if (pm === 'npm') {
    return { pm, runnerCmd: 'npx', runnerPrefixArgs: [], runnerDisplay: 'npx' }
  }
  return { pm: 'bun', runnerCmd: 'bunx', runnerPrefixArgs: [], runnerDisplay: 'bunx' }
}

function runJsonCommand(cmd, args, cwd, timeoutMs = 8000) {
  try {
    const out = execFileSync(cmd, args, {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return JSON.parse(out)
  } catch {
    return null
  }
}

function listInstalledUiComponents(webRoot, infoData) {
  const names = new Set()
  if (Array.isArray(infoData?.components)) {
    for (const c of infoData.components) {
      if (typeof c === 'string' && c.trim()) names.add(c.trim())
    }
  }
  const uiDir = path.join(webRoot, 'src', 'components', 'ui')
  if (fs.existsSync(uiDir)) {
    try {
      for (const entry of fs.readdirSync(uiDir)) {
        if (
          (entry.endsWith('.tsx') || entry.endsWith('.ts')) &&
          !/\.(?:test|spec)\.tsx?$/.test(entry)
        ) {
          names.add(entry.replace(/\.tsx?$/, ''))
        }
      }
    } catch {
      // ignore fs read errors
    }
  }
  return Array.from(names).sort()
}

function readComponentsJsonFallback(webRoot) {
  try {
    const raw = fs.readFileSync(path.join(webRoot, 'components.json'), 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function loadOrRefreshRegistryCache(webRoot, pmInfo) {
  let cached = null
  if (fs.existsSync(CACHE_PATH)) {
    try {
      cached = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'))
    } catch {
      cached = null
    }
  }

  const now = Date.now()
  const isFresh =
    cached &&
    typeof cached.timestamp === 'number' &&
    now - cached.timestamp < CACHE_TTL_MS &&
    Array.isArray(cached.ui) &&
    cached.ui.length > 0

  if (isFresh) {
    return { ...cached, source: 'cache' }
  }

  const uiRes = runJsonCommand(
    pmInfo.runnerCmd,
    [
      ...pmInfo.runnerPrefixArgs,
      'shadcn',
      'list',
      '@shadcn',
      '--type',
      'ui',
      '--limit',
      '100',
      '--json',
    ],
    webRoot,
    9000,
  )
  const blockRes = runJsonCommand(
    pmInfo.runnerCmd,
    [
      ...pmInfo.runnerPrefixArgs,
      'shadcn',
      'list',
      '@shadcn',
      '--type',
      'block',
      '--limit',
      '100',
      '--json',
    ],
    webRoot,
    6000,
  )

  const uiNames = Array.isArray(uiRes?.items)
    ? uiRes.items
        .map((item) => item?.name)
        .filter(Boolean)
        .sort()
    : null
  const blockNames = Array.isArray(blockRes?.items)
    ? blockRes.items
        .map((item) => item?.name)
        .filter(Boolean)
        .sort()
    : null

  if (uiNames && uiNames.length > 0) {
    const nextCache = {
      updatedAt: new Date(now).toISOString(),
      timestamp: now,
      ui: uiNames,
      blocks: blockNames ?? (Array.isArray(cached?.blocks) ? cached.blocks : []),
    }
    try {
      fs.writeFileSync(CACHE_PATH, JSON.stringify(nextCache, null, 2) + '\n', 'utf8')
    } catch {
      // ignore cache write failure
    }
    return { ...nextCache, source: 'live' }
  }

  // Graceful offline fallback
  if (cached && Array.isArray(cached.ui) && cached.ui.length > 0) {
    return { ...cached, source: 'stale-cache' }
  }

  return {
    updatedAt: null,
    timestamp: 0,
    ui: [],
    blocks: [],
    source: 'offline',
  }
}

function main() {
  const input = readStdin()
  const projectRoot = resolveProjectRoot(input)
  const { webRoot, webRelPrefix } = resolveWebRoot(projectRoot)
  const pmInfo = detectPackageManager(projectRoot)
  const cwdFlag = webRelPrefix ? ` --cwd ${webRelPrefix.replace(/\/$/, '')}` : ''

  const infoData = runJsonCommand(
    pmInfo.runnerCmd,
    [...pmInfo.runnerPrefixArgs, 'shadcn', 'info', '--json'],
    webRoot,
    8000,
  )
  const fallbackConfig = infoData ? null : readComponentsJsonFallback(webRoot)

  const style = infoData?.config?.style ?? fallbackConfig?.style ?? 'base-lyra'
  const basePrimitives =
    infoData?.config?.base === 'base' || String(style).startsWith('base-')
      ? '@base-ui/react (NOT Radix UI — never use `asChild`, use `render` prop)'
      : 'shadcn/ui'
  const rtl = infoData?.config?.rtl ?? fallbackConfig?.rtl ?? false
  const iconLibrary = infoData?.config?.iconLibrary ?? fallbackConfig?.iconLibrary ?? 'lucide'
  const tailwindVersion = infoData?.project?.tailwindVersion ?? 'v4'

  const installed = listInstalledUiComponents(webRoot, infoData)
  const registry = loadOrRefreshRegistryCache(webRoot, pmInfo)

  const lines = [
    '[ShadCN Session Context]',
    `Config: style=${style} | primitives=${basePrimitives} | rtl=${rtl} | icons=${iconLibrary} | tailwind=${tailwindVersion} | pm=${pmInfo.pm}`,
    `Installed in ${webRelPrefix}src/components/ui/ (${installed.length}): ${installed.length > 0 ? installed.join(', ') : '(none)'}`,
  ]

  if (registry.ui.length > 0) {
    lines.push(
      `Available @shadcn UI components (${registry.ui.length}, ${registry.source}): ${registry.ui.join(', ')}`,
    )
  } else {
    lines.push(
      `Available @shadcn UI components: (registry offline — run \`${pmInfo.runnerDisplay} shadcn search @shadcn -q "<query>"${cwdFlag}\` when online)`,
    )
  }

  if (registry.blocks.length > 0) {
    lines.push(
      `Available @shadcn blocks (${registry.blocks.length}): ${registry.blocks.join(', ')}`,
    )
  }

  lines.push(
    'Canonical workflow (on-demand install ONLY, NEVER pre-install all components):',
    `1. Research: \`${pmInfo.runnerDisplay} shadcn search @shadcn -q "<query>"${cwdFlag}\` (or \`shadcn\` MCP)`,
    `2. Verify API: \`${pmInfo.runnerDisplay} shadcn docs <component>${cwdFlag}\` (Base UI uses \`render\` prop, never \`asChild\`)`,
    `3. Install on demand: \`${pmInfo.runnerDisplay} shadcn add <component> -y${cwdFlag}\` (NEVER manually create files in \`${webRelPrefix}src/components/ui/\`)`,
  )

  const output = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: lines.join('\n'),
        },
      },
    ],
  }

  process.stdout.write(JSON.stringify(output) + '\n')
}

try {
  main()
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err)
  process.stdout.write(
    JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: `[ShadCN Session Context] Fallback active (${msg}). Use style=base-lyra (@base-ui/react, rtl: false, lucide). Canonical workflow: shadcn search -> shadcn docs -> shadcn add -y --cwd apps/web.`,
          },
        },
      ],
    }) + '\n',
  )
}
