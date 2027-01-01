/**
 * Helpers for @tanstack/react-form + zod/v4-mini Standard Schema validation.
 */

export type FieldErrorInput = { message?: string } | string | undefined

export type FieldInvalidMeta = {
  isTouched: boolean
  isValid: boolean
}

/**
 * Extracts a trimmed error message string from a Standard Schema issue or string error.
 */
export function getFieldErrorMessage(error: unknown): string | undefined {
  if (typeof error === 'string') {
    const trimmed = error.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') {
      const trimmed = message.trim()
      return trimmed.length > 0 ? trimmed : undefined
    }
  }
  return undefined
}

/**
 * Returns deduplicated, non-empty error messages preserving first-seen order.
 */
export function getFieldErrorMessages(errors: ReadonlyArray<unknown> | undefined): string[] {
  if (!errors?.length) return []
  const seen = new Set<string>()
  const messages: string[] = []
  for (const error of errors) {
    const message = getFieldErrorMessage(error)
    if (message && !seen.has(message)) {
      seen.add(message)
      messages.push(message)
    }
  }
  return messages
}

/**
 * Joins deduplicated field validation errors into one display string, or undefined if none.
 */
export function formatFieldErrors(
  errors: ReadonlyArray<unknown> | undefined,
  separator = ', ',
): string | undefined {
  const messages = getFieldErrorMessages(errors)
  return messages.length > 0 ? messages.join(separator) : undefined
}

/**
 * Returns true when a TanStack Form field should display an invalid state.
 * Works for onChange, onBlur, and onSubmit since `form.handleSubmit()` marks
 * all mounted fields as touched before running submit validators.
 */
export function isFieldInvalid(meta: FieldInvalidMeta): boolean {
  return meta.isTouched && !meta.isValid
}
