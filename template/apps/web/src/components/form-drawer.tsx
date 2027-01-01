import type { ReactElement, ReactNode, RefObject } from 'react'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/use-mobile'
import { appLocale } from '@/lib/login'
import { cn } from '@/lib/utils'

export type FormDrawerSize = 'default' | 'lg' | 'xl'

export const DEFAULT_FORM_DRAWER_SIZE: FormDrawerSize = 'default'

const drawerCopy = {
  id: {
    close: 'Tutup panel',
    cancel: 'Batal',
  },
  en: {
    close: 'Close drawer',
    cancel: 'Cancel',
  },
} as const

const sizeClasses: Record<FormDrawerSize, string> = {
  default:
    'data-[swipe-axis=x]:[--drawer-content-width:100%] data-[swipe-axis=x]:sm:[--drawer-content-width:28rem]',
  lg: 'data-[swipe-axis=x]:[--drawer-content-width:100%] data-[swipe-axis=x]:sm:[--drawer-content-width:36rem]',
  xl: 'data-[swipe-axis=x]:[--drawer-content-width:100%] data-[swipe-axis=x]:sm:[--drawer-content-width:44rem]',
}

/**
 * Resolves Base UI Drawer swipe direction and handle visibility from the mobile breakpoint.
 */
export function resolveDrawerBehavior(isMobile: boolean): {
  swipeDirection: 'down' | 'right'
  showSwipeHandle: boolean
} {
  if (isMobile) {
    return { swipeDirection: 'down', showSwipeHandle: true }
  }
  return { swipeDirection: 'right', showSwipeHandle: false }
}

export type FormDrawerProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  onOpenChangeComplete?: (open: boolean) => void
  modal?: boolean | 'trap-focus'
  disablePointerDismissal?: boolean
  trigger?: ReactElement
  title: string
  description?: string
  stepLabel?: string
  size?: FormDrawerSize
  initialFocusRef?: RefObject<HTMLElement | null>
  children?: ReactNode
  footer?: ReactNode
  /** Explicitly show or hide the top-right close button. Defaults to hiding when `footer` is provided. */
  showCloseButton?: boolean
  className?: string
}

/**
 * Responsive form and detail drawer built on Base UI Drawer.
 * Opens from the right on desktop/tablet and from the bottom with a swipe handle on mobile.
 */
export function FormDrawer({
  open,
  defaultOpen,
  onOpenChange,
  onOpenChangeComplete,
  modal = true,
  disablePointerDismissal,
  trigger,
  title,
  description,
  stepLabel,
  size = DEFAULT_FORM_DRAWER_SIZE,
  initialFocusRef,
  children,
  footer,
  showCloseButton,
  className,
}: FormDrawerProps) {
  const isMobile = useIsMobile()
  const { swipeDirection, showSwipeHandle } = resolveDrawerBehavior(isMobile)
  const copy = drawerCopy[appLocale]
  const shouldShowCloseButton = showCloseButton ?? !footer

  return (
    <Drawer
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange ? (nextOpen) => onOpenChange(nextOpen) : undefined}
      onOpenChangeComplete={onOpenChangeComplete}
      modal={modal}
      disablePointerDismissal={disablePointerDismissal}
      swipeDirection={swipeDirection}
      showSwipeHandle={showSwipeHandle}
    >
      {trigger ? <DrawerTrigger render={trigger} /> : null}
      <DrawerContent
        initialFocus={initialFocusRef}
        className={cn(
          sizeClasses[size],
          'data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-3rem)]',
          className,
        )}
      >
        <DrawerHeader
          className={cn(
            'shrink-0 flex-row items-start justify-between gap-4 px-5 pt-5 text-left group-data-[swipe-axis=y]/drawer-popup:text-left sm:px-6 sm:pt-6',
            children ? 'border-b border-border/60 pb-4' : 'pb-2',
          )}
        >
          <div className="min-w-0 space-y-1.5">
            {stepLabel ? (
              <p data-slot="form-drawer-step" className="text-sm font-medium text-muted-foreground">
                {stepLabel}
              </p>
            ) : null}
            <DrawerTitle className="font-display text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl">
              {title}
            </DrawerTitle>
            {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          </div>
          {shouldShowCloseButton ? (
            <DrawerClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={copy.close}
                  className="size-10 shrink-0"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </Button>
              }
            />
          ) : null}
        </DrawerHeader>
        {children ? (
          <div
            data-slot="drawer-body"
            className="min-h-0 flex-1 scroll-fade-y overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 [&::-webkit-scrollbar]:hidden"
          >
            {children}
          </div>
        ) : null}
        {footer ? (
          <DrawerFooter
            className={cn(
              'flex-row flex-wrap justify-end gap-2 px-5 py-4 sm:px-6',
              children && 'border-t border-border/60',
            )}
          >
            {footer}
          </DrawerFooter>
        ) : null}
      </DrawerContent>
    </Drawer>
  )
}

export type NestedFormDrawerProps = FormDrawerProps

/**
 * Nested drawer for multi-step forms opened inside a parent FormDrawer.
 * Renders in the same direction so Base UI stacks the parent drawer cleanly behind it.
 */
export function NestedFormDrawer(props: NestedFormDrawerProps) {
  return <FormDrawer {...props} />
}

export type FormDrawerFooterProps = {
  formId: string
  submitLabel: string
  cancelLabel?: string
  loading?: boolean
  disabled?: boolean
  onCancel: () => void
}

/**
 * Standard cancel and submit button pair for form drawers.
 */
export function FormDrawerFooter({
  formId,
  submitLabel,
  cancelLabel,
  loading = false,
  disabled = false,
  onCancel,
}: FormDrawerFooterProps) {
  const copy = drawerCopy[appLocale]

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={Boolean(loading || disabled)}
        onClick={onCancel}
      >
        {cancelLabel ?? copy.cancel}
      </Button>
      <Button type="submit" form={formId} loading={loading} disabled={disabled}>
        {submitLabel}
      </Button>
    </>
  )
}
