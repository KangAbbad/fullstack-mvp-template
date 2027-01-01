import { AVATAR_PRESET_LIST, avatarPresetPath } from '@starter/shared/auth'
import { createFileRoute } from '@tanstack/react-router'
import { CheckIcon, LoaderCircleIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { StatusNotice } from '@/components/ui/states'
import { UserAvatar } from '@/components/ui/user-avatar'
import { useProfileSettings } from '@/hooks/domain/useProfileSettings'
import { roleLabel } from '@/lib/access'
import { isFieldInvalid } from '@/lib/form'
import { appLocale } from '@/lib/login'
import { cn } from '@/lib/utils'

const profileCopy = {
  id: {
    headTitle: 'Profil · __PROJECT_NAME__',
    title: 'Profil',
    description: 'Kelola avatar, detail akun, dan kata sandi untuk akun Anda.',
    avatarTitle: 'Avatar',
    avatarDescription: 'Pilih salah satu logo preset atau unggah foto Anda sendiri.',
    uploadLabel: 'Unggah foto',
    uploadingLabel: 'Mengunggah...',
    uploadAriaLabel: 'Unggah foto custom',
    deleteAvatarLabel: 'Hapus foto custom',
    deletingAvatarLabel: 'Menghapus...',
    customAvatarActiveHint: 'Foto custom sedang ditampilkan di seluruh aplikasi.',
    avatarFormatHint: 'PDF, JPG, PNG, WEBP · Maks. 2 MB',
    removeCustomForPresetHint: 'Hapus foto custom di atas untuk menampilkan logo preset.',
    presetSectionLabel: 'Pilihan logo preset',
    presetGroupAriaLabel: 'Daftar logo preset avatar',
    presetSelectAria: (index: number) => `Pilih logo preset ${index}`,
    presetAlt: (index: number) => `Logo preset ${index}`,
    accountTitle: 'Detail akun',
    accountDescription: 'Perbarui nama lengkap dan alamat email yang terhubung ke akun Anda.',
    roleLabel: 'Peran',
    organizationLabel: 'Organisasi',
    fullNameLabel: 'Nama lengkap',
    fullNamePlaceholder: 'Nama lengkap Anda',
    emailLabel: 'Email',
    emailPlaceholder: 'nama@perusahaan.com',
    saveAccountLabel: 'Simpan perubahan',
    savingLabel: 'Menyimpan...',
    securityTitle: 'Keamanan',
    securityDescription: 'Gunakan kata sandi baru minimal 8 karakter untuk menjaga keamanan akun.',
    newPasswordLabel: 'Kata sandi baru',
    newPasswordHelper: 'Minimal 8 karakter.',
    newPasswordPlaceholder: 'Masukkan kata sandi baru',
    confirmPasswordLabel: 'Konfirmasi kata sandi',
    confirmPasswordPlaceholder: 'Ulangi kata sandi baru',
    savePasswordLabel: 'Ubah kata sandi',
  },
  en: {
    headTitle: 'Profile · __PROJECT_NAME__',
    title: 'Profile',
    description: 'Manage your avatar, account details, and password.',
    avatarTitle: 'Avatar',
    avatarDescription: 'Choose a preset avatar or upload your own photo.',
    uploadLabel: 'Upload photo',
    uploadingLabel: 'Uploading...',
    uploadAriaLabel: 'Upload custom photo',
    deleteAvatarLabel: 'Remove custom photo',
    deletingAvatarLabel: 'Removing...',
    customAvatarActiveHint: 'Your custom photo is displayed across the app.',
    avatarFormatHint: 'PDF, JPG, PNG, WEBP · Max 2 MB',
    removeCustomForPresetHint: 'Remove the custom photo above to display a preset avatar.',
    presetSectionLabel: 'Preset avatars',
    presetGroupAriaLabel: 'Preset avatar choices',
    presetSelectAria: (index: number) => `Select preset avatar ${index}`,
    presetAlt: (index: number) => `Preset avatar ${index}`,
    accountTitle: 'Account details',
    accountDescription: 'Update your full name and the email address linked to your account.',
    roleLabel: 'Role',
    organizationLabel: 'Organization',
    fullNameLabel: 'Full name',
    fullNamePlaceholder: 'Your full name',
    emailLabel: 'Email',
    emailPlaceholder: 'name@company.com',
    saveAccountLabel: 'Save changes',
    savingLabel: 'Saving...',
    securityTitle: 'Security',
    securityDescription: 'Use a new password of at least 8 characters to keep your account secure.',
    newPasswordLabel: 'New password',
    newPasswordHelper: 'At least 8 characters.',
    newPasswordPlaceholder: 'Enter new password',
    confirmPasswordLabel: 'Confirm password',
    confirmPasswordPlaceholder: 'Repeat new password',
    savePasswordLabel: 'Change password',
  },
}[appLocale]

export const Route = createFileRoute('/_app/profile')({
  head: () => ({ meta: [{ title: profileCopy.headTitle }] }),
  component: ProfilePage,
})

function ProfilePage() {
  const {
    me,
    role,
    organizationName,
    fileInputId,
    fileInputRef,
    avatarNotice,
    pendingPreset,
    isUploadingAvatar,
    isDeletingAvatar,
    isAvatarBusy,
    accountForm,
    accountNotice,
    passwordForm,
    passwordNotice,
    dismissAvatarNotice,
    dismissAccountNotice,
    dismissPasswordNotice,
    openAvatarFilePicker,
    selectPresetAvatar,
    uploadAvatarFile,
    removeCustomAvatar,
  } = useProfileSettings()

  const avatarNoticeBanner = avatarNotice ? (
    <StatusNotice
      tone={avatarNotice.tone}
      text={avatarNotice.text}
      detail={avatarNotice.detail}
      onDismiss={dismissAvatarNotice}
    />
  ) : null

  const uploadButtonIcon = isUploadingAvatar ? null : (
    <UploadIcon className="size-4" aria-hidden="true" />
  )
  const uploadButtonLabel = isUploadingAvatar ? profileCopy.uploadingLabel : profileCopy.uploadLabel

  const deleteAvatarIcon = isDeletingAvatar ? null : (
    <Trash2Icon className="size-4" aria-hidden="true" />
  )
  const deleteAvatarLabel = isDeletingAvatar
    ? profileCopy.deletingAvatarLabel
    : profileCopy.deleteAvatarLabel

  const deleteAvatarButton = me.user.hasCustomAvatar ? (
    <Button
      type="button"
      variant="outline"
      loading={isDeletingAvatar}
      disabled={isAvatarBusy}
      onClick={() => void removeCustomAvatar()}
    >
      {deleteAvatarIcon}
      {deleteAvatarLabel}
    </Button>
  ) : null

  const avatarHelperText = me.user.hasCustomAvatar
    ? profileCopy.customAvatarActiveHint
    : profileCopy.avatarFormatHint

  const customAvatarHint = me.user.hasCustomAvatar ? (
    <p className="text-sm text-muted-foreground">{profileCopy.removeCustomForPresetHint}</p>
  ) : null

  const accountNoticeBanner = accountNotice ? (
    <StatusNotice
      tone={accountNotice.tone}
      text={accountNotice.text}
      detail={accountNotice.detail}
      onDismiss={dismissAccountNotice}
    />
  ) : null

  const passwordNoticeBanner = passwordNotice ? (
    <StatusNotice
      tone={passwordNotice.tone}
      text={passwordNotice.text}
      detail={passwordNotice.detail}
      onDismiss={dismissPasswordNotice}
    />
  ) : null

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader title={profileCopy.title} description={profileCopy.description} />

      <Card>
        <CardHeader>
          <CardTitle>{profileCopy.avatarTitle}</CardTitle>
          <CardDescription>{profileCopy.avatarDescription}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {avatarNoticeBanner}

          <div className="flex items-center gap-4">
            <UserAvatar
              size="xl"
              avatarUrl={me.user.avatarUrl}
              avatarPreset={me.user.avatarPreset}
              hasCustomAvatar={me.user.hasCustomAvatar}
              fullName={me.user.fullName}
              email={me.user.email}
            />
            <div className="flex flex-col items-start gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  tabIndex={-1}
                  disabled={isAvatarBusy}
                  aria-label={profileCopy.uploadAriaLabel}
                  className="sr-only"
                  onChange={(event) => void uploadAvatarFile(event)}
                />
                <Button
                  type="button"
                  variant="outline"
                  loading={isUploadingAvatar}
                  disabled={isAvatarBusy}
                  onClick={openAvatarFilePicker}
                >
                  {uploadButtonIcon}
                  {uploadButtonLabel}
                </Button>
                {deleteAvatarButton}
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{avatarHelperText}</p>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                {profileCopy.presetSectionLabel}
              </p>
              {customAvatarHint}
            </div>
            <div
              role="group"
              aria-label={profileCopy.presetGroupAriaLabel}
              className="grid grid-cols-5 gap-3 sm:grid-cols-8 md:grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))]"
            >
              {AVATAR_PRESET_LIST.map((preset, index) => {
                const isSelectedPreset = me.user.avatarPreset === preset
                const isActive = !me.user.hasCustomAvatar && isSelectedPreset
                const isSavingThis = pendingPreset === preset

                const presetBorderClass = isActive
                  ? 'border-primary ring-2 ring-primary ring-offset-2 ring-offset-background'
                  : isSelectedPreset
                    ? 'border-foreground/40 hover:border-foreground/60'
                    : 'border-border hover:border-foreground/40'

                let statusBadge = null
                if (isSavingThis) {
                  statusBadge = (
                    <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                      <LoaderCircleIcon
                        className="size-4 animate-spin text-foreground"
                        aria-hidden="true"
                      />
                    </span>
                  )
                } else if (isActive) {
                  statusBadge = (
                    <span className="absolute -right-1 -bottom-1 z-10 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm ring-2 ring-background">
                      <CheckIcon className="size-3.5" aria-hidden="true" />
                    </span>
                  )
                }

                return (
                  <Button
                    key={preset}
                    type="button"
                    variant="ghost"
                    disabled={isAvatarBusy}
                    aria-label={profileCopy.presetSelectAria(index + 1)}
                    aria-pressed={isActive}
                    className={cn(
                      'relative flex aspect-square h-auto min-h-11 min-w-11 rounded-full border bg-accent p-0 transition-all hover:bg-accent disabled:opacity-60',
                      presetBorderClass,
                    )}
                    onClick={() => void selectPresetAvatar(preset)}
                  >
                    <img
                      src={avatarPresetPath(preset)}
                      alt={profileCopy.presetAlt(index + 1)}
                      className="size-full rounded-full object-cover"
                    />
                    {statusBadge}
                  </Button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{profileCopy.accountTitle}</CardTitle>
          <CardDescription>{profileCopy.accountDescription}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {accountNoticeBanner}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
              <p className="text-sm font-medium text-muted-foreground">{profileCopy.roleLabel}</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{roleLabel(role)}</p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 px-4 py-3">
              <p className="text-sm font-medium text-muted-foreground">
                {profileCopy.organizationLabel}
              </p>
              <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
                {organizationName}
              </p>
            </div>
          </div>

          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              event.stopPropagation()
              void accountForm.handleSubmit()
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <accountForm.Field name="fullName">
                {(field) => {
                  const isInvalid = isFieldInvalid(field.state.meta)
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor="profile-full-name" required>
                        {profileCopy.fullNameLabel}
                      </FieldLabel>
                      <accountForm.Subscribe selector={(state) => state.isSubmitting}>
                        {(isSubmitting) => (
                          <Input
                            id="profile-full-name"
                            name={field.name}
                            value={field.state.value}
                            autoComplete="name"
                            maxLength={120}
                            placeholder={profileCopy.fullNamePlaceholder}
                            disabled={isSubmitting}
                            aria-required="true"
                            aria-invalid={isInvalid}
                            aria-describedby={isInvalid ? 'profile-full-name-error' : undefined}
                            onBlur={field.handleBlur}
                            onChange={(event) => field.handleChange(event.target.value)}
                          />
                        )}
                      </accountForm.Subscribe>
                      {isInvalid ? (
                        <FieldError id="profile-full-name-error" errors={field.state.meta.errors} />
                      ) : null}
                    </Field>
                  )
                }}
              </accountForm.Field>

              <accountForm.Field name="email">
                {(field) => {
                  const isInvalid = isFieldInvalid(field.state.meta)
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor="profile-email" required>
                        {profileCopy.emailLabel}
                      </FieldLabel>
                      <accountForm.Subscribe selector={(state) => state.isSubmitting}>
                        {(isSubmitting) => (
                          <Input
                            id="profile-email"
                            name={field.name}
                            type="email"
                            value={field.state.value}
                            autoComplete="email"
                            placeholder={profileCopy.emailPlaceholder}
                            disabled={isSubmitting}
                            aria-required="true"
                            aria-invalid={isInvalid}
                            aria-describedby={isInvalid ? 'profile-email-error' : undefined}
                            onBlur={field.handleBlur}
                            onChange={(event) => field.handleChange(event.target.value)}
                          />
                        )}
                      </accountForm.Subscribe>
                      {isInvalid ? (
                        <FieldError id="profile-email-error" errors={field.state.meta.errors} />
                      ) : null}
                    </Field>
                  )
                }}
              </accountForm.Field>
            </FieldGroup>

            <div className="flex justify-end pt-1">
              <accountForm.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? profileCopy.savingLabel : profileCopy.saveAccountLabel}
                  </Button>
                )}
              </accountForm.Subscribe>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{profileCopy.securityTitle}</CardTitle>
          <CardDescription>{profileCopy.securityDescription}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {passwordNoticeBanner}

          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              event.stopPropagation()
              void passwordForm.handleSubmit()
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <passwordForm.Field name="newPassword">
                {(field) => {
                  const isInvalid = isFieldInvalid(field.state.meta)
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor="profile-new-password" required>
                        {profileCopy.newPasswordLabel}
                      </FieldLabel>
                      <passwordForm.Subscribe selector={(state) => state.isSubmitting}>
                        {(isSubmitting) => (
                          <PasswordInput
                            id="profile-new-password"
                            name={field.name}
                            value={field.state.value}
                            autoComplete="new-password"
                            placeholder={profileCopy.newPasswordPlaceholder}
                            disabled={isSubmitting}
                            aria-required="true"
                            aria-invalid={isInvalid}
                            aria-describedby={
                              isInvalid
                                ? 'profile-new-password-description profile-new-password-error'
                                : 'profile-new-password-description'
                            }
                            onBlur={field.handleBlur}
                            onChange={(event) => field.handleChange(event.target.value)}
                          />
                        )}
                      </passwordForm.Subscribe>
                      <FieldDescription id="profile-new-password-description">
                        {profileCopy.newPasswordHelper}
                      </FieldDescription>
                      {isInvalid ? (
                        <FieldError
                          id="profile-new-password-error"
                          errors={field.state.meta.errors}
                        />
                      ) : null}
                    </Field>
                  )
                }}
              </passwordForm.Field>

              <passwordForm.Field name="confirmPassword">
                {(field) => {
                  const isInvalid = isFieldInvalid(field.state.meta)
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor="profile-confirm-password" required>
                        {profileCopy.confirmPasswordLabel}
                      </FieldLabel>
                      <passwordForm.Subscribe selector={(state) => state.isSubmitting}>
                        {(isSubmitting) => (
                          <PasswordInput
                            id="profile-confirm-password"
                            name={field.name}
                            value={field.state.value}
                            autoComplete="new-password"
                            placeholder={profileCopy.confirmPasswordPlaceholder}
                            disabled={isSubmitting}
                            aria-required="true"
                            aria-invalid={isInvalid}
                            aria-describedby={
                              isInvalid ? 'profile-confirm-password-error' : undefined
                            }
                            onBlur={field.handleBlur}
                            onChange={(event) => field.handleChange(event.target.value)}
                          />
                        )}
                      </passwordForm.Subscribe>
                      {isInvalid ? (
                        <FieldError
                          id="profile-confirm-password-error"
                          errors={field.state.meta.errors}
                        />
                      ) : null}
                    </Field>
                  )
                }}
              </passwordForm.Field>
            </FieldGroup>

            <div className="flex justify-end pt-1">
              <passwordForm.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Button type="submit" loading={isSubmitting}>
                    {isSubmitting ? profileCopy.savingLabel : profileCopy.savePasswordLabel}
                  </Button>
                )}
              </passwordForm.Subscribe>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
