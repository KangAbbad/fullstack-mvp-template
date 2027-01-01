import { CheckIcon, ChevronsUpDownIcon, SearchIcon } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type Ref,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect
const emptySubscribe = () => () => {}

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
}

function composeRefs<T>(...refs: Array<Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (!ref) continue
      if (typeof ref === 'function') {
        ref(node)
      } else {
        ;(ref as { current: T | null }).current = node
      }
    }
  }
}

export type ComboboxOption = {
  value: string
  label: string
  disabled?: boolean
  keywords?: string[]
  /** Compact label shown on the closed trigger; falls back to `label`. */
  triggerLabel?: string
}

export type ComboboxTriggerProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>
}

export function ComboboxTrigger({
  className,
  type,
  children,
  ref,
  ...props
}: ComboboxTriggerProps) {
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      role="combobox"
      data-slot="combobox-trigger"
      className={cn(
        'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-tactile border border-input bg-card px-3.5 py-2 text-left text-sm leading-5 font-medium text-foreground transition-colors hover:border-foreground/40 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted/60 disabled:opacity-60 aria-[invalid=true]:border-destructive aria-[invalid=true]:hover:border-destructive aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/25',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export type ComboboxContentProps = HTMLAttributes<HTMLDivElement> & {
  ref?: Ref<HTMLDivElement>
}

export function ComboboxContent({ className, ref, ...props }: ComboboxContentProps) {
  return (
    <div
      ref={ref}
      data-slot="combobox-content"
      className={cn(
        'rounded-tactile border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_16px_40px_rgba(14,15,12,0.16)] duration-150 outline-none data-[side=bottom]:origin-top data-[side=top]:origin-bottom data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:[animation-fill-mode:forwards] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:data-[side=bottom]:slide-in-from-top-2 data-[state=open]:data-[side=left]:slide-in-from-right-2 data-[state=open]:data-[side=right]:slide-in-from-left-2 data-[state=open]:data-[side=top]:slide-in-from-bottom-2 motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  )
}

export type ComboboxInputProps = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>
}

export function ComboboxInput({ className, ref, ...props }: ComboboxInputProps) {
  return (
    <div className="mb-1 flex items-center gap-2 border-b border-border px-2.5 pb-1.5">
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        ref={ref}
        type="text"
        role="searchbox"
        data-slot="combobox-input"
        className={cn(
          'h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none',
          className,
        )}
        {...props}
      />
    </div>
  )
}

export type ComboboxListProps = HTMLAttributes<HTMLDivElement> & {
  ref?: Ref<HTMLDivElement>
}

export function ComboboxList({ className, ref, ...props }: ComboboxListProps) {
  return (
    <div
      ref={ref}
      role="listbox"
      data-slot="combobox-list"
      className={cn('max-h-60 scroll-fade-y overflow-y-auto py-0.5 outline-none', className)}
      {...props}
    />
  )
}

export type ComboboxItemProps = HTMLAttributes<HTMLDivElement> & {
  selected?: boolean
  highlighted?: boolean
  disabled?: boolean
  ref?: Ref<HTMLDivElement>
}

export function ComboboxItem({
  selected = false,
  highlighted = false,
  disabled = false,
  className,
  children,
  ref,
  ...props
}: ComboboxItemProps) {
  const selectedIndicator = selected ? (
    <CheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
  ) : null

  return (
    <div
      ref={ref}
      role="option"
      data-slot="combobox-item"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-highlighted={highlighted ? 'true' : undefined}
      className={cn(
        'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-tactile px-3 py-2 text-left text-sm transition-colors select-none',
        highlighted && !disabled && 'bg-accent text-foreground',
        selected && 'font-semibold text-foreground',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      {selectedIndicator}
    </div>
  )
}

export type ComboboxEmptyProps = HTMLAttributes<HTMLDivElement>

export function ComboboxEmpty({ className, ...props }: ComboboxEmptyProps) {
  return (
    <div
      data-slot="combobox-empty"
      className={cn('px-3 py-6 text-center text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export type ComboboxProps = {
  options: readonly ComboboxOption[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  id?: string
  name?: string
  disabled?: boolean
  className?: string
  contentClassName?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-required'?: boolean | 'true' | 'false'
  searchable?: boolean
  defaultOpen?: boolean
  ref?: Ref<HTMLButtonElement>
}

const VIEWPORT_PADDING = 8
const SIDE_OFFSET = 6

function findNextEnabledIndex(
  options: readonly ComboboxOption[],
  startIndex: number,
  direction: 1 | -1,
): number {
  if (options.length === 0) return -1
  for (let step = 1; step <= options.length; step++) {
    const idx = (startIndex + direction * step + options.length) % options.length
    if (!options[idx]?.disabled) return idx
  }
  return -1
}

function findFirstEnabledIndex(options: readonly ComboboxOption[]): number {
  return options.findIndex((option) => !option.disabled)
}

function findLastEnabledIndex(options: readonly ComboboxOption[]): number {
  for (let idx = options.length - 1; idx >= 0; idx--) {
    if (!options[idx]?.disabled) return idx
  }
  return -1
}

type ComboboxCoords = {
  top: number
  left: number
  minWidth: number
  side: 'top' | 'bottom'
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function normalizeAriaBoolean(val: boolean | 'true' | 'false' | undefined): 'true' | undefined {
  return val === true || val === 'true' ? 'true' : undefined
}

function filterComboboxOptions(
  options: readonly ComboboxOption[],
  query: string,
  searchable: boolean,
): readonly ComboboxOption[] {
  const normalizedQuery = query.trim().toLowerCase()
  if (!searchable || normalizedQuery.length === 0) return options
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(normalizedQuery) ||
      option.keywords?.some((keyword) => keyword.toLowerCase().includes(normalizedQuery)),
  )
}

function resolveInitialOptionIndex(
  options: readonly ComboboxOption[],
  value: string,
  initialHighlight: 'selected' | 'first' | 'last',
): number {
  if (initialHighlight === 'last') return findLastEnabledIndex(options)
  if (initialHighlight === 'first') return findFirstEnabledIndex(options)
  const selectedIdx = options.findIndex((option) => option.value === value && !option.disabled)
  return selectedIdx >= 0 ? selectedIdx : findFirstEnabledIndex(options)
}

function computeComboboxCoords(
  triggerEl: HTMLButtonElement,
  positionEl: HTMLDivElement,
  lockedSide: 'top' | 'bottom' | null,
): ComboboxCoords {
  const triggerRect = triggerEl.getBoundingClientRect()
  const contentWidth = positionEl.offsetWidth
  const contentHeight = positionEl.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight

  const spaceBelow = vh - triggerRect.bottom - SIDE_OFFSET - VIEWPORT_PADDING
  const spaceAbove = triggerRect.top - SIDE_OFFSET - VIEWPORT_PADDING

  const side: 'top' | 'bottom' =
    lockedSide ?? (contentHeight > spaceBelow && spaceAbove > spaceBelow ? 'top' : 'bottom')

  const rawTop =
    side === 'bottom'
      ? triggerRect.bottom + SIDE_OFFSET
      : triggerRect.top - contentHeight - SIDE_OFFSET
  const maxTop = Math.max(VIEWPORT_PADDING, vh - contentHeight - VIEWPORT_PADDING)
  const top = Math.min(Math.max(VIEWPORT_PADDING, rawTop), maxTop)

  const maxLeft = Math.max(VIEWPORT_PADDING, vw - contentWidth - VIEWPORT_PADDING)
  const left = Math.min(Math.max(VIEWPORT_PADDING, triggerRect.left), maxLeft)

  return { top, left, minWidth: triggerRect.width, side }
}

function useComboboxPositioning(options: {
  isOpen: boolean
  mounted: boolean
  triggerRef: RefObject<HTMLButtonElement | null>
  positionRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
}) {
  const { isOpen, mounted, triggerRef, positionRef, contentRef } = options
  const [coords, setCoords] = useState<ComboboxCoords | null>(null)
  const lockedSideRef = useRef<'top' | 'bottom' | null>(null)

  const clearPosition = useCallback(() => {
    lockedSideRef.current = null
    setCoords(null)
  }, [])

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined') return
    const triggerEl = triggerRef.current
    const positionEl = positionRef.current ?? contentRef.current
    if (!triggerEl || !positionEl) return

    const next = computeComboboxCoords(triggerEl, positionEl, lockedSideRef.current)
    if (!lockedSideRef.current) {
      lockedSideRef.current = next.side
    }

    setCoords((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.minWidth === next.minWidth &&
      prev.side === next.side
        ? prev
        : next,
    )
  }, [contentRef, positionRef, triggerRef])

  useIsomorphicLayoutEffect(() => {
    if (!isOpen || !mounted) return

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
  }, [isOpen, mounted, positionRef, triggerRef, updatePosition])

  return { coords, clearPosition }
}

function useComboboxDismissEffects(options: {
  isOpen: boolean
  triggerRef: RefObject<HTMLButtonElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  closePopup: (restoreFocus?: boolean) => void
}) {
  const { isOpen, triggerRef, contentRef, closePopup } = options

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return

    const closeOnDocumentEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        closePopup(true)
      }
    }

    const closeOnOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (triggerRef.current?.contains(target)) return
      if (contentRef.current?.contains(target)) return
      closePopup(false)
    }

    document.addEventListener('keydown', closeOnDocumentEscape, true)
    document.addEventListener('pointerdown', closeOnOutsidePointerDown, true)
    return () => {
      document.removeEventListener('keydown', closeOnDocumentEscape, true)
      document.removeEventListener('pointerdown', closeOnOutsidePointerDown, true)
    }
  }, [closePopup, contentRef, isOpen, triggerRef])
}

function buildPopupStyle(
  mounted: boolean,
  activeCoords: ComboboxCoords | null,
  isClosing: boolean,
) {
  if (!mounted) return undefined
  return {
    position: 'fixed' as const,
    top: activeCoords?.top ?? -9999,
    left: activeCoords?.left ?? -9999,
    minWidth: activeCoords?.minWidth,
    maxWidth: 'calc(100vw - 16px)',
    visibility: (activeCoords ? 'visible' : 'hidden') as 'visible' | 'hidden',
    pointerEvents: isClosing ? ('none' as const) : undefined,
  }
}

function ComboboxPopupLayer({
  shouldRender,
  mounted,
  isClosing,
  coords,
  positionRef,
  contentRef,
  inputRef,
  listboxRef,
  contentClassName,
  searchable,
  query,
  searchPlaceholder,
  listboxId,
  activeOptionId,
  ariaLabelledBy,
  ariaLabel,
  emptyMessage,
  filteredOptions,
  value,
  activeIndex,
  onQueryChange,
  onOptionKeyDown,
  onHoverIndex,
  onSelectValue,
  onFinishClosing,
}: {
  shouldRender: boolean
  mounted: boolean
  isClosing: boolean
  coords: ComboboxCoords | null
  positionRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  inputRef: RefObject<HTMLInputElement | null>
  listboxRef: RefObject<HTMLDivElement | null>
  contentClassName?: string
  searchable: boolean
  query: string
  searchPlaceholder: string
  listboxId: string
  activeOptionId?: string
  ariaLabelledBy?: string
  ariaLabel?: string
  emptyMessage: string
  filteredOptions: readonly ComboboxOption[]
  value: string
  activeIndex: number
  onQueryChange: (nextQuery: string) => void
  onOptionKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
  onHoverIndex: (index: number) => void
  onSelectValue: (nextValue: string) => void
  onFinishClosing: () => void
}) {
  if (!shouldRender) return null

  const isPositioned = !mounted || Boolean(coords)
  const popupState = isClosing ? 'closed' : isPositioned ? 'open' : undefined

  const popup = (
    <div
      ref={positionRef}
      data-slot="combobox-positioner"
      className={cn('z-60', !mounted && 'absolute mt-1.5 w-full')}
      style={buildPopupStyle(mounted, coords, isClosing)}
    >
      <ComboboxContent
        ref={contentRef}
        data-side={coords?.side ?? 'bottom'}
        data-state={popupState}
        className={cn(!isPositioned && 'opacity-0', contentClassName)}
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget) return
          if (isClosing) onFinishClosing()
        }}
      >
        {searchable ? (
          <ComboboxInput
            ref={inputRef}
            value={query}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onOptionKeyDown}
          />
        ) : null}

        <ComboboxList
          ref={listboxRef}
          id={listboxId}
          tabIndex={searchable ? -1 : 0}
          aria-labelledby={ariaLabelledBy}
          aria-label={ariaLabel}
          aria-activedescendant={!searchable ? activeOptionId : undefined}
          onKeyDown={!searchable ? onOptionKeyDown : undefined}
        >
          {filteredOptions.length === 0 ? (
            <ComboboxEmpty>{emptyMessage}</ComboboxEmpty>
          ) : (
            filteredOptions.map((option, index) => (
              <ComboboxItem
                key={option.value}
                id={`${listboxId}-option-${index}`}
                selected={option.value === value}
                highlighted={index === activeIndex}
                disabled={option.disabled}
                onMouseEnter={() => {
                  if (!option.disabled) onHoverIndex(index)
                }}
                onClick={() => {
                  if (!option.disabled) onSelectValue(option.value)
                }}
              >
                {option.label}
              </ComboboxItem>
            ))
          )}
        </ComboboxList>
      </ComboboxContent>
    </div>
  )

  return mounted && typeof document !== 'undefined' ? createPortal(popup, document.body) : popup
}

export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = 'Pilih opsi...',
  searchPlaceholder = 'Cari...',
  emptyMessage = 'Tidak ditemukan.',
  id,
  name,
  disabled = false,
  className,
  contentClassName,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  searchable = true,
  defaultOpen = false,
  ref,
}: ComboboxProps) {
  const [open, setOpen] = useState(defaultOpen)
  const [isClosing, setIsClosing] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const mounted = useIsClient()

  const listboxId = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const positionRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listboxRef = useRef<HTMLDivElement | null>(null)
  const hasFocusedPopupRef = useRef(false)

  const isOpen = open && !disabled
  const shouldRenderPopup = isOpen || (mounted && isClosing)

  const { coords, clearPosition } = useComboboxPositioning({
    isOpen,
    mounted,
    triggerRef,
    positionRef,
    contentRef,
  })

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  )

  const filteredOptions = useMemo(
    () => filterComboboxOptions(options, query, searchable),
    [options, query, searchable],
  )

  const openPopup = useCallback(
    (initialHighlight: 'selected' | 'first' | 'last' = 'selected') => {
      if (disabled) return
      setQuery('')
      setActiveIndex(resolveInitialOptionIndex(options, value, initialHighlight))
      setIsClosing(false)
      setOpen(true)
    },
    [disabled, options, value],
  )

  const finishClosing = useCallback(() => {
    setIsClosing(false)
    clearPosition()
  }, [clearPosition])

  const closePopup = useCallback(
    (restoreFocus = false) => {
      if (mounted && open && coords && !prefersReducedMotion()) {
        setIsClosing(true)
      } else {
        finishClosing()
      }
      setOpen(false)
      setQuery('')
      if (restoreFocus) {
        triggerRef.current?.focus()
      }
    },
    [coords, finishClosing, mounted, open],
  )

  const selectOption = useCallback(
    (nextValue: string) => {
      onValueChange(nextValue)
      closePopup(true)
    },
    [closePopup, onValueChange],
  )

  useEffect(() => {
    if (!isClosing || typeof window === 'undefined') return
    const timer = window.setTimeout(() => finishClosing(), 200)
    return () => window.clearTimeout(timer)
  }, [finishClosing, isClosing])

  useEffect(() => {
    if (!isOpen) {
      hasFocusedPopupRef.current = false
      return
    }
    if (!coords || hasFocusedPopupRef.current) return
    hasFocusedPopupRef.current = true
    const focusTarget = searchable ? inputRef.current : listboxRef.current
    focusTarget?.focus({ preventScroll: true })
  }, [coords, isOpen, searchable])

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return
    const activeEl = listboxRef.current?.querySelector<HTMLElement>(
      `#${CSS.escape(`${listboxId}-option-${activeIndex}`)}`,
    )
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [isOpen, activeIndex, listboxId])

  useComboboxDismissEffects({ isOpen, triggerRef, contentRef, closePopup })

  const togglePopup = () => {
    if (disabled) return
    if (isOpen) {
      closePopup(false)
    } else {
      openPopup('selected')
    }
  }

  const openPopupOnTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!isOpen) openPopup('first')
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) openPopup('last')
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      togglePopup()
    }
  }

  const navigateOptionsOnKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const handlers: Record<string, () => void> = {
      ArrowDown: () => {
        event.preventDefault()
        setActiveIndex((prev) => findNextEnabledIndex(filteredOptions, prev, 1))
      },
      ArrowUp: () => {
        event.preventDefault()
        setActiveIndex((prev) =>
          prev < 0
            ? findLastEnabledIndex(filteredOptions)
            : findNextEnabledIndex(filteredOptions, prev, -1),
        )
      },
      Home: () => {
        if (searchable) return
        event.preventDefault()
        setActiveIndex(findFirstEnabledIndex(filteredOptions))
      },
      End: () => {
        if (searchable) return
        event.preventDefault()
        setActiveIndex(findLastEnabledIndex(filteredOptions))
      },
      Enter: () => {
        event.preventDefault()
        const activeOption = filteredOptions[activeIndex]
        if (activeOption && !activeOption.disabled) selectOption(activeOption.value)
      },
      Escape: () => {
        event.preventDefault()
        event.stopPropagation()
        closePopup(true)
      },
      Tab: () => closePopup(false),
    }
    handlers[event.key]?.()
  }

  const activeOptionId =
    isOpen && activeIndex >= 0 && filteredOptions[activeIndex]
      ? `${listboxId}-option-${activeIndex}`
      : undefined

  return (
    <div className={cn('relative w-full', !mounted && isOpen && 'z-60')}>
      {name ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
      <ComboboxTrigger
        ref={composeRefs(triggerRef, ref)}
        id={id}
        data-state={isOpen ? 'open' : 'closed'}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={normalizeAriaBoolean(ariaInvalid)}
        aria-required={normalizeAriaBoolean(ariaRequired)}
        disabled={disabled}
        className={className}
        onClick={togglePopup}
        onKeyDown={openPopupOnTriggerKeyDown}
      >
        <span className={cn('min-w-0 truncate', !selectedOption && 'text-muted-foreground')}>
          {selectedOption ? (selectedOption.triggerLabel ?? selectedOption.label) : placeholder}
        </span>
        <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </ComboboxTrigger>

      <ComboboxPopupLayer
        shouldRender={shouldRenderPopup}
        mounted={mounted}
        isClosing={isClosing}
        coords={coords}
        positionRef={positionRef}
        contentRef={contentRef}
        inputRef={inputRef}
        listboxRef={listboxRef}
        contentClassName={contentClassName}
        searchable={searchable}
        query={query}
        searchPlaceholder={searchPlaceholder}
        listboxId={listboxId}
        activeOptionId={activeOptionId}
        ariaLabelledBy={ariaLabelledBy}
        ariaLabel={ariaLabel}
        emptyMessage={emptyMessage}
        filteredOptions={filteredOptions}
        value={value}
        activeIndex={activeIndex}
        onQueryChange={(nextQuery) => {
          setQuery(nextQuery)
          setActiveIndex(
            findFirstEnabledIndex(filterComboboxOptions(options, nextQuery, searchable)),
          )
        }}
        onOptionKeyDown={navigateOptionsOnKeyDown}
        onHoverIndex={setActiveIndex}
        onSelectValue={selectOption}
        onFinishClosing={finishClosing}
      />
    </div>
  )
}
