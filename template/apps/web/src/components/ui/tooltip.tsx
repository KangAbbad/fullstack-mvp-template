import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { cn } from '@/lib/utils'

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right'
export type TooltipAlign = 'start' | 'center' | 'end'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect
const emptySubscribe = () => () => {}

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
}

const TOOLTIP_CONTENT_CLASS =
  'max-w-xs origin-(--transform-origin) rounded-xl border border-border bg-popover px-3 py-1.5 text-sm leading-5 font-medium break-words text-popover-foreground shadow-md data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95'

function hasTooltipContent(content: ReactNode, disabled: boolean): boolean {
  return (
    !disabled && content !== null && content !== undefined && content !== false && content !== ''
  )
}

export type TooltipProviderProps = TooltipPrimitive.Provider.Props

export function TooltipProvider({ delay = 0, ...props }: TooltipProviderProps) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" delay={delay} {...props} />
}

export type TooltipProps = {
  content: ReactNode
  children: ReactNode
  side?: TooltipSide
  align?: TooltipAlign
  sideOffset?: number
  delayDuration?: number
  disabled?: boolean
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  triggerClassName?: string
}

export function Tooltip({
  content,
  children,
  side = 'top',
  align = 'center',
  sideOffset = 8,
  delayDuration = 100,
  disabled = false,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  className,
  triggerClassName,
}: TooltipProps) {
  const mounted = useIsClient()
  const tooltipId = useId()
  const hasContent = hasTooltipContent(content, disabled)
  const ssrOpen = hasContent && (controlledOpen ?? defaultOpen)

  if (!hasContent) {
    return <>{children}</>
  }

  const triggerClass = cn(
    'inline-flex max-w-full min-w-0 cursor-pointer items-center',
    triggerClassName,
  )

  if (!mounted) {
    return (
      <>
        <span
          data-slot="tooltip-trigger"
          aria-describedby={ssrOpen ? tooltipId : undefined}
          className={triggerClass}
        >
          {children}
        </span>
        {ssrOpen ? (
          <div data-slot="tooltip-positioner" className="pointer-events-none sr-only isolate z-70">
            <div
              id={tooltipId}
              role="tooltip"
              data-slot="tooltip-content"
              data-side={side}
              data-align={align}
              data-open=""
              className={cn(TOOLTIP_CONTENT_CLASS, className)}
            >
              {content}
            </div>
          </div>
        ) : null}
      </>
    )
  }

  return (
    <TooltipPrimitive.Provider delay={delayDuration}>
      <TooltipPrimitive.Root
        open={controlledOpen}
        defaultOpen={defaultOpen}
        disabled={disabled}
        onOpenChange={(nextOpen) => onOpenChange?.(nextOpen)}
      >
        <TooltipPrimitive.Trigger
          data-slot="tooltip-trigger"
          delay={delayDuration}
          render={<span className={triggerClass} />}
        >
          {children}
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Positioner
            data-slot="tooltip-positioner"
            side={side}
            align={align}
            sideOffset={sideOffset}
            className="pointer-events-none isolate z-70"
          >
            <TooltipPrimitive.Popup
              data-slot="tooltip-content"
              className={cn(TOOLTIP_CONTENT_CLASS, className)}
            >
              {content}
            </TooltipPrimitive.Popup>
          </TooltipPrimitive.Positioner>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

const lineClampClasses = {
  1: 'line-clamp-1',
  2: 'line-clamp-2',
  3: 'line-clamp-3',
} as const

export type TruncatedTextProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
  text?: string
  children?: ReactNode
  lines?: 1 | 2 | 3
  tooltipContent?: ReactNode
  alwaysShowTooltip?: boolean
  side?: TooltipSide
  align?: TooltipAlign
  as?: 'span' | 'p' | 'div'
}

export function TruncatedText({
  text,
  children,
  lines = 2,
  tooltipContent,
  alwaysShowTooltip = false,
  side = 'top',
  align = 'center',
  as: Component = 'span',
  className,
  tabIndex,
  onMouseEnter,
  onFocus,
  ...props
}: TruncatedTextProps) {
  const textRef = useRef<HTMLElement | null>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)

  const displayContent = text ?? children
  const resolvedTooltip =
    tooltipContent ??
    (text !== undefined
      ? text
      : typeof children === 'string' || typeof children === 'number'
        ? String(children)
        : undefined)

  const checkOverflow = useCallback(() => {
    const el = textRef.current
    if (!el) return
    const nextOverflowing =
      el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    setIsOverflowing((prev) => (prev === nextOverflowing ? prev : nextOverflowing))
  }, [])

  useIsomorphicLayoutEffect(() => {
    checkOverflow()
    const el = textRef.current
    if (!el || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => checkOverflow())
    observer.observe(el)
    return () => observer.disconnect()
  }, [checkOverflow, displayContent, lines, className])

  const tooltipEnabled = Boolean(resolvedTooltip) && (alwaysShowTooltip || isOverflowing)

  const node = (
    <Component
      ref={textRef as Ref<never>}
      data-slot="truncated-text"
      tabIndex={tabIndex ?? (tooltipEnabled ? 0 : undefined)}
      className={cn(
        'min-w-0 break-words',
        lineClampClasses[lines],
        tooltipEnabled &&
          'focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        className,
      )}
      onMouseEnter={(event: MouseEvent<HTMLElement>) => {
        checkOverflow()
        onMouseEnter?.(event)
      }}
      onFocus={(event: FocusEvent<HTMLElement>) => {
        checkOverflow()
        onFocus?.(event)
      }}
      {...props}
    >
      {displayContent}
    </Component>
  )

  return (
    <Tooltip content={resolvedTooltip} disabled={!tooltipEnabled} side={side} align={align}>
      {node}
    </Tooltip>
  )
}
