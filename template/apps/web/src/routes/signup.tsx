import { useForm } from '@tanstack/react-form'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { CircleCheckIcon } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { AppLogoMark } from '@/components/layout/app-logo'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel, FormErrorAlert } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { signUp } from '@/lib/auth-client'
import { isFieldInvalid } from '@/lib/form'
import { appLocale, authFlowCopy, authUi, LoginError, signupSchema } from '@/lib/login'
import { toast } from '@/stores/toast'

export const Route = createFileRoute('/signup')({
  ssr: false,
  head: () => ({
    meta: [{ title: `${authUi.signup.title} - __PROJECT_NAME__` }],
  }),
  component: SignupPage,
})

function SignupPage() {
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
    validators: {
      onSubmit: signupSchema,
    },
    onSubmit: async ({ value }) => {
      setFormError(null)
      try {
        const result = await signUp(value.email.trim(), value.password)
        if (result.requiresConfirmation) {
          setSuccess(true)
          toast.success(authFlowCopy.signupSuccess)
        } else {
          toast.success(
            appLocale === 'en' ? 'Account created successfully.' : 'Akun berhasil dibuat.',
          )
          await navigate({ href: '/' })
        }
      } catch (error) {
        const message =
          error instanceof LoginError && error.kind === 'unknown'
            ? authFlowCopy.signupFailed
            : error instanceof Error
              ? error.message
              : authFlowCopy.signupFailed
        setFormError(message)
        toast.error(message)
      }
    },
  })

  useLayoutEffect(() => {
    document.title = `${authUi.signup.title} - __PROJECT_NAME__`
  }, [])

  return (
    <AuthCard title={authUi.signup.title}>
      {success ? (
        <div
          role="status"
          className="mt-6 flex items-start gap-2.5 rounded-2xl border border-success/25 bg-success-soft px-4 py-3 text-sm font-medium text-success"
        >
          <CircleCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{authFlowCopy.signupSuccess}</p>
        </div>
      ) : (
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
                <FormErrorAlert message={formError} className="rounded-2xl px-4 py-3" />

                <form.Field name="email">
                  {(field) => {
                    const isInvalid = isFieldInvalid(field.state.meta)
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name} required>
                          {authUi.signup.email}
                        </FieldLabel>
                        <Input
                          id={field.name}
                          name={field.name}
                          type="email"
                          value={field.state.value}
                          autoComplete="email"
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
                          {authUi.signup.password}
                        </FieldLabel>
                        <PasswordInput
                          id={field.name}
                          name={field.name}
                          value={field.state.value}
                          autoComplete="new-password"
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

                <form.Field name="confirmPassword">
                  {(field) => {
                    const isInvalid = isFieldInvalid(field.state.meta)
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name} required>
                          {authUi.signup.confirmPassword}
                        </FieldLabel>
                        <PasswordInput
                          id={field.name}
                          name={field.name}
                          value={field.state.value}
                          autoComplete="new-password"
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
                  {isSubmitting ? authUi.signup.pending : authUi.signup.submit}
                </Button>
              </FieldGroup>
            )}
          </form.Subscribe>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {authUi.signup.haveAccount}{' '}
        <Link to="/login" className="font-medium text-primary hover:underline">
          {authUi.signup.login}
        </Link>
      </p>
    </AuthCard>
  )
}

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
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
          {title}
        </h1>
        {children}
      </section>
    </main>
  )
}
