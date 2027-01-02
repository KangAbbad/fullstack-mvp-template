import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { CheckIcon, ChevronsUpDownIcon, SearchIcon } from 'lucide-react'
import {
  useMemo,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type Ref,
} from 'react'
import { cn } from '@/lib/utils'

const emptySubscribe = () => () => {}

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
}

const COMBOBOX_TRIGGER_CLASS =
  'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-tactile border border-input bg-card px-3.5 py-2 text-left text-sm leading-5 font-medium text-foreground transition-colors hover:border-foreground/40 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted/60 disabled:opacity-60 aria-[invalid=true]:border-destructive aria-[invalid=true]:hover:border-destructive aria-[invalid=true]:focus-visible:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/25'

const COMBOBOX_CONTENT_CLASS =
  'group/combobox-content relative flex max-h-(--available-height) max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) flex-col overflow-hidden rounded-tactile border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_16px_40px_rgba(14,15,12,0.16)] duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95'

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
      className={cn(COMBOBOX_TRIGGER_CLASS, className)}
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
      className={cn(COMBOBOX_CONTENT_CLASS, className)}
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

function normalizeAriaBoolean(val: boolean | 'true' | 'false' | undefined): 'true' | undefined {
  return val === true || val === 'true' ? 'true' : undefined
}

function matchComboboxOption(option: ComboboxOption, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase()
  if (normalizedQuery.length === 0) return true
  return (
    option.label.toLowerCase().includes(normalizedQuery) ||
    Boolean(option.keywords?.some((keyword) => keyword.toLowerCase().includes(normalizedQuery)))
  )
}

function ComboboxSsrPopup({
  options,
  value,
  searchable,
  searchPlaceholder,
  emptyMessage,
  contentClassName,
  ariaLabel,
  ariaLabelledBy,
}: {
  options: readonly ComboboxOption[]
  value: string
  searchable: boolean
  searchPlaceholder: string
  emptyMessage: string
  contentClassName?: string
  ariaLabel?: string
  ariaLabelledBy?: string
}) {
  return (
    <div data-slot="combobox-positioner" className="absolute z-60 mt-1.5 w-full">
      <ComboboxContent data-side="bottom" data-open="" className={contentClassName}>
        {searchable ? (
          <ComboboxInput
            defaultValue=""
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
        ) : null}
        <ComboboxList aria-labelledby={ariaLabelledBy} aria-label={ariaLabel}>
          {options.length === 0 ? (
            <ComboboxEmpty>{emptyMessage}</ComboboxEmpty>
          ) : (
            options.map((option) => (
              <ComboboxItem
                key={option.value}
                selected={option.value === value}
                disabled={option.disabled}
              >
                {option.label}
              </ComboboxItem>
            ))
          )}
        </ComboboxList>
      </ComboboxContent>
    </div>
  )
}

function ComboboxPortalPopup({
  searchable,
  searchPlaceholder,
  emptyMessage,
  contentClassName,
  ariaLabel,
  ariaLabelledBy,
}: {
  searchable: boolean
  searchPlaceholder: string
  emptyMessage: string
  contentClassName?: string
  ariaLabel?: string
  ariaLabelledBy?: string
}) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        data-slot="combobox-positioner"
        side="bottom"
        sideOffset={6}
        align="start"
        className="isolate z-60"
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          initialFocus={searchable ? undefined : true}
          className={cn(COMBOBOX_CONTENT_CLASS, contentClassName)}
        >
          {searchable ? (
            <div className="mb-1 flex items-center gap-2 border-b border-border px-2.5 pb-1.5">
              <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <ComboboxPrimitive.Input
                data-slot="combobox-input"
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
          ) : null}
          <ComboboxPrimitive.Empty
            data-slot="combobox-empty"
            className="hidden px-3 py-6 text-center text-sm text-muted-foreground group-data-empty/combobox-content:block"
          >
            {emptyMessage}
          </ComboboxPrimitive.Empty>
          <ComboboxPrimitive.List
            data-slot="combobox-list"
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabel}
            className="max-h-60 scroll-fade-y overflow-y-auto py-0.5 outline-none data-empty:hidden"
          >
            {(option: ComboboxOption) => (
              <ComboboxPrimitive.Item
                key={option.value}
                value={option}
                disabled={option.disabled}
                data-slot="combobox-item"
                className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-tactile px-3 py-2 text-left text-sm transition-colors outline-none select-none data-highlighted:bg-accent data-highlighted:text-foreground data-selected:font-semibold data-disabled:cursor-not-allowed data-disabled:opacity-50"
              >
                <span className="truncate">{option.label}</span>
                <ComboboxPrimitive.ItemIndicator className="flex shrink-0 items-center">
                  <CheckIcon className="size-4 text-primary" aria-hidden="true" />
                </ComboboxPrimitive.ItemIndicator>
              </ComboboxPrimitive.Item>
            )}
          </ComboboxPrimitive.List>
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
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
  const mounted = useIsClient()
  const isSsrOpen = defaultOpen && !disabled
  const resolvedAriaRequired = normalizeAriaBoolean(ariaRequired)
  const resolvedAriaInvalid = normalizeAriaBoolean(ariaInvalid)

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  )

  return (
    <div className={cn('relative w-full', !mounted && isSsrOpen && 'z-60')}>
      {name ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
      <ComboboxPrimitive.Root<ComboboxOption>
        id={id}
        items={options}
        value={selectedOption}
        disabled={disabled}
        required={resolvedAriaRequired === 'true'}
        defaultOpen={defaultOpen}
        autoHighlight={searchable}
        filter={searchable ? matchComboboxOption : null}
        itemToStringLabel={(option) => option.label}
        itemToStringValue={(option) => option.value}
        isItemEqualToValue={(item, candidate) => item.value === candidate.value}
        onValueChange={(nextOption) => {
          if (nextOption && !nextOption.disabled) {
            onValueChange(nextOption.value)
          }
        }}
      >
        <ComboboxPrimitive.Trigger
          ref={ref}
          id={id}
          data-slot="combobox-trigger"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          aria-invalid={resolvedAriaInvalid}
          aria-required={resolvedAriaRequired}
          className={cn(COMBOBOX_TRIGGER_CLASS, className)}
        >
          <span className={cn('min-w-0 truncate', !selectedOption && 'text-muted-foreground')}>
            {selectedOption ? (selectedOption.triggerLabel ?? selectedOption.label) : placeholder}
          </span>
          <ChevronsUpDownIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </ComboboxPrimitive.Trigger>

        {!mounted ? (
          isSsrOpen ? (
            <ComboboxSsrPopup
              options={options}
              value={value}
              searchable={searchable}
              searchPlaceholder={searchPlaceholder}
              emptyMessage={emptyMessage}
              contentClassName={contentClassName}
              ariaLabel={ariaLabel}
              ariaLabelledBy={ariaLabelledBy}
            />
          ) : null
        ) : (
          <ComboboxPortalPopup
            searchable={searchable}
            searchPlaceholder={searchPlaceholder}
            emptyMessage={emptyMessage}
            contentClassName={contentClassName}
            ariaLabel={ariaLabel}
            ariaLabelledBy={ariaLabelledBy}
          />
        )}
      </ComboboxPrimitive.Root>
    </div>
  )
}
