import type { MeResponseDTO, RoleDTO } from '@starter/shared/auth'
import { CreateOrganizationInputSchema } from '@starter/shared/contracts'
import { getMessages, type AppLocale } from '@starter/shared/i18n'
import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Building2Icon, ShieldAlertIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel, FormErrorAlert } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { activeRole, can, routeAccess, type AppAction } from '@/lib/access'
import { signOut } from '@/lib/auth-client'
import { isFieldInvalid } from '@/lib/form'
import { appLocale } from '@/lib/login'
import { SessionExpiredError, clearCachedMeSnapshot, meQueryOptions } from '@/lib/me'
import { createOrganizationAndRefresh } from '@/lib/organizations'
import { ApiClientRequestError } from '@/services/http'
import { profileStore } from '@/stores/profile'
import { toast } from '@/stores/toast'

export function Can({
  role,
  action,
  children,
}: {
  role: RoleDTO | null
  action: AppAction
  children: ReactNode
}) {
  if (!can(role, action)) return null
  return children
}

export function RequireRole({
  role,
  action,
  children,
}: {
  role: RoleDTO | null
  action: AppAction
  children: ReactNode
}) {
  if (!can(role, action)) return <Forbidden />
  return children
}

export type OrganizationNameValidationResult =
  { success: true; name: string } | { success: false; error: string }

/** Validates organization name client-side against `CreateOrganizationInputSchema`. */
export function validateOrganizationName(
  rawName: string,
  locale: AppLocale = appLocale,
): OrganizationNameValidationResult {
  const messages = getMessages(locale)
  const parsed = CreateOrganizationInputSchema.safeParse({ name: rawName })
  if (parsed.success) {
    return { success: true, name: parsed.data.name }
  }

  const trimmed = rawName.trim()
  if (trimmed.length === 0) {
    return { success: false, error: messages.organization.nameRequired }
  }
  if (trimmed.length > 120) {
    return { success: false, error: messages.organization.nameTooLong }
  }

  return {
    success: false,
    error: parsed.error.issues[0]?.message ?? messages.api.validation,
  }
}

export type OrganizationCreationSubmitResult =
  { ok: true } | { ok: false; fieldError?: string; formError?: string; sessionExpired?: boolean }

/** Validates and submits organization creation, refreshing `['me']` and showing a success toast. */
export async function submitOrganizationCreation({
  rawName,
  queryClient,
  locale = appLocale,
  pathname,
}: {
  rawName: string
  queryClient: QueryClient
  locale?: AppLocale
  pathname?: string
}): Promise<OrganizationCreationSubmitResult> {
  const messages = getMessages(locale)
  const validation = validateOrganizationName(rawName, locale)
  if (!validation.success) {
    return { ok: false, fieldError: validation.error }
  }

  try {
    await createOrganizationAndRefresh({
      name: validation.name,
      queryClient,
      pathname,
    })
    toast.success(messages.onboarding.successToast)
    return { ok: true }
  } catch (error) {
    if (
      error instanceof SessionExpiredError ||
      (error instanceof ApiClientRequestError && error.status === 401)
    ) {
      return { ok: false, sessionExpired: true }
    }
    const formError =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : messages.onboarding.errorFallback
    return { ok: false, formError }
  }
}

/** Clears cached `/me`, invalidates and fetches `['me']`, and syncs `profileStore`. */
export async function refreshOnboardingAccess({
  queryClient,
  pathname,
}: {
  queryClient: QueryClient
  pathname?: string
}) {
  clearCachedMeSnapshot()
  await queryClient.invalidateQueries({ queryKey: ['me'] })
  const me = await queryClient.fetchQuery(meQueryOptions())
  const role = activeRole(me)
  const resolvedPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  profileStore.current.set({
    me,
    role,
    access: routeAccess(role, resolvedPath),
  })
  return { me, role }
}

/** Signs out from an organization-less session while preserving profile cache cleanup. */
export async function signOutFromOnboarding({
  queryClient,
  navigate,
}: {
  queryClient: QueryClient
  navigate: (opts: {
    to: '/login'
    search?: { reason?: 'session-expired' }
    replace?: boolean
  }) => Promise<unknown>
}) {
  try {
    await signOut({ keepProfile: true })
    queryClient.clear()
    await navigate({ to: '/login', replace: true })
  } finally {
    profileStore.current.set(null)
  }
}

export function OrganizationOnboarding({
  me,
  standalone = false,
}: { me?: MeResponseDTO; standalone?: boolean } = {}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const orgNameInputId = useId()
  const messages = getMessages(appLocale)
  const copy = messages.onboarding

  const [fieldError, setFieldError] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | null>(null)
  const [reloadError, setReloadError] = useState<string | null>(null)
  const [isReloading, setIsReloading] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)

  async function handleExpiredSession() {
    try {
      await signOut()
      queryClient.clear()
      await navigate({
        to: '/login',
        search: { reason: 'session-expired' as const },
        replace: true,
      })
    } finally {
      profileStore.current.set(null)
    }
  }

  const form = useForm({
    defaultValues: {
      name: '',
    },
    validators: {
      onSubmit: CreateOrganizationInputSchema,
    },
    onSubmit: async ({ value }) => {
      if (isReloading || isSigningOut) return

      setFieldError(undefined)
      setFormError(null)
      setReloadError(null)

      const result = await submitOrganizationCreation({
        rawName: value.name,
        queryClient,
        pathname: '/',
      })
      if (result.ok) {
        await navigate({ to: '/', replace: true })
        return
      }
      if (result.sessionExpired) {
        await handleExpiredSession()
        return
      }
      if (result.fieldError) setFieldError(result.fieldError)
      if (result.formError) setFormError(result.formError)
    },
  })

  const isSubmitting = useStore(form.store, (state) => state.isSubmitting)
  const isBusy = isSubmitting || isReloading || isSigningOut

  async function handleReloadAccess() {
    if (isBusy) return
    setReloadError(null)
    setFormError(null)
    setIsReloading(true)

    try {
      const { role } = await refreshOnboardingAccess({ queryClient, pathname: '/' })
      if (role !== null) await navigate({ to: '/', replace: true })
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        await handleExpiredSession()
        return
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : messages.api.internal
      setReloadError(message)
    } finally {
      setIsReloading(false)
    }
  }

  async function handleSignOut() {
    if (isBusy) return
    setIsSigningOut(true)
    try {
      await signOutFromOnboarding({ queryClient, navigate })
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <div
      className={standalone ? 'space-y-6' : 'mx-auto flex max-w-xl flex-col gap-6 py-6 sm:py-10'}
    >
      <div className="flex flex-col gap-3">
        <div className="flex size-12 items-center justify-center rounded-4xl bg-warning-soft text-warning">
          <Building2Icon aria-hidden="true" className="size-6" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground">
            {copy.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.subtitle}</p>
          {!standalone && me ? (
            <p className="mt-1 text-sm text-muted-foreground">{me.user.email}</p>
          ) : null}
        </div>
      </div>

      <div className={standalone ? 'grid grid-cols-1 gap-5 lg:grid-cols-2' : 'contents'}>
        <Card>
          <CardHeader>
            <CardTitle as="h2">{copy.ownerTitle}</CardTitle>
            <CardDescription>{copy.ownerDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (isBusy) return
                setFieldError(undefined)
                setFormError(null)
                setReloadError(null)
                void form.handleSubmit()
              }}
            >
              <FormErrorAlert message={formError} />
              <FieldGroup>
                <form.Field name="name">
                  {(field) => {
                    const schemaInvalid = isFieldInvalid(field.state.meta)
                    const isInvalid = Boolean(fieldError) || schemaInvalid
                    const parsed = schemaInvalid
                      ? validateOrganizationName(field.state.value, appLocale)
                      : null
                    const localizedError = parsed && !parsed.success ? parsed.error : undefined
                    const fieldErrors = fieldError
                      ? [fieldError]
                      : localizedError
                        ? [localizedError]
                        : field.state.meta.errors

                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={orgNameInputId} required>
                          {copy.orgNameLabel}
                        </FieldLabel>
                        <Input
                          id={orgNameInputId}
                          name="organizationName"
                          type="text"
                          value={field.state.value}
                          placeholder={copy.orgNamePlaceholder}
                          autoComplete="organization"
                          required
                          aria-invalid={isInvalid}
                          aria-describedby={isInvalid ? `${orgNameInputId}-error` : undefined}
                          disabled={isBusy}
                          onBlur={field.handleBlur}
                          onChange={(event) => {
                            field.handleChange(event.target.value)
                            if (fieldError) setFieldError(undefined)
                            if (formError) setFormError(null)
                          }}
                        />
                        {isInvalid ? (
                          <FieldError id={`${orgNameInputId}-error`} errors={fieldErrors} />
                        ) : null}
                      </Field>
                    )
                  }}
                </form.Field>
              </FieldGroup>
              <div className="flex items-center justify-end">
                <Button
                  type="submit"
                  loading={isSubmitting}
                  disabled={isReloading || isSigningOut}
                  className="w-full sm:w-auto"
                >
                  {isSubmitting ? copy.submittingButton : copy.submitButton}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">{copy.memberTitle}</CardTitle>
            <CardDescription>{copy.memberDescription}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <FormErrorAlert message={reloadError} />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                loading={isReloading}
                disabled={isSubmitting || isSigningOut}
                onClick={handleReloadAccess}
              >
                {isReloading ? copy.reloadingButton : copy.reloadButton}
              </Button>
              {standalone ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  loading={isSigningOut}
                  disabled={isSubmitting || isReloading}
                  onClick={handleSignOut}
                >
                  {copy.signOutButton}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export function NoOrganizationAccess({
  me,
  standalone = false,
}: { me?: MeResponseDTO; standalone?: boolean } = {}) {
  return <OrganizationOnboarding me={me} standalone={standalone} />
}

export function Forbidden() {
  return (
    <div className="mx-auto max-w-lg py-10 sm:py-14">
      <Card className="p-6 sm:p-8">
        <div className="mb-4 flex size-12 items-center justify-center rounded-4xl bg-destructive-soft text-destructive">
          <ShieldAlertIcon aria-hidden="true" className="size-6" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground">
          Anda tidak punya akses
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Halaman ini tidak tersedia untuk peran Anda.
        </p>
        <div className="mt-6">
          <Button render={<Link to="/" />} className="px-6">
            Kembali ke dasbor
          </Button>
        </div>
      </Card>
    </div>
  )
}
