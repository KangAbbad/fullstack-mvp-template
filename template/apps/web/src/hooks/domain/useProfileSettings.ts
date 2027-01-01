import type { AvatarPresetIdDTO, MeResponseDTO } from '@starter/shared/auth'
import { useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { z } from 'zod/v4-mini'
import type { StatusNoticeTone } from '@/components/ui/states'
import {
  useDeleteProfileAvatar,
  useUpdateProfile,
  useUploadProfileAvatar,
} from '@/hooks/api/useUpdateProfile'
import { activeMembership, activeRole, routeAccess } from '@/lib/access'
import { updateAuthEmail, updateAuthPassword } from '@/lib/auth-client'
import { meQueryOptions } from '@/lib/me'
import { useAppProfile } from '@/lib/use-app-profile'
import { profileStore } from '@/stores/profile'
import { toast } from '@/stores/toast'

export type ProfileNoticeState = {
  tone: StatusNoticeTone
  text: string
  detail?: string
}

const EmailInputSchema = z.email()

const ProfileAccountSchema = z.object({
  fullName: z
    .string()
    .check(
      z.trim(),
      z.minLength(1, 'Nama lengkap wajib diisi.'),
      z.maxLength(120, 'Nama lengkap maksimal 120 karakter.'),
    ),
  email: z.string().check(
    z.trim(),
    z.toLowerCase(),
    z.minLength(1, 'Email wajib diisi.'),
    z.refine(
      (value) => value.length === 0 || EmailInputSchema.safeParse(value).success,
      'Format email tidak valid.',
    ),
  ),
})

const ProfilePasswordSchema = z
  .object({
    newPassword: z.string().check(z.minLength(8, 'Kata sandi baru minimal 8 karakter.')),
    confirmPassword: z.string(),
  })
  .check(
    z.refine((value) => value.confirmPassword === value.newPassword, {
      path: ['confirmPassword'],
      error: 'Konfirmasi kata sandi tidak cocok.',
    }),
  )

function resolveErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim().length > 0 ? error.message : fallback
}

/** Manages avatar, account identity, and password updates for `/profile`. */
export function useProfileSettings() {
  const { me, role } = useAppProfile()
  const queryClient = useQueryClient()
  const fileInputId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const { mutateAsync: submitProfileUpdate } = useUpdateProfile()
  const { mutateAsync: submitAvatarUpload } = useUploadProfileAvatar()
  const { mutateAsync: submitAvatarDelete } = useDeleteProfileAvatar()

  const organizationName = activeMembership(me)?.organizationName ?? 'Tanpa organisasi'

  const [avatarNotice, setAvatarNotice] = useState<ProfileNoticeState | null>(null)
  const [pendingPreset, setPendingPreset] = useState<AvatarPresetIdDTO | null>(null)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [isDeletingAvatar, setIsDeletingAvatar] = useState(false)

  const [accountNotice, setAccountNotice] = useState<ProfileNoticeState | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<ProfileNoticeState | null>(null)

  const accountForm = useForm({
    defaultValues: { fullName: me.user.fullName ?? '', email: me.user.email },
    validators: { onSubmit: ProfileAccountSchema },
    onSubmit: async ({ value }) => {
      const trimmedName = value.fullName.trim()
      const trimmedEmail = value.email.trim().toLowerCase()
      setAccountNotice(null)

      try {
        const emailChanged = trimmedEmail !== me.user.email.trim().toLowerCase()
        let requiresConfirmation = false

        if (emailChanged) {
          const authResult = await updateAuthEmail(trimmedEmail)
          requiresConfirmation = authResult.requiresConfirmation
        }

        const updatedMe = await submitProfileUpdate({
          fullName: trimmedName,
          email: trimmedEmail,
        })
        syncProfileState(updatedMe)

        setAccountNotice(
          requiresConfirmation
            ? {
                tone: 'ok',
                text: 'Detail akun disimpan.',
                detail:
                  'Tautan konfirmasi telah dikirim ke email baru Anda. Buka tautan tersebut untuk menyelesaikan perubahan email.',
              }
            : {
                tone: 'ok',
                text: 'Detail akun berhasil diperbarui.',
              },
        )
        if (requiresConfirmation) {
          toast.success('Detail akun disimpan.', {
            description:
              'Tautan konfirmasi telah dikirim ke email baru Anda. Buka tautan tersebut untuk menyelesaikan perubahan email.',
          })
        } else {
          toast.success('Detail akun berhasil diperbarui.')
        }
      } catch (error) {
        const message = resolveErrorMessage(error, 'Gagal menyimpan detail akun.')
        setAccountNotice({
          tone: 'error',
          text: message,
        })
        toast.error(message)
      }
    },
  })

  const passwordForm = useForm({
    defaultValues: { newPassword: '', confirmPassword: '' },
    validators: { onSubmit: ProfilePasswordSchema },
    onSubmit: async ({ value, formApi }) => {
      setPasswordNotice(null)

      try {
        await updateAuthPassword(value.newPassword)
        formApi.reset()
        setPasswordNotice({
          tone: 'ok',
          text: 'Kata sandi berhasil diperbarui.',
        })
        toast.success('Kata sandi berhasil diperbarui.')
      } catch (error) {
        const message = resolveErrorMessage(error, 'Gagal memperbarui kata sandi.')
        setPasswordNotice({
          tone: 'error',
          text: message,
        })
        toast.error(message)
      }
    },
  })

  const currentFullName = me.user.fullName ?? ''
  const currentEmail = me.user.email
  useEffect(() => {
    accountForm.reset({ fullName: currentFullName, email: currentEmail })
  }, [accountForm, currentFullName, currentEmail])

  const isAvatarBusy = pendingPreset !== null || isUploadingAvatar || isDeletingAvatar

  function syncProfileState(updatedMe: MeResponseDTO) {
    queryClient.setQueryData(meQueryOptions().queryKey, updatedMe)
    void queryClient.invalidateQueries({ queryKey: ['me'] })
    const nextRole = activeRole(updatedMe)
    profileStore.current.set({
      me: updatedMe,
      role: nextRole,
      access: routeAccess(nextRole, '/profile'),
    })
  }

  function openAvatarFilePicker() {
    fileInputRef.current?.click()
  }

  async function selectPresetAvatar(preset: AvatarPresetIdDTO) {
    if (isAvatarBusy) return
    setPendingPreset(preset)
    setAvatarNotice(null)
    try {
      const updatedMe = await submitProfileUpdate({ avatarPreset: preset })
      syncProfileState(updatedMe)
      const presetMessage = updatedMe.user.hasCustomAvatar
        ? 'Logo preset cadangan diperbarui.'
        : 'Logo preset berhasil diperbarui.'
      const presetDetail = updatedMe.user.hasCustomAvatar
        ? 'Hapus foto custom jika Anda ingin menampilkan logo preset ini.'
        : undefined
      setAvatarNotice({
        tone: 'ok',
        text: presetMessage,
        detail: presetDetail,
      })
      toast.success(presetMessage, presetDetail ? { description: presetDetail } : undefined)
    } catch (error) {
      const message = resolveErrorMessage(error, 'Gagal memperbarui logo preset.')
      setAvatarNotice({
        tone: 'error',
        text: message,
      })
      toast.error(message)
    } finally {
      setPendingPreset(null)
    }
  }

  async function uploadAvatarFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setIsUploadingAvatar(true)
    setAvatarNotice(null)
    try {
      const updatedMe = await submitAvatarUpload({ file })
      syncProfileState(updatedMe)
      setAvatarNotice({
        tone: 'ok',
        text: 'Foto profil berhasil diunggah.',
      })
      toast.success('Foto profil berhasil diunggah.')
    } catch (error) {
      const message = resolveErrorMessage(error, 'Gagal mengunggah foto profil.')
      setAvatarNotice({
        tone: 'error',
        text: message,
      })
      toast.error(message)
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  async function removeCustomAvatar() {
    if (isAvatarBusy) return
    setIsDeletingAvatar(true)
    setAvatarNotice(null)
    try {
      const updatedMe = await submitAvatarDelete()
      syncProfileState(updatedMe)
      setAvatarNotice({
        tone: 'ok',
        text: 'Foto custom dihapus.',
        detail: 'Avatar profil kembali menggunakan logo preset.',
      })
      toast.success('Foto custom dihapus.', {
        description: 'Avatar profil kembali menggunakan logo preset.',
      })
    } catch (error) {
      const message = resolveErrorMessage(error, 'Gagal menghapus foto custom.')
      setAvatarNotice({
        tone: 'error',
        text: message,
      })
      toast.error(message)
    } finally {
      setIsDeletingAvatar(false)
    }
  }

  return {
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
    dismissAvatarNotice: () => setAvatarNotice(null),
    dismissAccountNotice: () => setAccountNotice(null),
    dismissPasswordNotice: () => setPasswordNotice(null),
    openAvatarFilePicker,
    selectPresetAvatar,
    uploadAvatarFile,
    removeCustomAvatar,
  }
}
