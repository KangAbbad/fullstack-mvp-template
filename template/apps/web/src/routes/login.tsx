import { useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { CircleAlertIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { AppLogoMark } from '@/components/layout/app-logo'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel, FormErrorAlert } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { fetchOauthGoogleEnabled, restoreSession, signIn } from '@/lib/auth-client'
import { isFieldInvalid } from '@/lib/form'
import {
  appLocale,
  authUi,
  loginCallbackErrorMessage,
  loginCopy,
  loginSchema,
  parseLoginCallbackError,
  type LoginCallbackError,
} from '@/lib/login'
import { meQueryOptions } from '@/lib/me'
import { safeInternalPath } from '@/lib/session'
import { toast } from '@/stores/toast'

type LoginSearch = {
  redirect?: string
  reason?: 'session-expired'
  error?: LoginCallbackError
}

export const Route = createFileRoute('/login')({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const redirectTo =
      typeof search.redirect === 'string' ? safeInternalPath(search.redirect) : null
    const next: LoginSearch = {}
    if (redirectTo) next.redirect = redirectTo
    if (search.reason === 'session-expired') next.reason = 'session-expired'
    const callbackError = parseLoginCallbackError(search.error)
    if (callbackError) next.error = callbackError
    return next
  },
  beforeLoad: async ({ search }) => {
    if (search.reason === 'session-expired') return
    const restored = await restoreSession()
    if (restored.session && !restored.expired) {
      throw redirect({
        href: safeInternalPath(search.redirect) ?? '/',
        replace: true,
      })
    }
    if (restored.expired) {
      const searchNext: { redirect?: string; reason: 'session-expired' } = {
        reason: 'session-expired',
      }
      if (search.redirect) searchNext.redirect = search.redirect
      throw redirect({
        to: '/login',
        search: searchNext,
        replace: true,
      })
    }
  },
  head: () => ({
    meta: [{ title: `${authUi.login.title} - __PROJECT_NAME__` }],
  }),
  component: LoginPage,
})

function LoginPage() {
  const search = Route.useSearch()
  const router = useRouter()
  const navigate = Route.useNavigate()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<string | null>(null)
  const [oauthGoogleEnabled, setOauthGoogleEnabled] = useState(false)
  const expired = search.reason === 'session-expired'

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    validators: {
      onSubmit: loginSchema,
    },
    onSubmit: async ({ value }) => {
      setFormError(null)
      try {
        const result = await signIn(value.email.trim(), value.password)
        queryClient.setQueryData(meQueryOptions().queryKey, result.me)
        toast.success(appLocale === 'en' ? 'Signed in successfully.' : 'Berhasil masuk.')
        await router.invalidate()
        await navigate({ href: safeInternalPath(search.redirect) ?? '/' })
      } catch (error) {
        const message = error instanceof Error ? error.message : loginCopy.unknown
        setFormError(message)
        toast.error(message)
      }
    },
  })

  useLayoutEffect(() => {
    document.title = `${authUi.login.title} - __PROJECT_NAME__`
  }, [])

  useEffect(() => {
    let active = true
    void fetchOauthGoogleEnabled().then((enabled) => {
      if (active) setOauthGoogleEnabled(enabled)
    })
    return () => {
      active = false
    }
  }, [])

  const expiredBanner = expired ? (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
    >
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{loginCopy.expired}</p>
    </div>
  ) : null

  const callbackErrorBanner = search.error ? (
    <div
      role="alert"
      data-testid="login-callback-error"
      className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm font-medium text-destructive"
    >
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{loginCallbackErrorMessage(search.error)}</p>
    </div>
  ) : null

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-10">
      <section className="w-full max-w-105 rounded-4xl border border-border bg-card p-6 text-card-foreground sm:p-8">
        <div className="flex items-center gap-3">
          <AppLogoMark size="lg" />
          <p className="font-display text-base font-bold tracking-tight text-foreground">
            __PROJECT_NAME__
          </p>
        </div>

        <h1 className="mt-6 font-display text-2xl leading-tight font-extrabold tracking-[-0.03em] text-foreground sm:text-3xl">
          {authUi.login.title}
        </h1>

        <form
          noValidate
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setFormError(null)
            void form.handleSubmit()
          }}
        >
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <FieldGroup className="gap-4">
                {expiredBanner}
                {callbackErrorBanner}
                <FormErrorAlert message={formError} className="rounded-2xl px-4 py-3" />

                <form.Field name="email">
                  {(field) => {
                    const isInvalid = isFieldInvalid(field.state.meta)
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name} required>
                          {authUi.login.email}
                        </FieldLabel>
                        <Input
                          id={field.name}
                          name={field.name}
                          type="email"
                          value={field.state.value}
                          autoComplete="username"
                          required
                          disabled={isSubmitting}
                          aria-invalid={isInvalid}
                          aria-describedby={isInvalid ? `${field.name}-error` : undefined}
                          onBlur={field.handleBlur}
                          onChange={(event) => field.handleChange(event.target.value)}
                        />
                        {isInvalid ? (
                          <FieldError id={`${field.name}-error`} errors={field.state.meta.errors} />
                        ) : null}
                      </Field>
                    )
                  }}
                </form.Field>

                <form.Field name="password">
                  {(field) => {
                    const isInvalid = isFieldInvalid(field.state.meta)
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name} required>
                          {authUi.login.password}
                        </FieldLabel>
                        <PasswordInput
                          id={field.name}
                          name={field.name}
                          value={field.state.value}
                          autoComplete="current-password"
                          required
                          disabled={isSubmitting}
                          aria-invalid={isInvalid}
                          aria-describedby={isInvalid ? `${field.name}-error` : undefined}
                          onBlur={field.handleBlur}
                          onChange={(event) => field.handleChange(event.target.value)}
                        />
                        {isInvalid ? (
                          <FieldError id={`${field.name}-error`} errors={field.state.meta.errors} />
                        ) : null}
                      </Field>
                    )
                  }}
                </form.Field>

                <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
                  {isSubmitting ? authUi.login.pending : authUi.login.submit}
                </Button>
              </FieldGroup>
            )}
          </form.Subscribe>
        </form>

        {oauthGoogleEnabled ? (
          <div className="mt-4 flex flex-col gap-3">
            <div
              className="flex items-center gap-3 text-sm text-muted-foreground"
              aria-hidden="true"
            >
              <span className="h-px flex-1 bg-border" />
              <span>{authUi.login.or}</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <Button
              render={
                <a
                  href={
                    search.redirect
                      ? `/api/auth/oauth/google/start?redirect=${encodeURIComponent(search.redirect)}`
                      : '/api/auth/oauth/google/start'
                  }
                />
              }
              variant="outline"
              size="lg"
              className="w-full"
            >
              {authUi.login.google}
            </Button>
          </div>
        ) : null}

        <p className="mt-6 flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
          <Link to="/forgot-password" className="font-medium text-primary hover:underline">
            {authUi.login.forgot}
          </Link>
          <span>
            {authUi.login.noAccount}{' '}
            <Link to="/signup" className="font-medium text-primary hover:underline">
              {authUi.login.signup}
            </Link>
          </span>
        </p>
      </section>
    </main>
  )
}
