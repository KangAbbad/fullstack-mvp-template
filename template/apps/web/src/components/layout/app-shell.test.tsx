import type { MeResponseDTO } from '@starter/shared/auth'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  SidebarContent,
  SidebarHeader,
  SidebarMenuButton,
  SidebarProvider,
} from '@/components/ui/sidebar'
import { AppShell } from './app-shell'
import { SaasLanding } from './saas-landing'

const mockIsMobile = vi.hoisted(() => vi.fn(() => false))

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => mockIsMobile(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: {
      to: string
      children?: ReactNode
      [key: string]: unknown
    }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => vi.fn(),
    useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
      select({
        location: { pathname: '/' },
        matches: [],
      }),
  }
})

const sampleMe: MeResponseDTO = {
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'owner@example.com',
    fullName: 'Owner Demo',
    avatarPreset: 'preset-01',
    hasCustomAvatar: false,
    avatarUrl: null,
  },
  activeOrganizationId: '00000000-0000-4000-8000-000000000010',
  memberships: [
    {
      organizationId: '00000000-0000-4000-8000-000000000010',
      organizationName: 'Demo Org',
      role: 'owner',
    },
  ],
}

describe('AppShell archetypes & SaasLanding', () => {
  it('renders dashboard archetype with sidebar navigation', () => {
    mockIsMobile.mockReturnValue(false)
    const queryClient = new QueryClient()
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <AppShell me={sampleMe} role="owner" archetype="dashboard">
          <div>dashboard-body</div>
        </AppShell>
      </QueryClientProvider>,
    )
    expect(html).toContain('dashboard-body')
    expect(html).toContain('data-slot="sidebar"')
    expect(html).toContain('group-data-[collapsible=icon]:hidden')
    expect(html).toContain('group-data-[collapsible=icon]:gap-0')
    expect(html).not.toContain('pr-16')
  })

  it('hides nav labels and resets menu button gap when sidebar is collapsed to icons', () => {
    mockIsMobile.mockReturnValue(false)
    const queryClient = new QueryClient()
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <AppShell me={sampleMe} role="owner" archetype="dashboard">
          <div>collapsed-body</div>
        </AppShell>
      </QueryClientProvider>,
    )
    const labelMatches =
      html.match(/class="truncate group-data-\[collapsible=icon\]:hidden"/g) ?? []
    expect(labelMatches.length).toBeGreaterThanOrEqual(3)

    const buttonHtml = renderToStaticMarkup(
      <SidebarProvider defaultOpen={false}>
        <SidebarMenuButton tooltip="Dashboard">
          <span className="truncate group-data-[collapsible=icon]:hidden">Dashboard</span>
        </SidebarMenuButton>
      </SidebarProvider>,
    )
    expect(buttonHtml).toContain('group-data-[collapsible=icon]:gap-0')
    expect(buttonHtml).toContain('group-data-[collapsible=icon]:justify-center')
    expect(buttonHtml).toContain('group-data-[collapsible=icon]:px-0')
  })

  it('adds pr-16 spacing to SidebarHeader on mobile viewports', () => {
    mockIsMobile.mockReturnValue(true)
    const mobileHeaderHtml = renderToStaticMarkup(
      <SidebarProvider>
        <SidebarHeader>
          <span>Header</span>
        </SidebarHeader>
      </SidebarProvider>,
    )
    expect(mobileHeaderHtml).toContain('data-slot="sidebar-header"')
    expect(mobileHeaderHtml).toContain('pr-16')

    mockIsMobile.mockReturnValue(false)
    const desktopHeaderHtml = renderToStaticMarkup(
      <SidebarProvider>
        <SidebarHeader>
          <span>Header</span>
        </SidebarHeader>
      </SidebarProvider>,
    )
    expect(desktopHeaderHtml).toContain('data-slot="sidebar-header"')
    expect(desktopHeaderHtml).not.toContain('pr-16')
  })

  it('renders scroll fade utilities and slim scrollbar class on SidebarContent', () => {
    mockIsMobile.mockReturnValue(false)
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <SidebarContent>
          <div>nav-items</div>
        </SidebarContent>
      </SidebarProvider>,
    )
    expect(html).toContain('nav-items')
    expect(html).toContain('data-slot="sidebar-content"')
    expect(html).toContain('sidebar-scroll')
    expect(html).toContain('scroll-fade-y')
    expect(html).toContain('group-data-[collapsible=icon]:scroll-fade-none')
    expect(html).toContain('class="relative flex min-h-0 flex-1 flex-col"')
    expect(html).not.toContain('bg-linear-to-b from-sidebar to-transparent')
    expect(html).not.toContain('bg-linear-to-t from-sidebar via-sidebar/80 to-transparent')
  })

  it('renders minimal archetype as a clean top-bar layout without sidebar', () => {
    const html = renderToStaticMarkup(
      <AppShell me={sampleMe} role="owner" archetype="minimal">
        <div>minimal-body</div>
      </AppShell>,
    )
    expect(html).toContain('minimal-body')
    expect(html).not.toContain('data-slot="sidebar"')
    expect(html).toContain('href="/profile"')
  })

  it('renders SaasLanding with login and signup call-to-actions', () => {
    const html = renderToStaticMarkup(<SaasLanding />)
    expect(html).toContain('href="/login"')
    expect(html).toContain('href="/signup"')
  })
})
