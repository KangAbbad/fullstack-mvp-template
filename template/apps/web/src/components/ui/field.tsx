import { cva, type VariantProps } from 'class-variance-authority'
import {
  cloneElement,
  isValidElement,
  useId,
  useMemo,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { getFieldErrorMessages, type FieldErrorInput } from '@/lib/form'
import { cn } from '@/lib/utils'

export type FieldSetProps = ComponentProps<'fieldset'>

export function FieldSet({ className, ...props }: FieldSetProps) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn(
        'flex flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3',
        className,
      )}
      {...props}
    />
  )
}

export type FieldLegendProps = ComponentProps<'legend'> & {
  variant?: 'legend' | 'label'
}

export function FieldLegend({ className, variant = 'legend', ...props }: FieldLegendProps) {
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        'mb-2.5 font-semibold text-foreground data-[variant=label]:text-sm data-[variant=legend]:text-base',
        className,
      )}
      {...props}
    />
  )
}

export type FieldGroupProps = ComponentProps<'div'>

export function FieldGroup({ className, ...props }: FieldGroupProps) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        'group/field-group @container/field-group flex w-full flex-col gap-5 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4',
        className,
      )}
      {...props}
    />
  )
}

const fieldVariants = cva('group/field flex w-full gap-2 data-[invalid=true]:text-destructive', {
  variants: {
    orientation: {
      vertical: 'flex-col *:w-full [&>.sr-only]:w-auto',
      horizontal:
        'flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px',
      responsive:
        'flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px',
    },
  },
  defaultVariants: {
    orientation: 'vertical',
  },
})

export type FieldProps = ComponentProps<'div'> & VariantProps<typeof fieldVariants>

export function Field({ className, orientation = 'vertical', ...props }: FieldProps) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  )
}

export type FieldContentProps = ComponentProps<'div'>

export function FieldContent({ className, ...props }: FieldContentProps) {
  return (
    <div
      data-slot="field-content"
      className={cn('group/field-content flex flex-1 flex-col gap-0.5 leading-snug', className)}
      {...props}
    />
  )
}

export type FieldLabelProps = ComponentProps<typeof Label>

export function FieldLabel({ className, required, ...props }: FieldLabelProps) {
  return (
    <Label
      data-slot="field-label"
      required={required}
      className={cn(
        'group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50 group-data-[invalid=true]/field:text-destructive has-data-checked:border-primary/30 has-data-checked:bg-primary/5 has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:rounded-tactile has-[>[data-slot=field]]:border has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-muted/50 has-[>[data-slot=field]]:has-[:focus-visible]:border-ring has-[>[data-slot=field]]:has-[:focus-visible]:ring-2 has-[>[data-slot=field]]:has-[:focus-visible]:ring-ring/25 *:data-[slot=field]:p-3 dark:has-data-checked:border-primary/20 dark:has-data-checked:bg-primary/10',
        required && 'block',
        className,
      )}
      {...props}
    />
  )
}

export type FieldTitleProps = ComponentProps<'div'>

export function FieldTitle({ className, ...props }: FieldTitleProps) {
  return (
    <div
      data-slot="field-label"
      className={cn(
        'flex w-fit items-center gap-2 text-sm leading-snug font-semibold text-foreground group-data-[disabled=true]/field:opacity-50 group-data-[invalid=true]/field:text-destructive',
        className,
      )}
      {...props}
    />
  )
}

export type FieldDescriptionProps = ComponentProps<'p'>

export function FieldDescription({ className, ...props }: FieldDescriptionProps) {
  return (
    <p
      data-slot="field-description"
      className={cn(
        'text-left text-sm leading-normal font-normal text-muted-foreground group-has-data-[orientation=horizontal]/field:text-balance [[data-variant=legend]+&]:-mt-1.5',
        'last:mt-0 nth-last-2:-mt-1',
        '[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary',
        className,
      )}
      {...props}
    />
  )
}

export type FieldSeparatorProps = ComponentProps<'div'> & {
  children?: ReactNode
}

export function FieldSeparator({ children, className, ...props }: FieldSeparatorProps) {
  return (
    <div
      data-slot="field-separator"
      data-content={!!children}
      className={cn(
        'relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2',
        className,
      )}
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {children && (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-muted-foreground"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      )}
    </div>
  )
}

export type FieldErrorProps = ComponentProps<'div'> & {
  errors?: ReadonlyArray<FieldErrorInput>
}

export function FieldError({ className, children, errors, ...props }: FieldErrorProps) {
  const content = useMemo(() => {
    if (children) {
      return children
    }

    const uniqueMessages = getFieldErrorMessages(errors)
    if (uniqueMessages.length === 0) {
      return null
    }

    if (uniqueMessages.length === 1) {
      return uniqueMessages[0]
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueMessages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    )
  }, [children, errors])

  if (!content) {
    return null
  }

  return (
    <div
      role="alert"
      data-slot="field-error"
      className={cn('text-sm font-medium text-destructive', className)}
      {...props}
    >
      {content}
    </div>
  )
}

type ControlProps = {
  id?: string
  'aria-required'?: boolean
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

const LABELABLE_TAGS = new Set(['input', 'select', 'textarea', 'button'])

function childAcceptsFieldId(child: ReactElement<ControlProps>): boolean {
  if (typeof child.type !== 'string') return true
  return LABELABLE_TAGS.has(child.type)
}

export type FormFieldProps = {
  label: string
  htmlFor?: string
  required?: boolean
  helperText?: string
  error?: string
  className?: string
  children: ReactElement<ControlProps> | ReactNode
}

/**
 * @deprecated Temporary wrapper retained until Wave 2 migrates all forms to shadcn Field primitives.
 */
export function FormField({
  label,
  htmlFor,
  required = false,
  helperText,
  error,
  className,
  children,
}: FormFieldProps) {
  const generatedId = useId()
  const fieldId = htmlFor ?? generatedId
  const helperId = helperText ? `${fieldId}-helper` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [helperId, errorId].filter(Boolean).join(' ') || undefined

  const control =
    isValidElement<ControlProps>(children) && childAcceptsFieldId(children)
      ? cloneElement(children, {
          id: children.props.id ?? fieldId,
          'aria-required': required ? true : children.props['aria-required'],
          'aria-invalid': error ? true : children.props['aria-invalid'],
          'aria-describedby':
            [children.props['aria-describedby'], describedBy].filter(Boolean).join(' ') ||
            undefined,
        })
      : children

  const helperNode = helperText ? (
    <p id={helperId} className="text-sm font-medium text-muted-foreground">
      {helperText}
    </p>
  ) : null
  const errorNode = error ? (
    <p id={errorId} className="text-sm font-medium text-destructive" role="alert">
      {error}
    </p>
  ) : null

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={fieldId} required={required}>
        {label}
      </Label>
      {control}
      {helperNode}
      {errorNode}
    </div>
  )
}

export type FormErrorAlertProps = {
  message: string | null | undefined
  className?: string
}

/**
 * Accessible form-level error alert banner that renders nothing when message is empty.
 */
export function FormErrorAlert({ message, className }: FormErrorAlertProps) {
  if (!message) return null

  return (
    <div
      role="alert"
      className={cn(
        'rounded-xl border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm font-medium text-destructive',
        className,
      )}
    >
      {message}
    </div>
  )
}
