import type { RoleDTO } from '@starter/shared/auth'
import type { MemberDTO } from '@starter/shared/contracts'
import { useForm, useStore } from '@tanstack/react-form'
import { useEffect, useState } from 'react'
import type { StatusNoticeTone } from '@/components/ui/states'
import { useCreateMember } from '@/hooks/api/useCreateMember'
import { useDeleteMember } from '@/hooks/api/useDeleteMember'
import { useMemberList } from '@/hooks/api/useMemberList'
import { useUpdateMember } from '@/hooks/api/useUpdateMember'
import { getFieldErrorMessages } from '@/lib/form'
import {
  validateMemberCreate,
  validateMemberUpdate,
  type MemberCreateErrors,
  type MemberEditErrors,
} from '@/lib/members'
import { useAppProfile } from '@/lib/use-app-profile'
import { ApiClientRequestError } from '@/services/http'
import { toast } from '@/stores/toast'

export type MemberNoticeState = {
  tone: StatusNoticeTone
  text: string
}

export type MemberFormErrors = MemberCreateErrors & MemberEditErrors

export type MemberFormFieldName = 'fullName' | 'email' | 'password' | 'role'

function toFormValidationError(errors: MemberFormErrors) {
  const fields: Partial<Record<MemberFormFieldName, string>> = {}
  if (errors.fullName) fields.fullName = errors.fullName
  if (errors.email) fields.email = errors.email
  if (errors.password) fields.password = errors.password
  if (errors.role) fields.role = errors.role
  return { form: errors.form, fields }
}

function firstFormLevelError(errors: ReadonlyArray<unknown>): string | undefined {
  return getFieldErrorMessages(errors)[0]
}

function buildErrorNotice(error: unknown, fallback: string): MemberNoticeState {
  return {
    tone: 'error',
    text: error instanceof ApiClientRequestError ? error.message : fallback,
  }
}

function mapMemberApiError(error: unknown, fallback: string): MemberFormErrors {
  const message = error instanceof ApiClientRequestError ? error.message : fallback
  const lower = message.toLowerCase()
  if (lower.includes('owner')) return { role: message }
  if ((error instanceof ApiClientRequestError && error.status === 409) || lower.includes('email')) {
    return { email: message }
  }
  if (lower.includes('sandi') || lower.includes('password')) return { password: message }
  if (lower.includes('nama')) return { fullName: message }
  if (lower.includes('peran') || lower.includes('role')) return { role: message }
  return { form: message }
}

function buildEditDefaults(member: MemberDTO | null) {
  return {
    fullName: member?.fullName ?? '',
    email: member?.email ?? '',
    password: '',
    role: (member?.role ?? 'viewer') as RoleDTO,
  }
}

/** Manages organization member list state, drawers, and removal dialog for `/settings/users`. */
export function useUsersSettings() {
  const { role, me } = useAppProfile()
  const organizationId = me.activeOrganizationId

  const {
    data: memberList = [],
    isPending: isLoadingMembers,
    isError: isMembersError,
    error: membersError,
    refetch: refetchMembers,
  } = useMemberList({ organizationId })
  const { mutateAsync: deleteMember } = useDeleteMember()

  const [notice, setNotice] = useState<MemberNoticeState | null>(null)
  const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<MemberDTO | null>(null)
  const [removingMember, setRemovingMember] = useState<MemberDTO | null>(null)
  const [isRemovingMember, setIsRemovingMember] = useState(false)

  const ownerCount = memberList.filter((member) => member.role === 'owner').length
  const editingIsLastOwner =
    editingMember !== null && editingMember.role === 'owner' && ownerCount <= 1
  const membersErrorMessage =
    isMembersError && membersError instanceof Error
      ? membersError.message
      : 'Daftar pengguna gagal dimuat.'

  function showCreateDrawer() {
    setIsCreateDrawerOpen(true)
  }

  function hideCreateDrawer() {
    setIsCreateDrawerOpen(false)
  }

  function changeCreateDrawerOpen(nextOpen: boolean) {
    setIsCreateDrawerOpen(nextOpen)
  }

  function showEditDrawer(member: MemberDTO) {
    setEditingMember(member)
  }

  function hideEditDrawer() {
    setEditingMember(null)
  }

  function changeEditDrawerOpen(nextOpen: boolean) {
    if (!nextOpen) setEditingMember(null)
  }

  function showRemoveDialog(member: MemberDTO) {
    setRemovingMember(member)
  }

  function changeRemoveDialogOpen(nextOpen: boolean) {
    if (!nextOpen && !isRemovingMember) setRemovingMember(null)
  }

  function completeCreateMember(text: string) {
    setNotice({ tone: 'ok', text })
    toast.success(text)
    setIsCreateDrawerOpen(false)
  }

  function completeEditMember(text: string) {
    setNotice({ tone: 'ok', text })
    toast.success(text)
    setEditingMember(null)
  }

  async function confirmRemoveMember() {
    if (!removingMember) return
    setIsRemovingMember(true)
    try {
      await deleteMember({ membershipId: removingMember.id, organizationId })
      setNotice({ tone: 'ok', text: 'Pengguna dihapus' })
      toast.success('Pengguna dihapus')
      setRemovingMember(null)
    } catch (error) {
      const errorNotice = buildErrorNotice(error, 'Pengguna gagal dihapus')
      setRemovingMember(null)
      setNotice(errorNotice)
      toast.error(errorNotice.text)
    } finally {
      setIsRemovingMember(false)
    }
  }

  return {
    me,
    role,
    organizationId,
    memberList,
    ownerCount,
    editingIsLastOwner,
    isLoadingMembers,
    isMembersError,
    membersErrorMessage,
    notice,
    isCreateDrawerOpen,
    editingMember,
    removingMember,
    isRemovingMember,
    refetchMembers,
    dismissNotice: () => setNotice(null),
    showCreateDrawer,
    hideCreateDrawer,
    changeCreateDrawerOpen,
    showEditDrawer,
    hideEditDrawer,
    changeEditDrawerOpen,
    showRemoveDialog,
    changeRemoveDialogOpen,
    completeCreateMember,
    completeEditMember,
    confirmRemoveMember,
  }
}

/** Manages form state, validation, and creation for the add-member drawer. */
export function useCreateMemberForm({
  organizationId,
  onOpenChange,
  onSaved,
}: {
  organizationId: string | null
  onOpenChange: (open: boolean) => void
  onSaved: (text: string) => void
}) {
  const { mutateAsync: createMember } = useCreateMember()
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [apiErrors, setApiErrors] = useState<MemberFormErrors>({})

  const form = useForm({
    defaultValues: { fullName: '', email: '', password: '', role: 'viewer' as RoleDTO },
    validators: {
      onSubmit: ({ value }) => {
        const parsed = validateMemberCreate(value)
        return parsed.ok ? undefined : toFormValidationError(parsed.errors)
      },
    },
    onSubmit: async ({ value, formApi }) => {
      const parsed = validateMemberCreate(value)
      if (!parsed.ok) return
      setApiErrors({})
      try {
        await createMember({
          params: { organizationId },
          body: parsed.value,
        })
        formApi.reset()
        setIsPasswordVisible(false)
        onSaved('Pengguna ditambahkan')
      } catch (error) {
        const mapped = mapMemberApiError(error, 'Pengguna gagal ditambahkan')
        setApiErrors(mapped)
        toast.error(
          error instanceof ApiClientRequestError ? error.message : 'Pengguna gagal ditambahkan',
        )
      }
    },
  })

  const isPending = useStore(form.store, (state) => state.isSubmitting)
  const validationFormError = useStore(form.store, (state) => firstFormLevelError(state.errors))

  function changeDrawerOpen(nextOpen: boolean) {
    if (!nextOpen) {
      form.reset()
      setIsPasswordVisible(false)
      setApiErrors({})
    }
    onOpenChange(nextOpen)
  }

  return {
    form,
    isPasswordVisible,
    apiErrors,
    formError: apiErrors.form ?? validationFormError,
    isPending,
    togglePasswordVisibility: () => setIsPasswordVisible((prev) => !prev),
    changeDrawerOpen,
    clearApiError: (name: MemberFormFieldName) =>
      setApiErrors((prev) =>
        prev[name] || prev.form ? { ...prev, [name]: undefined, form: undefined } : prev,
      ),
  }
}

/** Manages form state, validation, and updates for the edit-member drawer. */
export function useEditMemberForm({
  organizationId,
  member,
  onOpenChange,
  onSaved,
}: {
  organizationId: string | null
  member: MemberDTO | null
  onOpenChange: (open: boolean) => void
  onSaved: (text: string) => void
}) {
  const { mutateAsync: updateMember } = useUpdateMember()
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [apiErrors, setApiErrors] = useState<MemberFormErrors>({})

  const form = useForm({
    defaultValues: buildEditDefaults(member),
    validators: {
      onSubmit: ({ value }) => {
        if (!member) return undefined
        const parsed = validateMemberUpdate(value, {
          fullName: member.fullName,
          email: member.email,
          role: member.role,
        })
        return parsed.ok ? undefined : toFormValidationError(parsed.errors)
      },
    },
    onSubmit: async ({ value }) => {
      if (!member) return
      const parsed = validateMemberUpdate(value, {
        fullName: member.fullName,
        email: member.email,
        role: member.role,
      })
      if (!parsed.ok) return
      setApiErrors({})
      try {
        await updateMember({
          params: { membershipId: member.id, organizationId },
          body: parsed.value,
        })
        onSaved('Data pengguna diperbarui')
      } catch (error) {
        const mapped = mapMemberApiError(error, 'Data pengguna gagal diperbarui')
        setApiErrors(mapped)
        toast.error(
          error instanceof ApiClientRequestError ? error.message : 'Data pengguna gagal diperbarui',
        )
      }
    },
  })

  useEffect(() => {
    form.reset(buildEditDefaults(member))
  }, [form, member])

  const isPending = useStore(form.store, (state) => state.isSubmitting)
  const validationFormError = useStore(form.store, (state) => firstFormLevelError(state.errors))

  function changeDrawerOpen(nextOpen: boolean) {
    if (!isPending) onOpenChange(nextOpen)
  }

  return {
    form,
    isPasswordVisible,
    apiErrors,
    formError: apiErrors.form ?? validationFormError,
    isPending,
    togglePasswordVisibility: () => setIsPasswordVisible((prev) => !prev),
    changeDrawerOpen,
    clearApiError: (name: MemberFormFieldName) =>
      setApiErrors((prev) =>
        prev[name] || prev.form ? { ...prev, [name]: undefined, form: undefined } : prev,
      ),
  }
}
