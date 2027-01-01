#!/usr/bin/env node
/**
 * Captures full-page screenshots for all public, onboarding, protected, and 404 routes in
 * `apps/web` (plus dark mode on `/`), using isolated Playwright `/api/*` network mocks so protected
 * routes render cleanly in any development session without adding auth bypasses to app code.
 *
 * Usage:
 *   node scripts/capture-ui.mjs [--url http://localhost:3760] [--out .ui-captures] [--port 3765]
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ORG_ID = '10000000-0000-4000-8000-000000000001'
const OWNER_ID = '10000000-0000-4000-8000-000000000002'
const ADMIN_ID = '10000000-0000-4000-8000-000000000003'
const VIEWER_ID = '10000000-0000-4000-8000-000000000004'

export function parseCaptureArgs(argv = []) {
  let url = null
  let outDir = '.ui-captures'
  let port = null
  let help = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      help = true
    } else if (arg === '--url' && argv[i + 1]) {
      url = argv[++i]
    } else if (arg.startsWith('--url=')) {
      url = arg.slice('--url='.length)
    } else if (arg === '--out' && argv[i + 1]) {
      outDir = argv[++i]
    } else if (arg.startsWith('--out=')) {
      outDir = arg.slice('--out='.length)
    } else if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[++i])
    } else if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length))
    } else {
      throw new Error(
        `Unknown option "${arg}". Usage: node scripts/capture-ui.mjs [--url <url>] [--out <dir>] [--port <port>]`,
      )
    }
  }

  if (port !== null && (!Number.isInteger(port) || port <= 0 || port > 65535)) {
    throw new Error(`Invalid --port value: ${port}`)
  }

  return { url, outDir, port, help }
}

/**
 * Discovers static public, onboarding, and protected routes from TanStack Router's generated `routeTree.gen.ts`.
 */
export function discoverRoutesFromRouteTree(routeTreeSource) {
  const idBlockMatch = routeTreeSource.match(/export interface FileRoutesById\s*\{([\s\S]*?)\n\}/)
  if (!idBlockMatch) {
    return {
      publicRoutes: ['/login', '/signup', '/forgot-password', '/reset-password'],
      protectedRoutes: ['/', '/profile', '/settings/users', '/settings/audit-logs'],
      onboardingRoutes: ['/onboarding'],
    }
  }

  const publicRoutes = []
  const protectedRoutes = []
  const onboardingRoutes = []
  const entryRegex = /^\s*'([^']+)':\s*typeof\s+/gm
  let match

  while ((match = entryRegex.exec(idBlockMatch[1])) !== null) {
    const routeId = match[1]
    if (routeId === '__root__' || routeId === '/_app') continue
    if (routeId === '/onboarding') {
      onboardingRoutes.push(routeId)
      continue
    }
    if (routeId.startsWith('/api/') || routeId === '/api' || routeId.includes('$')) continue

    if (routeId.startsWith('/_app/')) {
      const cleanPath = routeId.slice('/_app'.length) || '/'
      if (!protectedRoutes.includes(cleanPath)) protectedRoutes.push(cleanPath)
    } else if (!publicRoutes.includes(routeId)) {
      publicRoutes.push(routeId)
    }
  }

  protectedRoutes.sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)))
  publicRoutes.sort((a, b) => a.localeCompare(b))

  return { publicRoutes, protectedRoutes, onboardingRoutes }
}

export function routeToFilename(routePath, suffix = '') {
  const slug =
    routePath === '/' ? 'index' : routePath.replace(/^\//, '').replace(/[^a-zA-Z0-9]+/g, '-')
  return `${slug}${suffix}.png`
}

function buildMockPayloads() {
  return {
    session: {
      authenticated: true,
      email: 'owner@demo.local',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      organizationId: ORG_ID,
      oauthGoogleEnabled: false,
    },
    me: {
      user: {
        id: OWNER_ID,
        email: 'owner@demo.local',
        fullName: 'Owner Demo',
        avatarPreset: 'preset-01',
        hasCustomAvatar: false,
        avatarUrl: '/avatars/preset-01.webp',
      },
      memberships: [
        {
          organizationId: ORG_ID,
          organizationName: 'Demo Workspace',
          role: 'owner',
        },
      ],
      activeOrganizationId: ORG_ID,
    },
    members: {
      items: [
        {
          id: '20000000-0000-4000-8000-000000000001',
          organizationId: ORG_ID,
          userId: OWNER_ID,
          email: 'owner@demo.local',
          fullName: 'Owner Demo',
          role: 'owner',
          avatarPreset: 'preset-01',
          hasCustomAvatar: false,
          avatarUrl: '/avatars/preset-01.webp',
        },
        {
          id: '20000000-0000-4000-8000-000000000002',
          organizationId: ORG_ID,
          userId: ADMIN_ID,
          email: 'admin@demo.local',
          fullName: 'Admin Demo',
          role: 'admin',
          avatarPreset: 'preset-04',
          hasCustomAvatar: false,
          avatarUrl: '/avatars/preset-04.webp',
        },
        {
          id: '20000000-0000-4000-8000-000000000003',
          organizationId: ORG_ID,
          userId: VIEWER_ID,
          email: 'viewer@demo.local',
          fullName: 'Viewer Demo',
          role: 'viewer',
          avatarPreset: 'preset-07',
          hasCustomAvatar: false,
          avatarUrl: '/avatars/preset-07.webp',
        },
      ],
    },
    auditLogs: {
      items: [
        {
          id: '30000000-0000-4000-8000-000000000001',
          organizationId: ORG_ID,
          actorUserId: OWNER_ID,
          actorEmail: 'owner@demo.local',
          actorFullName: 'Owner Demo',
          action: 'create',
          entityType: 'member',
          entityId: '20000000-0000-4000-8000-000000000002',
          beforeData: null,
          afterData: { email: 'admin@demo.local', role: 'admin' },
          metadata: { source: 'web' },
          createdAt: '2026-12-16T08:15:00.000Z',
        },
        {
          id: '30000000-0000-4000-8000-000000000002',
          organizationId: ORG_ID,
          actorUserId: OWNER_ID,
          actorEmail: 'owner@demo.local',
          actorFullName: 'Owner Demo',
          action: 'update',
          entityType: 'user_profile',
          entityId: OWNER_ID,
          beforeData: { fullName: 'Owner' },
          afterData: { fullName: 'Owner Demo' },
          metadata: null,
          createdAt: '2026-12-15T14:30:00.000Z',
        },
      ],
      limit: 20,
      offset: 0,
      total: 2,
    },
  }
}

async function findAvailablePort(preferredPort = null) {
  if (preferredPort) return preferredPort
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const freePort = typeof addr === 'object' && addr ? addr.port : 3765
      server.close(() => resolvePort(freePort))
    })
  })
}

async function waitForServer(baseUrl, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/login`)
      if (res.ok) return
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Timed out waiting for Vite dev server at ${baseUrl}`)
}

async function startTempWebServer(rootDir, port) {
  const webDir = join(rootDir, 'apps', 'web')
  const localVite = join(webDir, 'node_modules', '.bin', 'vite')
  const rootVite = join(rootDir, 'node_modules', '.bin', 'vite')
  const viteBin = existsSync(localVite) ? localVite : existsSync(rootVite) ? rootVite : 'vite'

  const child = spawn(viteBin, ['dev', '--port', String(port), '--strictPort'], {
    cwd: webDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1' },
  })

  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })

  const baseUrl = `http://localhost:${port}`
  try {
    await waitForServer(baseUrl)
  } catch (err) {
    child.kill('SIGTERM')
    throw new Error(`${err.message}${stderr ? `\n${stderr}` : ''}`)
  }

  return {
    baseUrl,
    stop: () =>
      new Promise((resolveStop) => {
        if (child.exitCode !== null) return resolveStop()
        child.once('exit', () => resolveStop())
        child.kill('SIGTERM')
        setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL')
          resolveStop()
        }, 2000)
      }),
  }
}

async function launchCaptureBrowser(playwright) {
  try {
    return await playwright.chromium.launch()
  } catch {
    try {
      return await playwright.chromium.launch({ channel: 'chrome' })
    } catch (err) {
      throw new Error(
        `Could not launch Chromium/Chrome for UI capture. Run "bunx playwright install chromium" once and retry.\n${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }
}

async function loadPlaywright(rootDir) {
  const candidate = join(rootDir, 'node_modules', '@playwright', 'test', 'index.mjs')
  if (existsSync(candidate)) {
    return import(pathToFileURL(candidate).href)
  }
  return import('@playwright/test')
}

export async function runUiCapture({
  rootDir = process.cwd(),
  url = null,
  outDir = '.ui-captures',
  port = null,
} = {}) {
  const resolvedOutDir = resolve(rootDir, outDir)
  mkdirSync(resolvedOutDir, { recursive: true })

  const routeTreePath = join(rootDir, 'apps', 'web', 'src', 'routeTree.gen.ts')
  const routeTreeSource = existsSync(routeTreePath) ? readFileSync(routeTreePath, 'utf8') : ''
  const { publicRoutes, protectedRoutes, onboardingRoutes } =
    discoverRoutesFromRouteTree(routeTreeSource)

  let serverHandle = null
  let baseUrl = url ? url.replace(/\/+$/, '') : null
  if (!baseUrl) {
    const targetPort = await findAvailablePort(port)
    serverHandle = await startTempWebServer(rootDir, targetPort)
    baseUrl = serverHandle.baseUrl
  }

  const playwright = await loadPlaywright(rootDir)
  const browser = await launchCaptureBrowser(playwright)
  const captured = []

  try {
    // 1. Public routes & 404 (unauthenticated)
    const publicContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const publicPage = await publicContext.newPage()
    for (const routePath of [...publicRoutes, '/not-found-preview']) {
      await publicPage.goto(`${baseUrl}${routePath}`, { waitUntil: 'load' })
      await publicPage.locator('h1, main').first().waitFor({ timeout: 10_000 })
      await publicPage.evaluate(() => document.fonts.ready)
      await publicPage.waitForTimeout(450)
      const fileName =
        routePath === '/not-found-preview' ? 'not-found.png' : routeToFilename(routePath)
      const dest = join(resolvedOutDir, fileName)
      await publicPage.screenshot({ path: dest, fullPage: true })
      captured.push({ route: routePath, file: dest, theme: 'light' })
      console.log(`Captured ${fileName} <- ${publicPage.url()}`)
    }
    // Also capture 404 in dark mode to verify obsidian dashed-wave theme parity
    await publicPage.evaluate(() => {
      window.localStorage.setItem('starter-app:theme', 'dark')
    })
    await publicPage.goto(`${baseUrl}/not-found-preview`, { waitUntil: 'load' })
    await publicPage.locator('h1, main').first().waitFor({ timeout: 10_000 })
    await publicPage.evaluate(() => document.fonts.ready)
    await publicPage.waitForTimeout(450)
    const darkNotFoundDest = join(resolvedOutDir, 'not-found-dark.png')
    await publicPage.screenshot({ path: darkNotFoundDest, fullPage: true })
    captured.push({ route: '/not-found-preview', file: darkNotFoundDest, theme: 'dark' })
    console.log(`Captured not-found-dark.png <- ${publicPage.url()} (dark)`)
    await publicContext.close()

    // 2. Onboarding routes (authenticated session without an organization)
    const mocks = buildMockPayloads()
    const onboardingContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await onboardingContext.route(
      (reqUrl) => reqUrl.pathname.startsWith('/api/'),
      async (route) => {
        const pathname = new URL(route.request().url()).pathname
        let body = { items: [], total: 0, limit: 20, offset: 0 }
        if (pathname === '/api/auth/session') body = { ...mocks.session, organizationId: null }
        else if (pathname === '/api/me') {
          body = { user: mocks.me.user, memberships: [], activeOrganizationId: null }
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(body),
        })
      },
    )
    const onboardingPage = await onboardingContext.newPage()
    for (const routePath of onboardingRoutes) {
      await onboardingPage.goto(`${baseUrl}${routePath}`, { waitUntil: 'load' })
      await onboardingPage.locator('main h1').first().waitFor({ timeout: 15_000 })
      await onboardingPage.evaluate(() => document.fonts.ready)
      await onboardingPage.waitForTimeout(450)
      const fileName = routeToFilename(routePath)
      const dest = join(resolvedOutDir, fileName)
      await onboardingPage.screenshot({ path: dest, fullPage: true })
      captured.push({ route: routePath, file: dest, theme: 'light' })
      console.log(`Captured ${fileName} <- ${onboardingPage.url()}`)
    }
    await onboardingContext.close()

    // 3. Protected routes (isolated Playwright /api/* mock, zero app auth bypass)
    const authContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await authContext.route(
      (reqUrl) => reqUrl.pathname.startsWith('/api/'),
      async (route) => {
        const pathname = new URL(route.request().url()).pathname
        if (pathname === '/api/auth/session') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(mocks.session),
          })
        }
        if (pathname === '/api/me') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(mocks.me),
          })
        }
        if (pathname === `/api/organizations/${ORG_ID}/members`) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(mocks.members),
          })
        }
        if (pathname === `/api/organizations/${ORG_ID}/audit-logs`) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(mocks.auditLogs),
          })
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }),
        })
      },
    )

    const authPage = await authContext.newPage()
    for (const routePath of protectedRoutes) {
      await authPage.goto(`${baseUrl}${routePath}`, { waitUntil: 'load' })
      await authPage.locator('main h1').first().waitFor({ timeout: 15_000 })
      await authPage.evaluate(() => document.fonts.ready)
      await authPage.waitForTimeout(550)
      const fileName = routeToFilename(routePath)
      const dest = join(resolvedOutDir, fileName)
      await authPage.screenshot({ path: dest, fullPage: true })
      captured.push({ route: routePath, file: dest, theme: 'light' })
      console.log(`Captured ${fileName} <- ${authPage.url()}`)
    }

    // 4. Dark mode capture on `/`
    if (protectedRoutes.includes('/')) {
      await authPage.evaluate(() => {
        window.localStorage.setItem('starter-app:theme', 'dark')
      })
      await authPage.goto(`${baseUrl}/`, { waitUntil: 'load' })
      await authPage.locator('main h1').first().waitFor({ timeout: 15_000 })
      await authPage.evaluate(() => document.fonts.ready)
      await authPage.waitForTimeout(550)
      const fileName = routeToFilename('/', '-dark')
      const dest = join(resolvedOutDir, fileName)
      await authPage.screenshot({ path: dest, fullPage: true })
      captured.push({ route: '/', file: dest, theme: 'dark' })
      console.log(`Captured ${fileName} <- ${authPage.url()} (dark)`)
    }

    await authContext.close()
    return { outDir: resolvedOutDir, captured }
  } finally {
    await browser.close()
    if (serverHandle) await serverHandle.stop()
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isDirectRun) {
  try {
    const args = parseCaptureArgs(process.argv.slice(2))
    if (args.help) {
      console.log(
        [
          'Usage: node scripts/capture-ui.mjs [--url <url>] [--out <dir>] [--port <port>]',
          '',
          'Captures full-page screenshots for all public, onboarding, protected, 404, and dark-mode routes.',
          'Protected routes use isolated Playwright /api/* mocks (no app auth bypass).',
        ].join('\n'),
      )
      process.exit(0)
    }
    const result = await runUiCapture({
      rootDir: process.cwd(),
      url: args.url,
      outDir: args.outDir,
      port: args.port,
    })
    console.log(`\nDone: ${result.captured.length} screenshots saved in ${result.outDir}`)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
