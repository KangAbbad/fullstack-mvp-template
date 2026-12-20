import type { MeResponseDTO } from '@starter/shared/auth'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionExpiredError } from '@/lib/me'

const { restoreSessionMock } = vi.hoisted(() => ({ restoreSessionMock: vi.fn() }))

vi.mock('@/lib/auth-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth-client')>()
  return { ...actual, restoreSession: restoreSessionMock }
})

import { Route } from './onboarding'

const session = {
  email: 'sari@example.com',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
  organizationId: null,
}

const emptyMe: MeResponseDTO = {
  user: {
    id: '10000000-0000-4000-8000-000000000002',
    email: 'sari@example.com',
    fullName: 'Sari Wulandari',
    avatarPreset: 'preset-01',
    hasCustomAvatar: false,
    avatarUrl: '/avatars/preset-01.webp',
  },
  memberships: [],
  activeOrganizationId: null,
}

const ownerMe: MeResponseDTO = {
  ...emptyMe,
  memberships: [
    {
      organizationId: '10000000-0000-4000-8000-000000000001',
      organizationName: 'Studio Nusantara',
      role: 'owner',
    },
  ],
  activeOrganizationId: '10000000-0000-4000-8000-000000000001',
}

type BeforeLoad = (ctx: { context: { queryClient: QueryClient } }) => Promise<unknown>
const beforeLoad = Route.options.beforeLoad as BeforeLoad

function setup(ensure?: () => Promise<MeResponseDTO>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (ensure) vi.spyOn(queryClient, 'ensureQueryData').mockImplementation(ensure as never)
  return queryClient
}

describe('/onboarding route', () => {
  afterEach(() => vi.clearAllMocks())

  it('is client-only and noindex', () => {
    expect(Route.options.ssr).toBe(false)
    const head = (Route.options.head as () => { meta: unknown[] })()
    expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow' })
  })

  it('redirects unauthenticated users to /login?redirect=/onboarding', async () => {
    restoreSessionMock.mockResolvedValueOnce({ session: null, expired: false })
    await expect(beforeLoad({ context: { queryClient: setup() } })).rejects.toMatchObject({
      options: { to: '/login', search: { redirect: '/onboarding' }, replace: true },
    })
  })

  it('redirects expired sessions with reason', async () => {
    restoreSessionMock.mockResolvedValueOnce({ session, expired: true })
    await expect(beforeLoad({ context: { queryClient: setup() } })).rejects.toMatchObject({
      options: {
        to: '/login',
        search: { redirect: '/onboarding', reason: 'session-expired' },
        replace: true,
      },
    })
  })

  it('redirects to login when /me throws SessionExpiredError', async () => {
    restoreSessionMock.mockResolvedValueOnce({ session, expired: false })
    const qc = setup(() => Promise.reject(new SessionExpiredError()))
    await expect(beforeLoad({ context: { queryClient: qc } })).rejects.toMatchObject({
      options: {
        to: '/login',
        search: { redirect: '/onboarding', reason: 'session-expired' },
        replace: true,
      },
    })
  })

  it('redirects users with an active role to /', async () => {
    restoreSessionMock.mockResolvedValueOnce({ session, expired: false })
    const qc = setup(async () => ownerMe)
    await expect(beforeLoad({ context: { queryClient: qc } })).rejects.toMatchObject({
      options: { to: '/', replace: true },
    })
  })

  it('returns { me } when the user has no active organization', async () => {
    restoreSessionMock.mockResolvedValueOnce({ session, expired: false })
    const qc = setup(async () => emptyMe)
    await expect(beforeLoad({ context: { queryClient: qc } })).resolves.toEqual({ me: emptyMe })
  })
})
