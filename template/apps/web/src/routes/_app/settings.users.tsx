import type { RoleDTO } from '@starter/shared/auth'
import { defaultFullNameFromEmail, type MemberDTO } from '@starter/shared/contracts'
import { createFileRoute } from '@tanstack/react-router'
import { PlusIcon, UsersIcon } from 'lucide-react'
import { RequireRole } from '@/components/auth/access'
import { FormDrawer, FormDrawerFooter } from '@/components/form-drawer'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDeleteDialog } from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FormErrorAlert,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { RowActionButtons } from '@/components/ui/row-actions'
import { SimpleSelect, type SelectOption } from '@/components/ui/select'
import {
  EmptyState,
  ErrorState,
  ResponsiveListSkeleton,
  StatusNotice,
} from '@/components/ui/states'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TruncatedText } from '@/components/ui/tooltip'
import { UserAvatar } from '@/components/ui/user-avatar'
import {
  useCreateMemberForm,
  useEditMemberForm,
  useUsersSettings,
} from '@/hooks/domain/useUsersSettings'
import { isFieldInvalid, type FieldErrorInput } from '@/lib/form'
import { appLocale } from '@/lib/login'

const usersCopy = {
  id: {
    headTitle: 'Pengguna · __PROJECT_NAME__',
    title: 'Pengguna',
    loadingAria: 'Memuat daftar pengguna',
    emptyTitle: 'Belum ada pengguna',
    emptyDescription: 'Tambahkan akun pengguna dan tentukan perannya di organisasi ini.',
    colName: 'Nama',
    colEmail: 'Email',
    colRole: 'Peran',
    colActions: 'Aksi',
    selfBadge: 'Anda',
    unnamed: 'Tanpa nama',
    addUser: 'Tambah pengguna',
    deleteTitle: 'Hapus pengguna?',
    defaultUserName: 'Pengguna',
    deleteImpact:
      'akan dicabut aksesnya dari organisasi ini. Akun yang tidak terhubung ke organisasi lain juga akan dihapus permanen.',
    deleteConfirm: 'Hapus pengguna',
    saveLabel: 'Simpan',
    fullNameLabel: 'Nama lengkap',
    fullNameHelper: 'Kosongkan untuk mengisi otomatis dari nama email.',
    autoNamePlaceholder: 'Otomatis dari email jika kosong',
    emailLabel: 'Email',
    passwordLabel: 'Kata sandi',
    passwordHelper: 'Minimal 8 karakter.',
    roleLabel: 'Peran',
    roleAriaLabel: 'Peran pengguna',
    editTitlePrefix: 'Edit',
    editFallbackTitle: 'Edit pengguna',
    lastOwnerHelper: 'Minimal harus ada satu owner di organisasi.',
    optionalPasswordLabel: 'Kata sandi baru (opsional)',
    optionalPasswordPlaceholder: 'Kosongkan jika tidak diubah',
  },
  en: {
    headTitle: 'Users · __PROJECT_NAME__',
    title: 'Users',
    loadingAria: 'Loading user list',
    emptyTitle: 'No users yet',
    emptyDescription: 'Add user accounts and assign their roles in this organization.',
    colName: 'Name',
    colEmail: 'Email',
    colRole: 'Role',
    colActions: 'Actions',
    selfBadge: 'You',
    unnamed: 'Unnamed',
    addUser: 'Add user',
    deleteTitle: 'Remove user?',
    defaultUserName: 'User',
    deleteImpact:
      'will lose access to this organization. Accounts not linked to any other organization will also be permanently deleted.',
    deleteConfirm: 'Remove user',
    saveLabel: 'Save',
    fullNameLabel: 'Full name',
    fullNameHelper: 'Leave blank to derive automatically from the email address.',
    autoNamePlaceholder: 'Derived from email if blank',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    passwordHelper: 'At least 8 characters.',
    roleLabel: 'Role',
    roleAriaLabel: 'User role',
    editTitlePrefix: 'Edit',
    editFallbackTitle: 'Edit user',
    lastOwnerHelper: 'An organization must keep at least one owner.',
    optionalPasswordLabel: 'New password (optional)',
    optionalPasswordPlaceholder: 'Leave blank to keep unchanged',
  },
}[appLocale]

export const Route = createFileRoute('/_app/settings/users')({
  head: () => ({ meta: [{ title: usersCopy.headTitle }] }),
  component: UsersSettingsPage,
})

const ROLE_OPTIONS: readonly SelectOption<RoleDTO>[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
  { value: 'viewer', label: 'Viewer' },
]

const ROLE_LABEL: Record<RoleDTO, string> = {
  owner: 'Owner',
  admin: 'Admin',
  viewer: 'Viewer',
}

type MemberFieldMeta = {
  isTouched: boolean
  isValid: boolean
  errors: ReadonlyArray<unknown>
}

/** Merges TanStack Form validation state with an API error mapped to the same field. */
function resolveMemberFieldState(meta: MemberFieldMeta, apiError: string | undefined) {
  if (apiError) return { isInvalid: true, errors: [apiError] as ReadonlyArray<FieldErrorInput> }
  return { isInvalid: isFieldInvalid(meta), errors: meta.errors as ReadonlyArray<FieldErrorInput> }
}

function UsersSettingsPage() {
  const {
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
    dismissNotice,
    showCreateDrawer,
    changeCreateDrawerOpen,
    showEditDrawer,
    changeEditDrawerOpen,
    showRemoveDialog,
    changeRemoveDialogOpen,
    completeCreateMember,
    completeEditMember,
    confirmRemoveMember,
  } = useUsersSettings()

  const noticeBanner = notice ? (
    <StatusNotice tone={notice.tone} text={notice.text} onDismiss={dismissNotice} />
  ) : null

  let contentView
  if (isLoadingMembers) {
    contentView = <ResponsiveListSkeleton rows={4} columns={4} ariaLabel={usersCopy.loadingAria} />
  } else if (isMembersError) {
    contentView = (
      <ErrorState description={membersErrorMessage} onRetry={() => void refetchMembers()} />
    )
  } else if (memberList.length === 0) {
    contentView = (
      <EmptyState
        icon={UsersIcon}
        title={usersCopy.emptyTitle}
        description={usersCopy.emptyDescription}
      />
    )
  } else {
    contentView = (
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{usersCopy.colName}</TableHead>
              <TableHead>{usersCopy.colEmail}</TableHead>
              <TableHead>{usersCopy.colRole}</TableHead>
              <TableHead className="text-right">{usersCopy.colActions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {memberList.map((member) => {
              const isSelf = member.userId === me.user.id
              const isLastOwner = member.role === 'owner' && ownerCount <= 1
              const displayName = member.fullName?.trim() || member.email
              const selfBadge = isSelf ? (
                <span className="text-sm text-muted-foreground">{usersCopy.selfBadge}</span>
              ) : null
              const memberActions = isSelf ? null : (
                <RowActionButtons
                  itemName={displayName}
                  onEdit={() => showEditDrawer(member)}
                  onDelete={isLastOwner ? undefined : () => showRemoveDialog(member)}
                />
              )

              return (
                <TableRow key={member.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        size="sm"
                        avatarUrl={member.avatarUrl}
                        avatarPreset={member.avatarPreset}
                        hasCustomAvatar={member.hasCustomAvatar}
                        fullName={member.fullName}
                        email={member.email}
                      />
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <TruncatedText
                          as="span"
                          text={member.fullName?.trim() || usersCopy.unnamed}
                          className="font-medium"
                        />
                        {selfBadge}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <TruncatedText as="span" text={member.email} />
                  </TableCell>
                  <TableCell>{ROLE_LABEL[member.role]}</TableCell>
                  <TableCell className="text-right">{memberActions}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>
    )
  }

  return (
    <RequireRole role={role} action="users.manage">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <PageHeader title={usersCopy.title}>
          <Button type="button" disabled={!organizationId} onClick={showCreateDrawer}>
            <PlusIcon className="size-4" aria-hidden="true" />
            {usersCopy.addUser}
          </Button>
        </PageHeader>
        {noticeBanner}
        {contentView}
      </div>

      <CreateMemberDrawer
        open={isCreateDrawerOpen}
        organizationId={organizationId}
        onOpenChange={changeCreateDrawerOpen}
        onSaved={completeCreateMember}
      />
      <EditMemberDrawer
        key={editingMember?.id ?? 'edit-closed'}
        organizationId={organizationId}
        member={editingMember}
        isLastOwner={editingIsLastOwner}
        onOpenChange={changeEditDrawerOpen}
        onSaved={completeEditMember}
      />
      <ConfirmDeleteDialog
        open={removingMember !== null}
        loading={isRemovingMember}
        title={usersCopy.deleteTitle}
        itemName={
          removingMember?.fullName?.trim() || removingMember?.email || usersCopy.defaultUserName
        }
        impactText={usersCopy.deleteImpact}
        confirmLabel={usersCopy.deleteConfirm}
        onOpenChange={changeRemoveDialogOpen}
        onConfirm={confirmRemoveMember}
      />
    </RequireRole>
  )
}

function CreateMemberDrawer({
  open,
  organizationId,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  organizationId: string | null
  onOpenChange: (open: boolean) => void
  onSaved: (text: string) => void
}) {
  const {
    form,
    isPasswordVisible,
    apiErrors,
    formError,
    isPending,
    togglePasswordVisibility,
    changeDrawerOpen,
    clearApiError,
  } = useCreateMemberForm({
    organizationId,
    onOpenChange,
    onSaved,
  })

  const drawerFooter = (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(isSubmitting) => (
        <FormDrawerFooter
          formId="add-member-form"
          submitLabel={usersCopy.saveLabel}
          loading={isSubmitting}
          onCancel={() => changeDrawerOpen(false)}
        />
      )}
    </form.Subscribe>
  )

  return (
    <FormDrawer
      open={open}
      title={usersCopy.addUser}
      footer={drawerFooter}
      onOpenChange={changeDrawerOpen}
    >
      <form
        id="add-member-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          void form.handleSubmit()
        }}
      >
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <form.Field name="fullName">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.fullName,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-full-name">{usersCopy.fullNameLabel}</FieldLabel>
                  <form.Subscribe
                    selector={(state) => defaultFullNameFromEmail(state.values.email)}
                  >
                    {(derivedName) => (
                      <Input
                        id="member-full-name"
                        name={field.name}
                        value={field.state.value}
                        autoComplete="name"
                        placeholder={derivedName || usersCopy.autoNamePlaceholder}
                        disabled={isPending}
                        aria-invalid={isInvalid}
                        aria-describedby={
                          isInvalid
                            ? 'member-full-name-description member-full-name-error'
                            : 'member-full-name-description'
                        }
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.value)
                          clearApiError('fullName')
                        }}
                      />
                    )}
                  </form.Subscribe>
                  <FieldDescription id="member-full-name-description">
                    {usersCopy.fullNameHelper}
                  </FieldDescription>
                  {isInvalid ? <FieldError id="member-full-name-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="email">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.email,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-email" required>
                    {usersCopy.emailLabel}
                  </FieldLabel>
                  <Input
                    id="member-email"
                    name={field.name}
                    type="email"
                    value={field.state.value}
                    autoComplete="email"
                    disabled={isPending}
                    aria-required="true"
                    aria-invalid={isInvalid}
                    aria-describedby={isInvalid ? 'member-email-error' : undefined}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value)
                      clearApiError('email')
                    }}
                  />
                  {isInvalid ? <FieldError id="member-email-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="password">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.password,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-password" required>
                    {usersCopy.passwordLabel}
                  </FieldLabel>
                  <PasswordInput
                    id="member-password"
                    name={field.name}
                    value={field.state.value}
                    autoComplete="new-password"
                    disabled={isPending}
                    isPasswordVisible={isPasswordVisible}
                    onTogglePasswordVisibility={togglePasswordVisibility}
                    aria-required="true"
                    aria-invalid={isInvalid}
                    aria-describedby={
                      isInvalid
                        ? 'member-password-description member-password-error'
                        : 'member-password-description'
                    }
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value)
                      clearApiError('password')
                    }}
                  />
                  <FieldDescription id="member-password-description">
                    {usersCopy.passwordHelper}
                  </FieldDescription>
                  {isInvalid ? <FieldError id="member-password-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="role">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.role,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-role" required>
                    {usersCopy.roleLabel}
                  </FieldLabel>
                  <SimpleSelect
                    id="member-role"
                    ariaLabel={usersCopy.roleAriaLabel}
                    options={ROLE_OPTIONS}
                    value={field.state.value}
                    disabled={isPending}
                    ariaInvalid={isInvalid}
                    onValueChange={(value) => {
                      field.handleChange(value)
                      clearApiError('role')
                    }}
                  />
                  {isInvalid ? <FieldError id="member-role-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
        </FieldGroup>
      </form>
    </FormDrawer>
  )
}

function EditMemberDrawer({
  organizationId,
  member,
  isLastOwner,
  onOpenChange,
  onSaved,
}: {
  organizationId: string | null
  member: MemberDTO | null
  isLastOwner: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (text: string) => void
}) {
  const {
    form,
    isPasswordVisible,
    apiErrors,
    formError,
    isPending,
    togglePasswordVisibility,
    changeDrawerOpen,
    clearApiError,
  } = useEditMemberForm({
    organizationId,
    member,
    onOpenChange,
    onSaved,
  })

  const drawerTitle = member
    ? `${usersCopy.editTitlePrefix} ${member.fullName?.trim() || member.email}`
    : usersCopy.editFallbackTitle
  const drawerFooter = (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(isSubmitting) => (
        <FormDrawerFooter
          formId="edit-member-form"
          submitLabel={usersCopy.saveLabel}
          loading={isSubmitting}
          onCancel={() => onOpenChange(false)}
        />
      )}
    </form.Subscribe>
  )

  return (
    <FormDrawer
      open={member !== null}
      title={drawerTitle}
      footer={drawerFooter}
      onOpenChange={changeDrawerOpen}
    >
      <form
        id="edit-member-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          void form.handleSubmit()
        }}
      >
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <form.Field name="fullName">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.fullName,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-edit-full-name" required>
                    {usersCopy.fullNameLabel}
                  </FieldLabel>
                  <Input
                    id="member-edit-full-name"
                    name={field.name}
                    value={field.state.value}
                    autoComplete="name"
                    disabled={isPending}
                    aria-required="true"
                    aria-invalid={isInvalid}
                    aria-describedby={isInvalid ? 'member-edit-full-name-error' : undefined}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value)
                      clearApiError('fullName')
                    }}
                  />
                  {isInvalid ? (
                    <FieldError id="member-edit-full-name-error" errors={errors} />
                  ) : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="email">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.email,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-edit-email" required>
                    {usersCopy.emailLabel}
                  </FieldLabel>
                  <Input
                    id="member-edit-email"
                    name={field.name}
                    type="email"
                    value={field.state.value}
                    autoComplete="email"
                    disabled={isPending}
                    aria-required="true"
                    aria-invalid={isInvalid}
                    aria-describedby={isInvalid ? 'member-edit-email-error' : undefined}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value)
                      clearApiError('email')
                    }}
                  />
                  {isInvalid ? <FieldError id="member-edit-email-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="role">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.role,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-edit-role" required>
                    {usersCopy.roleLabel}
                  </FieldLabel>
                  <SimpleSelect
                    id="member-edit-role"
                    ariaLabel={usersCopy.roleAriaLabel}
                    options={ROLE_OPTIONS}
                    value={field.state.value}
                    disabled={isPending || isLastOwner}
                    ariaInvalid={isInvalid}
                    onValueChange={(value) => {
                      field.handleChange(value)
                      clearApiError('role')
                    }}
                  />
                  {isLastOwner ? (
                    <FieldDescription id="member-edit-role-description">
                      {usersCopy.lastOwnerHelper}
                    </FieldDescription>
                  ) : null}
                  {isInvalid ? <FieldError id="member-edit-role-error" errors={errors} /> : null}
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="password">
            {(field) => {
              const { isInvalid, errors } = resolveMemberFieldState(
                field.state.meta,
                apiErrors.password,
              )
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="member-edit-password">
                    {usersCopy.optionalPasswordLabel}
                  </FieldLabel>
                  <PasswordInput
                    id="member-edit-password"
                    name={field.name}
                    value={field.state.value}
                    autoComplete="new-password"
                    placeholder={usersCopy.optionalPasswordPlaceholder}
                    disabled={isPending}
                    isPasswordVisible={isPasswordVisible}
                    onTogglePasswordVisibility={togglePasswordVisibility}
                    aria-invalid={isInvalid}
                    aria-describedby={isInvalid ? 'member-edit-password-error' : undefined}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value)
                      clearApiError('password')
                    }}
                  />
                  {isInvalid ? (
                    <FieldError id="member-edit-password-error" errors={errors} />
                  ) : null}
                </Field>
              )
            }}
          </form.Field>
        </FieldGroup>
      </form>
    </FormDrawer>
  )
}
