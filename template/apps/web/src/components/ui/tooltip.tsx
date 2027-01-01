import {
  cloneElement,
  Fragment,
  isValidElement,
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
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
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

const VIEWPORT_PADDING = 8

const FLIP_AXIS_CONFIG: Record<
  TooltipSide,
  {
    opposite: TooltipSide
    fitsOpposite: (r: DOMRect, w: number, h: number, s: number, vw: number, vh: number) => boolean
  }
> = {
  top: {
    opposite: 'bottom',
    fitsOpposite: (r, _w, h, s, _vw, vh) =>
      r.top - s - h < VIEWPORT_PADDING && r.bottom + s + h <= vh - VIEWPORT_PADDING,
  },
  bottom: {
    opposite: 'top',
    fitsOpposite: (r, _w, h, s, _vw, vh) =>
      r.bottom + s + h > vh - VIEWPORT_PADDING && r.top - s - h >= VIEWPORT_PADDING,
  },
  right: {
    opposite: 'left',
    fitsOpposite: (r, w, _h, s, vw) =>
      r.right + s + w > vw - VIEWPORT_PADDING && r.left - s - w >= VIEWPORT_PADDING,
  },
  left: {
    opposite: 'right',
    fitsOpposite: (r, w, _h, s, vw) =>
      r.left - s - w < VIEWPORT_PADDING && r.right + s + w <= vw - VIEWPORT_PADDING,
  },
}

function resolveTooltipSide(
  triggerRect: DOMRect,
  contentWidth: number,
  contentHeight: number,
  preferredSide: TooltipSide,
  sideOffset: number,
  lockedSide: TooltipSide | null,
  vw: number,
  vh: number,
): TooltipSide {
  if (lockedSide) return lockedSide
  const rule = FLIP_AXIS_CONFIG[preferredSide]
  return rule.fitsOpposite(triggerRect, contentWidth, contentHeight, sideOffset, vw, vh)
    ? rule.opposite
    : preferredSide
}

function computeAlignedCoord(
  start: number,
  size: number,
  contentSize: number,
  align: TooltipAlign,
): number {
  if (align === 'start') return start
  if (align === 'end') return start + size - contentSize
  return start + size / 2 - contentSize / 2
}

function clampCoord(value: number, min: number, max: number): number {
  return Math.min(Math.max(min, value), max)
}

function computeTooltipPosition(
  triggerRect: DOMRect,
  contentWidth: number,
  contentHeight: number,
  preferredSide: TooltipSide,
  align: TooltipAlign,
  sideOffset: number,
  lockedSide: TooltipSide | null,
): { top: number; left: number; resolvedSide: TooltipSide } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const resolvedSide = resolveTooltipSide(
    triggerRect,
    contentWidth,
    contentHeight,
    preferredSide,
    sideOffset,
    lockedSide,
    vw,
    vh,
  )

  const isVertical = resolvedSide === 'top' || resolvedSide === 'bottom'
  const rawTop = isVertical
    ? resolvedSide === 'top'
      ? triggerRect.top - contentHeight - sideOffset
      : triggerRect.bottom + sideOffset
    : computeAlignedCoord(triggerRect.top, triggerRect.height, contentHeight, align)

  const rawLeft = isVertical
    ? computeAlignedCoord(triggerRect.left, triggerRect.width, contentWidth, align)
    : resolvedSide === 'right'
      ? triggerRect.right + sideOffset
      : triggerRect.left - contentWidth - sideOffset

  const maxLeft = Math.max(VIEWPORT_PADDING, vw - contentWidth - VIEWPORT_PADDING)
  const maxTop = Math.max(VIEWPORT_PADDING, vh - contentHeight - VIEWPORT_PADDING)

  return {
    top: clampCoord(rawTop, VIEWPORT_PADDING, maxTop),
    left: clampCoord(rawLeft, VIEWPORT_PADDING, maxLeft),
    resolvedSide,
  }
}

type TooltipCoords = {
  top: number
  left: number
  resolvedSide: TooltipSide
}

function hasTooltipContent(content: ReactNode, disabled: boolean): boolean {
  return (
    !disabled && content !== null && content !== undefined && content !== false && content !== ''
  )
}

function useTooltipPositioning(options: {
  open: boolean
  mounted: boolean
  side: TooltipSide
  align: TooltipAlign
  sideOffset: number
  triggerRef: RefObject<HTMLElement | null>
  positionRef: RefObject<HTMLDivElement | null>
}) {
  const { open, mounted, side, align, sideOffset, triggerRef, positionRef } = options
  const lockedSideRef = useRef<TooltipSide | null>(null)
  const [coords, setCoords] = useState<TooltipCoords | null>(null)

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined') return
    const triggerEl = triggerRef.current
    const positionEl = positionRef.current
    if (!triggerEl || !positionEl) return

    const next = computeTooltipPosition(
      triggerEl.getBoundingClientRect(),
      positionEl.offsetWidth,
      positionEl.offsetHeight,
      side,
      align,
      sideOffset,
      lockedSideRef.current,
    )
    if (!lockedSideRef.current) {
      lockedSideRef.current = next.resolvedSide
    }

    setCoords((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.resolvedSide === next.resolvedSide
        ? prev
        : next,
    )
  }, [align, positionRef, side, sideOffset, triggerRef])

  useIsomorphicLayoutEffect(() => {
    if (!open || !mounted) {
      lockedSideRef.current = null
      setCoords(null)
      return
    }

    lockedSideRef.current = null
    updatePosition()

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updatePosition()) : null
    if (resizeObserver) {
      if (triggerRef.current) resizeObserver.observe(triggerRef.current)
      if (positionRef.current) resizeObserver.observe(positionRef.current)
    }

    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, mounted, updatePosition, triggerRef, positionRef])

  return coords
}

function TooltipTriggerWrapper({
  children,
  triggerRef,
  open,
  tooltipId,
  handlers,
  triggerClassName,
}: {
  children: ReactNode
  triggerRef: RefObject<HTMLElement | null>
  open: boolean
  tooltipId: string
  triggerClassName?: string
  handlers: {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => void
    onMouseLeave: () => void
    onPointerDown: () => void
    onClick: () => void
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: () => void
  }
}) {
  if (isValidElement<TriggerChildProps>(children) && children.type !== Fragment) {
    const childProps = children.props
    const mergedDescribedBy = open
      ? [childProps['aria-describedby'], tooltipId].filter(Boolean).join(' ')
      : childProps['aria-describedby']

    return (
      <span
        ref={triggerRef}
        className={cn(
          'inline-flex max-w-full min-w-0 cursor-pointer items-center',
          triggerClassName,
        )}
        {...handlers}
      >
        {cloneElement(children as ReactElement<TriggerChildProps>, {
          'aria-describedby': mergedDescribedBy,
        })}
      </span>
    )
  }

  return (
    <span
      ref={triggerRef}
      tabIndex={0}
      aria-describedby={open ? tooltipId : undefined}
      className={cn('inline-flex max-w-full min-w-0 cursor-pointer items-center', triggerClassName)}
      {...handlers}
    >
      {children}
    </span>
  )
}

function TooltipOverlay({
  open,
  mounted,
  positionRef,
  coords,
  side,
  align,
  tooltipId,
  className,
  content,
}: {
  open: boolean
  mounted: boolean
  positionRef: RefObject<HTMLDivElement | null>
  coords: TooltipCoords | null
  side: TooltipSide
  align: TooltipAlign
  tooltipId: string
  className?: string
  content: ReactNode
}) {
  if (!open) return null

  const resolvedSide = coords?.resolvedSide ?? side
  const tooltipLayerStyle = mounted
    ? {
        position: 'fixed' as const,
        top: coords?.top ?? -9999,
        left: coords?.left ?? -9999,
        visibility: (coords ? 'visible' : 'hidden') as 'visible' | 'hidden',
      }
    : undefined

  const layer = (
    <div
      ref={positionRef}
      data-slot="tooltip-positioner"
      className={cn('pointer-events-none z-70', !mounted && 'sr-only')}
      style={tooltipLayerStyle}
    >
      <div
        id={tooltipId}
        role="tooltip"
        data-slot="tooltip-content"
        data-side={resolvedSide}
        data-align={align}
        data-state="open"
        className={cn(
          'max-w-xs animate-in rounded-xl border border-border bg-popover px-3 py-1.5 text-sm leading-5 font-medium break-words text-popover-foreground shadow-md duration-150 fade-in-0 motion-reduce:animate-none',
          className,
        )}
      >
        {content}
      </div>
    </div>
  )

  return mounted && typeof document !== 'undefined' ? createPortal(layer, document.body) : layer
}

type TriggerChildProps = {
  ref?: Ref<HTMLElement>
  onMouseEnter?: (event: MouseEvent<HTMLElement>) => void
  onMouseLeave?: (event: MouseEvent<HTMLElement>) => void
  onFocus?: (event: FocusEvent<HTMLElement>) => void
  onBlur?: (event: FocusEvent<HTMLElement>) => void
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void
  onClick?: (event: MouseEvent<HTMLElement>) => void
  'aria-describedby'?: string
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
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const mounted = useIsClient()
  const tooltipId = useId()

  const triggerRef = useRef<HTMLElement | null>(null)
  const positionRef = useRef<HTMLDivElement | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const pointerDownRef = useRef(false)

  const hasContent = hasTooltipContent(content, disabled)
  const isControlled = controlledOpen !== undefined
  const open = hasContent && (isControlled ? controlledOpen : uncontrolledOpen)

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange],
  )

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  useEffect(() => clearHoverTimer, [clearHoverTimer])

  const coords = useTooltipPositioning({
    open,
    mounted,
    side,
    align,
    sideOffset,
    triggerRef,
    positionRef,
  })

  useEffect(() => {
    if (!open || typeof document === 'undefined') return

    const closeTooltipOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        clearHoverTimer()
        setOpen(false)
      }
    }

    document.addEventListener('keydown', closeTooltipOnEscape, true)
    return () => {
      document.removeEventListener('keydown', closeTooltipOnEscape, true)
    }
  }, [clearHoverTimer, open, setOpen])

  if (!hasContent) {
    return <>{children}</>
  }

  const syncTriggerRef = (el: EventTarget | null) => {
    if (!triggerRef.current && el instanceof HTMLElement) {
      triggerRef.current = el
    }
  }

  const triggerHandlers = {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      syncTriggerRef(event.currentTarget)
      clearHoverTimer()
      if (delayDuration <= 0 || typeof window === 'undefined') {
        setOpen(true)
        return
      }
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null
        setOpen(true)
      }, delayDuration)
    },
    onMouseLeave: () => {
      clearHoverTimer()
      setOpen(false)
    },
    onPointerDown: () => {
      pointerDownRef.current = true
      clearHoverTimer()
      setOpen(false)
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          pointerDownRef.current = false
        }, 0)
      }
    },
    onClick: () => {
      clearHoverTimer()
      setOpen(false)
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      syncTriggerRef(event.currentTarget)
      if (pointerDownRef.current) {
        pointerDownRef.current = false
        return
      }
      clearHoverTimer()
      setOpen(true)
    },
    onBlur: () => {
      pointerDownRef.current = false
      clearHoverTimer()
      setOpen(false)
    },
  }

  return (
    <>
      <TooltipTriggerWrapper
        triggerRef={triggerRef}
        open={open}
        tooltipId={tooltipId}
        handlers={triggerHandlers}
        triggerClassName={triggerClassName}
      >
        {children}
      </TooltipTriggerWrapper>
      <TooltipOverlay
        open={open}
        mounted={mounted}
        positionRef={positionRef}
        coords={coords}
        side={side}
        align={align}
        tooltipId={tooltipId}
        className={className}
        content={content}
      />
    </>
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
