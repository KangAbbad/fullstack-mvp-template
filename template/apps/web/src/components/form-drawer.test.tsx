import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Button } from '@/components/ui/button'
import {
  DEFAULT_FORM_DRAWER_SIZE,
  FormDrawer,
  FormDrawerFooter,
  NestedFormDrawer,
  resolveDrawerBehavior,
} from './form-drawer'

describe('FormDrawer', () => {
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
})
