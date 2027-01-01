import { FieldApi, FormApi, useForm } from '@tanstack/react-form'
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod/v4-mini'
import { FieldError } from '@/components/ui/field'
import {
  formatFieldErrors,
  getFieldErrorMessage,
  getFieldErrorMessages,
  isFieldInvalid,
} from './form'

const sampleSchema = z.object({
  email: z.email('Email tidak valid'),
  name: z.string().check(z.minLength(2, 'Nama minimal 2 karakter')),
})

describe('form helpers', () => {
  it('extracts trimmed messages from strings and Standard Schema issues', () => {
    expect(getFieldErrorMessage('  Wajib diisi  ')).toBe('Wajib diisi')
    expect(getFieldErrorMessage('   ')).toBeUndefined()
    expect(getFieldErrorMessage({ message: '  Format salah  ' })).toBe('Format salah')
    expect(getFieldErrorMessage({ message: '' })).toBeUndefined()
    expect(getFieldErrorMessage({ code: 'invalid' })).toBeUndefined()
    expect(getFieldErrorMessage(undefined)).toBeUndefined()
    expect(getFieldErrorMessage(null)).toBeUndefined()
  })

  it('deduplicates and preserves order across mixed error inputs', () => {
    const errors = [
      undefined,
      { message: 'Email tidak valid' },
      'Email tidak valid',
      { message: '' },
      'Nama minimal 2 karakter',
      { message: 'Nama minimal 2 karakter' },
      ' ',
    ]

    expect(getFieldErrorMessages(errors)).toEqual(['Email tidak valid', 'Nama minimal 2 karakter'])
    expect(formatFieldErrors(errors)).toBe('Email tidak valid, Nama minimal 2 karakter')
    expect(formatFieldErrors(errors, ' | ')).toBe('Email tidak valid | Nama minimal 2 karakter')
    expect(formatFieldErrors([])).toBeUndefined()
    expect(formatFieldErrors(undefined)).toBeUndefined()
  })

  it('computes isFieldInvalid from isTouched and isValid', () => {
    expect(isFieldInvalid({ isTouched: false, isValid: false })).toBe(false)
    expect(isFieldInvalid({ isTouched: false, isValid: true })).toBe(false)
    expect(isFieldInvalid({ isTouched: true, isValid: true })).toBe(false)
    expect(isFieldInvalid({ isTouched: true, isValid: false })).toBe(true)
  })

  it('validates zod/v4-mini Standard Schema on submit and marks mounted fields touched', async () => {
    const onSubmit = vi.fn()
    const form = new FormApi({
      defaultValues: {
        email: 'bukan-email',
        name: 'A',
      },
      validators: {
        onSubmit: sampleSchema,
      },
      onSubmit,
    })

    const unmountForm = form.mount()
    const emailField = new FieldApi({ form, name: 'email' })
    const nameField = new FieldApi({ form, name: 'name' })
    const unmountEmail = emailField.mount()
    const unmountName = nameField.mount()

    try {
      expect(isFieldInvalid(emailField.state.meta)).toBe(false)
      expect(isFieldInvalid(nameField.state.meta)).toBe(false)

      await form.handleSubmit()

      expect(onSubmit).not.toHaveBeenCalled()
      expect(emailField.state.meta.isTouched).toBe(true)
      expect(emailField.state.meta.isValid).toBe(false)
      expect(isFieldInvalid(emailField.state.meta)).toBe(true)
      expect(getFieldErrorMessages(emailField.state.meta.errors)).toEqual(['Email tidak valid'])
      expect(formatFieldErrors(nameField.state.meta.errors)).toBe('Nama minimal 2 karakter')

      emailField.handleChange('user@example.com')
      nameField.handleChange('Budi')

      await form.handleSubmit()

      expect(onSubmit).toHaveBeenCalledTimes(1)
      expect(onSubmit.mock.calls[0]?.[0]?.value).toEqual({
        email: 'user@example.com',
        name: 'Budi',
      })
      expect(isFieldInvalid(emailField.state.meta)).toBe(false)
      expect(isFieldInvalid(nameField.state.meta)).toBe(false)
    } finally {
      unmountEmail()
      unmountName()
      unmountForm()
    }
  })

  it('typechecks useForm + zod/v4-mini Standard Schema + FieldError errors prop', () => {
    function ExampleForm() {
      const form = useForm({
        defaultValues: { email: '', name: '' },
        validators: { onSubmit: sampleSchema },
        onSubmit: async ({ value }) => {
          const email: string = value.email
          const name: string = value.name
          void email
          void name
        },
      })

      return form.Field({
        name: 'email',
        children: (field) => {
          const invalid = isFieldInvalid(field.state.meta)
          return invalid ? createElement(FieldError, { errors: field.state.meta.errors }) : null
        },
      })
    }

    expect(typeof ExampleForm).toBe('function')
  })
})
