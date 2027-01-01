import { createRef, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from '@/components/ui/button'

type RecordedDrawerCall = {
  open?: boolean
  defaultOpen?: boolean
  modal?: boolean | 'trap-focus'
  disablePointerDismissal?: boolean
  swipeDirection?: 'down' | 'right' | 'left' | 'up'
  showSwipeHandle?: boolean
  onOpenChange?: (open: boolean, eventDetails?: unknown) => void
  onOpenChangeComplete?: (open: boolean) => void
}

type RecordedDrawerContentCall = {
  className?: string
  initialFocus?: unknown
}

const mockState = vi.hoisted(() => ({
  isMobile: false,
  renderInline: false,
  drawerCalls: [] as RecordedDrawerCall[],
  contentCalls: [] as RecordedDrawerContentCall[],
}))

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => mockState.isMobile,
}))

vi.mock('@/components/ui/drawer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui/drawer')>()

  function Drawer(props: Parameters<typeof actual.Drawer>[0]) {
    mockState.drawerCalls.push({
      open: props.open,
      defaultOpen: props.defaultOpen,
      modal: props.modal,
      disablePointerDismissal: props.disablePointerDismissal,
      swipeDirection: props.swipeDirection,
      showSwipeHandle: props.showSwipeHandle,
      onOpenChange: props.onOpenChange as RecordedDrawerCall['onOpenChange'],
      onOpenChangeComplete: props.onOpenChangeComplete,
    })

    if (!mockState.renderInline) {
      return <actual.Drawer {...props} />
    }

    return (
      <div
        data-slot="mock-drawer"
        data-swipe-direction={props.swipeDirection}
        data-show-swipe-handle={String(Boolean(props.showSwipeHandle))}
        data-disable-pointer-dismissal={String(Boolean(props.disablePointerDismissal))}
      >
        {typeof props.children === 'function' ? null : props.children}
      </div>
    )
  }

  function DrawerContent(props: Parameters<typeof actual.DrawerContent>[0]) {
    mockState.contentCalls.push({
      className: typeof props.className === 'string' ? props.className : undefined,
      initialFocus: props.initialFocus,
    })

    if (!mockState.renderInline) {
      return <actual.DrawerContent {...props} />
    }

    return (
      <div data-slot="mock-drawer-content" className={props.className as string | undefined}>
        {props.children}
      </div>
    )
  }

  function DrawerHeader({ className, children }: { className?: string; children?: ReactNode }) {
    if (!mockState.renderInline) {
      return <actual.DrawerHeader className={className}>{children}</actual.DrawerHeader>
    }
    return (
      <div data-slot="drawer-header" className={className}>
        {children}
      </div>
    )
  }

  function DrawerFooter({ className, children }: { className?: string; children?: ReactNode }) {
    if (!mockState.renderInline) {
      return <actual.DrawerFooter className={className}>{children}</actual.DrawerFooter>
    }
    return (
      <div data-slot="drawer-footer" className={className}>
        {children}
      </div>
    )
  }

  function DrawerTitle({ className, children }: { className?: string; children?: ReactNode }) {
    if (!mockState.renderInline) {
      return <actual.DrawerTitle className={className}>{children}</actual.DrawerTitle>
    }
    return (
      <h2 data-slot="drawer-title" className={className}>
        {children}
      </h2>
    )
  }

  function DrawerDescription({
    className,
    children,
  }: {
    className?: string
    children?: ReactNode
  }) {
    if (!mockState.renderInline) {
      return <actual.DrawerDescription className={className}>{children}</actual.DrawerDescription>
    }
    return (
      <p data-slot="drawer-description" className={className}>
        {children}
      </p>
    )
  }

  function DrawerClose(props: Parameters<typeof actual.DrawerClose>[0]) {
    if (!mockState.renderInline) {
      return <actual.DrawerClose {...props} />
    }
    return <>{props.render ?? props.children}</>
  }

  function DrawerTrigger(props: Parameters<typeof actual.DrawerTrigger>[0]) {
    if (!mockState.renderInline) {
      return <actual.DrawerTrigger {...props} />
    }
    return <>{props.render ?? props.children}</>
  }

  return {
    ...actual,
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
  }
})

import {
  DEFAULT_FORM_DRAWER_SIZE,
  FormDrawer,
  FormDrawerFooter,
  NestedFormDrawer,
  resolveDrawerBehavior,
} from './form-drawer'

function withInlineDrawer<T>(fn: () => T): T {
  mockState.renderInline = true
  try {
    return fn()
  } finally {
    mockState.renderInline = false
  }
}

describe('FormDrawer', () => {
  beforeEach(() => {
    mockState.isMobile = false
    mockState.renderInline = false
    mockState.drawerCalls = []
    mockState.contentCalls = []
  })

  it('resolves desktop/tablet to right drawer without swipe handle and mobile to bottom drawer with swipe handle', () => {
    expect(DEFAULT_FORM_DRAWER_SIZE).toBe('default')
    expect(resolveDrawerBehavior(false)).toEqual({
      swipeDirection: 'right',
      showSwipeHandle: false,
    })
    expect(resolveDrawerBehavior(true)).toEqual({
      swipeDirection: 'down',
      showSwipeHandle: true,
    })
  })

  it('renders FormDrawerFooter with cancel and submit buttons wired to formId, disabled, and loading states', () => {
    const defaultHtml = renderToStaticMarkup(
      <FormDrawerFooter formId="user-form" submitLabel="Simpan" onCancel={() => {}} />,
    )

    expect(defaultHtml).toContain('type="button"')
    expect(defaultHtml).toContain('Batal')
    expect(defaultHtml).toContain('type="submit"')
    expect(defaultHtml).toContain('form="user-form"')
    expect(defaultHtml).toContain('Simpan')
    expect(defaultHtml).not.toContain('disabled=""')

    const customDisabledHtml = renderToStaticMarkup(
      <FormDrawerFooter
        formId="tx-form"
        submitLabel="Kirim"
        cancelLabel="Tutup"
        disabled
        onCancel={() => {}}
      />,
    )

    expect(customDisabledHtml).toContain('Tutup')
    expect(customDisabledHtml).toContain('Kirim')
    expect(customDisabledHtml).toContain('form="tx-form"')
    expect(customDisabledHtml.match(/disabled=""/g)).toHaveLength(2)

    const loadingHtml = renderToStaticMarkup(
      <FormDrawerFooter formId="tx-form" submitLabel="Menyimpan..." loading onCancel={() => {}} />,
    )

    expect(loadingHtml).toContain('Menyimpan...')
    expect(loadingHtml).toContain('aria-busy="true"')
    expect(loadingHtml).toContain('animate-spin')
    expect(loadingHtml.match(/disabled=""/g)).toHaveLength(2)
  })

  it('renders FormDrawer trigger cleanly under SSR without throwing when closed or open', () => {
    const closedWithTrigger = renderToStaticMarkup(
      <FormDrawer
        title="Tambah pengguna"
        description="Lengkapi data pengguna baru."
        trigger={<Button variant="outline">Buka panel</Button>}
      >
        <p>Isi formulir</p>
      </FormDrawer>,
    )

    expect(closedWithTrigger).toContain('data-slot="drawer-trigger"')
    expect(closedWithTrigger).toContain('aria-haspopup="dialog"')
    expect(closedWithTrigger).toContain('aria-expanded="false"')
    expect(closedWithTrigger).toContain('cursor-pointer')
    expect(closedWithTrigger).toContain('Buka panel')
    expect(closedWithTrigger).not.toContain('data-slot="drawer-popup"')

    const openHtml = renderToStaticMarkup(
      <FormDrawer
        open
        onOpenChange={() => {}}
        title="Edit pengguna"
        description="Perbarui informasi akun."
        size="lg"
        trigger={<Button>Edit</Button>}
        footer={<FormDrawerFooter formId="edit-form" submitLabel="Simpan" onCancel={() => {}} />}
      >
        <form id="edit-form">
          <p>Field formulir</p>
        </form>
      </FormDrawer>,
    )

    expect(openHtml).toContain('data-slot="drawer-trigger"')
    expect(openHtml).toContain('aria-haspopup="dialog"')
    expect(openHtml).toContain('Edit')
    // Base UI tracks active trigger via triggerId (so controlled open without triggerId
    // renders aria-expanded="false") and mounts DrawerPortal popup into document.body
    // on the client, so SSR static markup omits the portaled popup node.
    expect(openHtml).toContain('aria-expanded="false"')
    expect(openHtml).not.toContain('data-slot="drawer-popup"')

    expect(() =>
      renderToStaticMarkup(
        <FormDrawer open onOpenChange={() => {}} title="Tanpa trigger">
          <p>Isi drawer</p>
        </FormDrawer>,
      ),
    ).not.toThrow()
  })

  it('renders NestedFormDrawer trigger cleanly under SSR inside a parent FormDrawer', () => {
    const html = renderToStaticMarkup(
      <FormDrawer open onOpenChange={() => {}} title="Langkah 1">
        <NestedFormDrawer
          title="Langkah 2"
          stepLabel="Langkah 2 dari 2"
          trigger={<Button variant="secondary">Lanjut ke detail</Button>}
        >
          <p>Detail tambahan</p>
        </NestedFormDrawer>
      </FormDrawer>,
    )

    expect(typeof html).toBe('string')
    expect(() =>
      renderToStaticMarkup(
        <NestedFormDrawer
          defaultOpen
          title="Langkah 2"
          stepLabel="Langkah 2 dari 2"
          size="xl"
          trigger={<Button>Buka langkah 2</Button>}
        >
          <p>Detail tambahan</p>
        </NestedFormDrawer>,
      ),
    ).not.toThrow()
    const nestedTriggerHtml = renderToStaticMarkup(
      <NestedFormDrawer
        title="Langkah 2"
        stepLabel="Langkah 2 dari 2"
        trigger={<Button variant="secondary">Lanjut ke detail</Button>}
      >
        <p>Detail tambahan</p>
      </NestedFormDrawer>,
    )
    expect(nestedTriggerHtml).toContain('data-slot="drawer-trigger"')
    expect(nestedTriggerHtml).toContain('aria-haspopup="dialog"')
    expect(nestedTriggerHtml).toContain('Lanjut ke detail')
  })

  it('forwards desktop and mobile behavior, size classes, stepLabel, and dismissal/focus props', () => {
    const focusRef = createRef<HTMLElement>()
    const onOpenChange = vi.fn()
    const onOpenChangeComplete = vi.fn()

    const desktopHtml = withInlineDrawer(() =>
      renderToStaticMarkup(
        <FormDrawer
          open
          modal="trap-focus"
          disablePointerDismissal
          onOpenChange={onOpenChange}
          onOpenChangeComplete={onOpenChangeComplete}
          title="Detail akun"
          description="Periksa informasi lengkap."
          stepLabel="Langkah 1 dari 2"
          initialFocusRef={focusRef}
          footer={<FormDrawerFooter formId="acc-form" submitLabel="Simpan" onCancel={() => {}} />}
        >
          <form id="acc-form">Konten</form>
        </FormDrawer>,
      ),
    )

    expect(mockState.drawerCalls[0]).toMatchObject({
      open: true,
      modal: 'trap-focus',
      disablePointerDismissal: true,
      swipeDirection: 'right',
      showSwipeHandle: false,
      onOpenChangeComplete,
    })
    mockState.drawerCalls[0]?.onOpenChange?.(false, { reason: 'escape-key' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(mockState.contentCalls[0]?.initialFocus).toBe(focusRef)
    expect(mockState.contentCalls[0]?.className).toContain('sm:[--drawer-content-width:28rem]')
    expect(mockState.contentCalls[0]?.className).toContain(
      'data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-3rem)]',
    )
    expect(desktopHtml).toContain('data-slot="form-drawer-step"')
    expect(desktopHtml).toContain('Langkah 1 dari 2')
    expect(desktopHtml).toContain('Detail akun')
    expect(desktopHtml).toContain('Periksa informasi lengkap.')
    expect(desktopHtml).not.toContain('aria-label="Tutup panel"')
    expect(desktopHtml).toContain('data-slot="drawer-body"')
    expect(desktopHtml).toContain('data-slot="drawer-footer"')
    expect(desktopHtml).toContain('form="acc-form"')

    const overrideCloseHtml = withInlineDrawer(() =>
      renderToStaticMarkup(
        <FormDrawer
          open
          showCloseButton
          title="Detail akun"
          footer={<FormDrawerFooter formId="acc-form" submitLabel="Simpan" onCancel={() => {}} />}
        >
          <form id="acc-form">Konten</form>
        </FormDrawer>,
      ),
    )
    expect(overrideCloseHtml).toContain('aria-label="Tutup panel"')

    const noFooterHtml = withInlineDrawer(() =>
      renderToStaticMarkup(
        <FormDrawer open title="Detail baca saja">
          <p>Informasi detail</p>
        </FormDrawer>,
      ),
    )
    expect(noFooterHtml).toContain('aria-label="Tutup panel"')

    mockState.isMobile = true
    mockState.drawerCalls = []
    mockState.contentCalls = []

    const sizeExpectations = [
      ['default', '28rem'],
      ['lg', '36rem'],
      ['xl', '44rem'],
    ] as const

    for (const [size, width] of sizeExpectations) {
      withInlineDrawer(() =>
        renderToStaticMarkup(
          <FormDrawer open title={`Panel ${size}`} size={size}>
            <p>Isi</p>
          </FormDrawer>,
        ),
      )

      const drawerCall = mockState.drawerCalls.at(-1)
      const contentCall = mockState.contentCalls.at(-1)
      expect(drawerCall).toMatchObject({
        open: true,
        modal: true,
        swipeDirection: 'down',
        showSwipeHandle: true,
      })
      expect(drawerCall?.disablePointerDismissal).toBeUndefined()
      expect(contentCall?.className).toContain(`sm:[--drawer-content-width:${width}]`)
    }
  })

  it('aligns NestedFormDrawer direction, swipe handle, size, and stepLabel with parent FormDrawer', () => {
    for (const [isMobile, expectedDirection, expectedHandle] of [
      [false, 'right', false],
      [true, 'down', true],
    ] as const) {
      mockState.isMobile = isMobile
      mockState.drawerCalls = []
      mockState.contentCalls = []

      const html = withInlineDrawer(() =>
        renderToStaticMarkup(
          <FormDrawer open title="Induk" size="lg">
            <NestedFormDrawer
              open
              disablePointerDismissal
              title="Anak"
              stepLabel="Langkah 2 dari 2"
              size="xl"
            >
              <p>Form langkah kedua</p>
            </NestedFormDrawer>
          </FormDrawer>,
        ),
      )

      expect(mockState.drawerCalls).toHaveLength(2)
      expect(mockState.drawerCalls[0]).toMatchObject({
        swipeDirection: expectedDirection,
        showSwipeHandle: expectedHandle,
      })
      expect(mockState.drawerCalls[1]).toMatchObject({
        swipeDirection: expectedDirection,
        showSwipeHandle: expectedHandle,
        disablePointerDismissal: true,
      })
      expect(mockState.contentCalls[0]?.className).toContain('sm:[--drawer-content-width:36rem]')
      expect(mockState.contentCalls[1]?.className).toContain('sm:[--drawer-content-width:44rem]')
      expect(html).toContain('Langkah 2 dari 2')
      expect(html).toContain('Form langkah kedua')
    }

    mockState.isMobile = false
    mockState.drawerCalls = []
    mockState.contentCalls = []
    const nestedWithFooterHtml = withInlineDrawer(() =>
      renderToStaticMarkup(
        <FormDrawer open title="Induk">
          <NestedFormDrawer
            open
            title="Anak dengan footer"
            footer={
              <FormDrawerFooter formId="nested-form" submitLabel="Simpan" onCancel={() => {}} />
            }
          >
            <form id="nested-form">Isi langkah kedua</form>
          </NestedFormDrawer>
        </FormDrawer>,
      ),
    )
    // Parent has no footer -> keeps close button; nested drawer has footer -> omits redundant close button.
    expect(nestedWithFooterHtml.match(/aria-label="Tutup panel"/g)).toHaveLength(1)
    expect(nestedWithFooterHtml).toContain('form="nested-form"')
  })
})
