import { useSelector } from '@legendapp/state/react'
import { getMessages } from '@starter/shared/i18n'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { ErrorPage, resolveErrorStatus } from '@/components/layout/error-page'
import { PageNavigationIsland } from '@/components/layout/page-navigation-island'
import { DEFAULT_LOCALE } from '@starter/shared/locale'
import { Toaster } from '@/components/ui/toast'
import { appLocale } from '@/lib/login'
import { cn } from '@/lib/utils'
import { uiStore } from '@/stores/ui'
import appCss from '@/styles/app.css?url'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => {
    return {
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: '__PROJECT_NAME__' },
        { name: 'description', content: '__PROJECT_NAME__ web application' },
      ],
      links: [
        { rel: 'stylesheet', href: appCss },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      ],
    }
  },
  shellComponent: RootDocument,
  component: RootComponent,
  notFoundComponent: NotFound,
  errorComponent: RootError,
})

function RootComponent() {
  return (
    <>
      <PageNavigationIsland />
      <Outlet />
      <Toaster />
    </>
  )
}

const THEME_STORAGE_KEY = 'starter-app:theme'

function RootDocument({ children }: { children: ReactNode }) {
  const theme = useSelector(uiStore.theme)

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
      if (savedTheme === 'light' || savedTheme === 'dark') {
        uiStore.theme.set(savedTheme)
      }
    } catch {
      // Ignore storage access errors in restricted environments.
    }
  }, [])

  return (
    <html lang={DEFAULT_LOCALE.split('-')[0]} className={cn(theme === 'dark' && 'dark')}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function NotFound() {
  return <ErrorPage status={404} />
}

function RootError({ error, reset }: ErrorComponentProps) {
  const status = resolveErrorStatus(error, 500)
  const actions = getMessages(appLocale).errors.actions
  const primaryAction =
    status === 401
      ? { label: actions.backToLogin, to: '/login', variant: 'primary' as const }
      : status === 403
        ? { label: actions.backToHome, to: '/', variant: 'primary' as const }
        : { label: actions.retry, onClick: reset, variant: 'primary' as const }
  const secondaryAction =
    status === 403 ? null : { label: actions.backToHome, to: '/', variant: 'secondary' as const }
  const detail = import.meta.env.DEV
    ? error instanceof Error
      ? error.message
      : String(error)
    : null

  return (
    <ErrorPage
      status={status}
      primaryAction={primaryAction}
      secondaryAction={secondaryAction}
      detail={detail}
    />
  )
}
