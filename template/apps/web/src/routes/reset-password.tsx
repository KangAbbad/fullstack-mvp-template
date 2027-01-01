import { useForm } from '@tanstack/react-form'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { CircleCheckIcon } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { AppLogoMark } from '@/components/layout/app-logo'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel, FormErrorAlert } from '@/components/ui/field'
import { PasswordInput } from '@/components/ui/password-input'
import { signOut, updatePassword } from '@/lib/auth-client'
import { isFieldInvalid } from '@/lib/form'
import { authFlowCopy, authUi, LoginError, resetPasswordSchema } from '@/lib/login'
import { toast } from '@/stores/toast'

export const Route = createFileRoute('/reset-password')({
  ssr: false,
  head: () => ({
    meta: [{ title: `${authUi.reset.title} - __PROJECT_NAME__` }],
  }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const form = useForm({
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
    validators: {
      onSubmit: resetPasswordSchema,
    },
    onSubmit: async ({ value }) => {
      setFormError(null)
      try {
        await updatePassword(value.password)
        await signOut()
        setDone(true)
        toast.success(authFlowCopy.resetSuccess)
      } catch (error) {
        const kind = error instanceof LoginError ? error.kind : 'unknown'
        const message =
          kind === 'network' || kind === 'config' || kind === 'rateLimit'
            ? (error as Error).message
            : authFlowCopy.resetInvalid
        setFormError(message)
        toast.error(message)
      }
    },
  })

  useLayoutEffect(() => {
    document.title = `${authUi.reset.title} - __PROJECT_NAME__`
  }, [])

  return (
    <AuthCard title={authUi.reset.title}>
      {done ? (
        <div className="mt-6 flex flex-col gap-4">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-success/25 bg-success-soft px-4 py-3 text-sm font-medium text-success"
          >
            <CircleCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{authFlowCopy.resetSuccess}</p>
          </div>
          <Button size="lg" className="w-full" onClick={() => void navigate({ to: '/login' })}>
            {authUi.reset.login}
          </Button>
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

                <form.Field name="password">
                  {(field) => {
                    const isInvalid = isFieldInvalid(field.state.meta)
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name} required>
                          {authUi.reset.password}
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
                          {authUi.reset.confirmPassword}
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
                  {isSubmitting ? authUi.reset.pending : authUi.reset.submit}
                </Button>
              </FieldGroup>
            )}
          </form.Subscribe>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link to="/forgot-password" className="font-medium text-primary hover:underline">
          {authUi.reset.newLink}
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
