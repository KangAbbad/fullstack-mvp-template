import type { MeResponseDTO } from '@starter/shared/auth'
import type { QueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, redirect, type ErrorComponentProps } from '@tanstack/react-router'
import { AppLayout } from '@/components/layout/app-layout'
import { AppShellSkeleton } from '@/components/layout/app-shell-skeleton'
import { activeRole, routeAccess } from '@/lib/access'
import { restoreSession, signOut } from '@/lib/auth-client'
import { SessionExpiredError, meQueryOptions, writeCachedMeSnapshot } from '@/lib/me'
import { currentInternalPath, sessionGate } from '@/lib/session'
import { getSsrBootstrap, getSsrSidebarOpen } from '@/lib/ssr-data'
import { STARTER_TYPE } from '@/lib/starter-type'
import { profileStore } from '@/stores/profile'

async function loadSsrAppContext(queryClient: QueryClient, pathname: string) {
  const [bootstrap, ssrSidebarOpen] = await Promise.all([getSsrBootstrap(), getSsrSidebarOpen()])
  if (!bootstrap?.me) {
    return {
      me: null as MeResponseDTO | null,
      role: null,
      access: STARTER_TYPE === 'saas' && pathname === '/' ? ('public-landing' as const) : null,
      ssrAuthenticated: false,
      ssrSidebarOpen,
    }
  }

  const role = activeRole(bootstrap.me)
  if (role === null) throw redirect({ to: '/onboarding', replace: true })
  const access = routeAccess(role, pathname)
  queryClient.setQueryData(['me'], bootstrap.me)

  return { me: bootstrap.me, role, access, ssrAuthenticated: true, ssrSidebarOpen }
}

function buildLoginRedirect(redirectTo?: string, reason?: 'session-expired') {
  const search: { redirect?: string; reason?: 'session-expired' } = {}
  if (redirectTo) search.redirect = redirectTo
  if (reason) search.reason = reason
  return redirect({
    to: '/login',
    search,
    replace: true,
  })
}

function resolveGateRedirectReason(
  gate: Extract<ReturnType<typeof sessionGate>, { action: 'redirect-login' }>,
): 'session-expired' | undefined {
  if ('reason' in gate) {
    return (gate as { reason?: 'session-expired' }).reason
  }
  return gate.alasan === 'sesi-habis' ? 'session-expired' : undefined
}

function handleBackgroundSessionExpired(queryClient: QueryClient, redirectTo?: string) {
  queryClient.clear()
  void signOut().finally(() => {
    if (typeof window !== 'undefined' && typeof window.location?.replace === 'function') {
      const target = redirectTo
        ? `/login?reason=session-expired&redirect=${encodeURIComponent(redirectTo)}`
        : '/login?reason=session-expired'
      window.location.replace(target)
    }
  })
}

function refreshMeInBackground(
  queryClient: QueryClient,
  options: ReturnType<typeof meQueryOptions>,
  pathname: string,
  redirectTo?: string,
) {
  void queryClient
    .fetchQuery(options)
    .then((freshMe) => {
      const freshRole = activeRole(freshMe)
      const currentPath = currentInternalPath(pathname) ?? pathname
      const freshAccess = routeAccess(freshRole, currentPath)
      profileStore.current.set({ me: freshMe, role: freshRole, access: freshAccess })
    })
    .catch((bgError) => {
      if (bgError instanceof SessionExpiredError) {
        handleBackgroundSessionExpired(queryClient, redirectTo)
      }
    })
}

export const Route = createFileRoute('/_app')({
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  }),
  beforeLoad: async ({ context, location }) => {
    if (typeof window === 'undefined') {
      return loadSsrAppContext(context.queryClient, location.pathname)
    }

    const restored = await restoreSession()
    const gate = sessionGate(restored)
    const redirectTo = currentInternalPath(location.pathname) ?? undefined
    if (gate.action === 'redirect-login') {
      if (STARTER_TYPE === 'saas' && location.pathname === '/') {
        return {
          me: null as MeResponseDTO | null,
          role: null,
          access: 'public-landing' as const,
          ssrAuthenticated: false,
        }
      }
      throw buildLoginRedirect(redirectTo, resolveGateRedirectReason(gate))
    }

    try {
      const options = meQueryOptions()
      const existingMe = context.queryClient.getQueryData<MeResponseDTO>(options.queryKey)
      const existingState = context.queryClient.getQueryState(options.queryKey)
      if (existingMe && existingState && existingState.dataUpdatedAt > 0) {
        const role = activeRole(existingMe)
        if (role === null) throw redirect({ to: '/onboarding', replace: true })
        const access = routeAccess(role, location.pathname)
        profileStore.current.set({ me: existingMe, role, access })
        writeCachedMeSnapshot(existingMe, gate.session)
        return { me: existingMe, role, access, ssrAuthenticated: true }
      }

      const me = await context.queryClient.ensureQueryData(options)
      const role = activeRole(me)
      if (role === null) throw redirect({ to: '/onboarding', replace: true })
      const access = routeAccess(role, location.pathname)
      profileStore.current.set({ me, role, access })

      if (context.queryClient.getQueryState(options.queryKey)?.dataUpdatedAt === 0) {
        refreshMeInBackground(context.queryClient, options, location.pathname, redirectTo)
      }

      return { me, role, access, ssrAuthenticated: false }
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        await signOut()
        throw buildLoginRedirect(redirectTo, 'session-expired')
      }
      throw error
    }
  },
  pendingComponent: () => <AppShellSkeleton />,
  errorComponent: SessionError,
  component: AppLayout,
})

function SessionError({ error }: ErrorComponentProps) {
  const message =
    error instanceof Error
      ? error.message
      : 'Tidak bisa memuat sesi. Periksa sambungan lalu masuk kembali.'

  return (
    <main className="mx-auto flex min-h-svh max-w-lg flex-col justify-center px-4 py-10">
      <section className="rounded-4xl border border-border bg-card p-6 text-card-foreground sm:p-8">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground">
          Tidak bisa memuat sesi
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{message}</p>
        <div className="mt-6">
          <Link
            to="/login"
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.98]"
          >
            Kembali ke halaman masuk
          </Link>
        </div>
      </section>
    </main>
  )
}
