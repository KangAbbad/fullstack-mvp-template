import { z } from 'zod/v4-mini'

export const APP_LOCALE_LIST = ['id', 'en'] as const
export const AppLocaleSchema = z.enum(['id', 'en'])
export type AppLocale = z.infer<typeof AppLocaleSchema>
export const DEFAULT_APP_LOCALE: AppLocale = 'id'

export const HTTP_ERROR_STATUS_LIST = [400, 401, 403, 404, 408, 429, 500, 502, 503, 504] as const
export type HttpErrorStatus = (typeof HTTP_ERROR_STATUS_LIST)[number]

/** Resolves a raw value (e.g. `APP_LOCALE`) to `'id' | 'en'`, falling back to `'id'`. */
export function resolveLocale(value?: string | null): AppLocale {
  const base = value?.trim().toLowerCase().split(/[-_]/)[0]
  const parsed = AppLocaleSchema.safeParse(base)
  return parsed.success ? parsed.data : DEFAULT_APP_LOCALE
}

const id = {
  auth: {
    rateLimited: 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.',
    config: 'Konfigurasi autentikasi belum lengkap.',
    credentials: 'Email atau kata sandi salah.',
    pkceMissing: 'Sesi masuk tidak valid atau kedaluwarsa. Silakan ulangi.',
    oauthFailed: 'Masuk dengan penyedia eksternal gagal.',
    otpExpired: 'Kode verifikasi kedaluwarsa atau tidak valid.',
    validation: 'Data yang dikirim tidak valid.',
  },
  api: {
    validation: 'Data yang dikirim tidak valid.',
    unauthorized: 'Autentikasi diperlukan.',
    forbidden: 'Anda tidak memiliki akses untuk tindakan ini.',
    notFound: 'Data tidak ditemukan.',
    conflict: 'Data bertentangan dengan data yang sudah ada.',
    notImplemented: 'Fitur belum tersedia.',
    databaseUnavailable: 'Database tidak tersedia.',
    internal: 'Terjadi kesalahan internal.',
  },
  rbac: {
    ownerRequired: 'Hanya owner yang dapat melakukan tindakan ini.',
    adminRequired: 'Hanya owner atau admin yang dapat melakukan tindakan ini.',
    notMember: 'Anda bukan anggota organisasi ini.',
  },
  member: {
    created: 'Anggota berhasil ditambahkan.',
    updated: 'Anggota berhasil diperbarui.',
    removed: 'Anggota berhasil dihapus.',
    notFound: 'Anggota tidak ditemukan.',
    lastOwner: 'Organisasi harus memiliki setidaknya satu owner.',
    emailExists: 'Email sudah terdaftar.',
  },
  organization: {
    created: 'Organisasi berhasil dibuat.',
    notFound: 'Organisasi tidak ditemukan.',
    nameRequired: 'Nama organisasi wajib diisi.',
    nameTooLong: 'Nama organisasi maksimal 120 karakter.',
  },
  shell: {
    users: 'Pengguna',
    auditLogs: 'Riwayat audit',
    scrollDownLabel: 'Scroll ke bawah untuk menu lain',
    scrollDownTitle: 'Scroll ke bawah',
  },
  onboarding: {
    title: 'Siapkan organisasi Anda',
    subtitle:
      'Akun Anda belum terhubung ke organisasi mana pun. Buat organisasi baru sebagai owner atau tunggu undangan dari admin.',
    ownerTitle: 'Buat organisasi baru',
    ownerDescription: 'Anda akan menjadi owner dan dapat mengelola anggota serta pengaturan.',
    orgNameLabel: 'Nama organisasi',
    orgNamePlaceholder: 'Contoh: Studio Nusantara',
    submitButton: 'Buat organisasi',
    submittingButton: 'Membuat organisasi...',
    successToast: 'Organisasi berhasil dibuat.',
    errorFallback: 'Gagal membuat organisasi. Coba lagi.',
    memberTitle: 'Bergabung lewat undangan',
    memberDescription:
      'Jika Anda diundang ke organisasi yang sudah ada, minta owner atau admin menambahkan email Anda, lalu muat ulang akses.',
    reloadButton: 'Muat ulang akses',
    reloadingButton: 'Memeriksa akses...',
    signOutButton: 'Keluar',
    pageTitle: 'Siapkan organisasi',
    loadingLabel: 'Memuat',
    loadErrorTitle: 'Tidak bisa memuat halaman',
    loadErrorFallback: 'Tidak bisa memuat detail sesi. Silakan masuk kembali.',
    backToLogin: 'Masuk kembali',
  },
  errors: {
    actions: {
      backToHome: 'Kembali ke beranda',
      backToDashboard: 'Kembali ke dashboard',
      retry: 'Coba lagi',
      reloadPage: 'Muat ulang halaman',
      backToLogin: 'Kembali ke halaman masuk',
      goBack: 'Kembali',
    },
    statuses: {
      '400': {
        title: 'Permintaan tidak valid',
        message:
          'Permintaan yang dikirim tidak dapat diproses. Periksa kembali tautan atau data Anda.',
      },
      '401': {
        title: 'Sesi perlu diperbarui',
        message: 'Anda perlu masuk terlebih dahulu untuk mengakses halaman ini.',
      },
      '403': {
        title: 'Akses ditolak',
        message: 'Anda tidak memiliki izin untuk membuka halaman ini.',
      },
      '404': {
        title: 'Halaman tidak ditemukan',
        message: 'Halaman yang Anda cari mungkin telah dipindahkan atau tidak tersedia.',
      },
      '408': {
        title: 'Waktu permintaan habis',
        message: 'Server membutuhkan waktu terlalu lama untuk merespons. Silakan coba lagi.',
      },
      '429': {
        title: 'Terlalu banyak permintaan',
        message:
          'Anda mengirim terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.',
      },
      '500': {
        title: 'Terjadi kesalahan pada server',
        message:
          'Sistem mengalami kendala saat memproses permintaan Anda. Silakan coba lagi beberapa saat.',
      },
      '502': {
        title: 'Gangguan koneksi layanan',
        message:
          'Server menerima respons yang tidak valid dari layanan pendukung. Silakan coba lagi.',
      },
      '503': {
        title: 'Layanan sementara tidak tersedia',
        message: 'Sistem sedang dalam pemeliharaan atau beban tinggi. Silakan coba lagi nanti.',
      },
      '504': {
        title: 'Waktu tunggu server habis',
        message:
          'Layanan pendukung tidak merespons tepat waktu. Silakan muat ulang halaman beberapa saat lagi.',
      },
    },
    fallback: {
      title: 'Terjadi kendala',
      message: 'Permintaan Anda belum dapat diselesaikan saat ini. Silakan coba lagi.',
    },
  },
}

type Dict = typeof id

const en: Dict = {
  auth: {
    rateLimited: 'Too many attempts. Please try again shortly.',
    config: 'Authentication is not fully configured.',
    credentials: 'Invalid email or password.',
    pkceMissing: 'Sign-in session is invalid or expired. Please retry.',
    oauthFailed: 'Sign-in with the external provider failed.',
    otpExpired: 'Verification code is expired or invalid.',
    validation: 'The submitted data is invalid.',
  },
  api: {
    validation: 'The submitted data is invalid.',
    unauthorized: 'Authentication is required.',
    forbidden: 'You do not have access to perform this action.',
    notFound: 'Resource not found.',
    conflict: 'The data conflicts with existing data.',
    notImplemented: 'This feature is not available yet.',
    databaseUnavailable: 'Database is unavailable.',
    internal: 'An internal error occurred.',
  },
  rbac: {
    ownerRequired: 'Only an owner can perform this action.',
    adminRequired: 'Only an owner or admin can perform this action.',
    notMember: 'You are not a member of this organization.',
  },
  member: {
    created: 'Member added successfully.',
    updated: 'Member updated successfully.',
    removed: 'Member removed successfully.',
    notFound: 'Member not found.',
    lastOwner: 'An organization must keep at least one owner.',
    emailExists: 'Email is already registered.',
  },
  organization: {
    created: 'Organization created successfully.',
    notFound: 'Organization not found.',
    nameRequired: 'Organization name is required.',
    nameTooLong: 'Organization name must be at most 120 characters.',
  },
  shell: {
    users: 'Users',
    auditLogs: 'Audit log',
    scrollDownLabel: 'Scroll down for more menu items',
    scrollDownTitle: 'Scroll down',
  },
  onboarding: {
    title: 'Set up your organization',
    subtitle:
      'Your account is not linked to any organization yet. Create a new organization as owner or wait for an invitation from an admin.',
    ownerTitle: 'Create a new organization',
    ownerDescription: 'You will become the owner and can manage members and settings.',
    orgNameLabel: 'Organization name',
    orgNamePlaceholder: 'e.g. Acme Studio',
    submitButton: 'Create organization',
    submittingButton: 'Creating organization...',
    successToast: 'Organization created successfully.',
    errorFallback: 'Failed to create organization. Please try again.',
    memberTitle: 'Join via invitation',
    memberDescription:
      'If you were invited to an existing organization, ask its owner or admin to add your email, then reload your access.',
    reloadButton: 'Check access',
    reloadingButton: 'Checking access...',
    signOutButton: 'Sign out',
    pageTitle: 'Set up organization',
    loadingLabel: 'Loading',
    loadErrorTitle: 'Unable to load this page',
    loadErrorFallback: 'Unable to load session details. Please sign in again.',
    backToLogin: 'Back to sign in',
  },
  errors: {
    actions: {
      backToHome: 'Back to home',
      backToDashboard: 'Back to dashboard',
      retry: 'Try again',
      reloadPage: 'Reload page',
      backToLogin: 'Back to sign in',
      goBack: 'Go back',
    },
    statuses: {
      '400': {
        title: 'Invalid request',
        message: 'The request could not be processed. Please check the link or your input.',
      },
      '401': {
        title: 'Sign in required',
        message: 'Your session is missing or expired. Please sign in to continue.',
      },
      '403': {
        title: 'Access denied',
        message: 'You do not have permission to view this page.',
      },
      '404': {
        title: 'Page not found',
        message: 'The page you are looking for may have been moved or does not exist.',
      },
      '408': {
        title: 'Request timed out',
        message: 'The server took too long to respond. Please try again.',
      },
      '429': {
        title: 'Too many requests',
        message:
          'You have sent too many requests in a short time. Please wait a moment and try again.',
      },
      '500': {
        title: 'Something went wrong',
        message: 'An unexpected error occurred on the server. Please try again shortly.',
      },
      '502': {
        title: 'Service connection error',
        message:
          'The server received an invalid response from an upstream service. Please try again.',
      },
      '503': {
        title: 'Service temporarily unavailable',
        message:
          'The service is undergoing maintenance or experiencing high load. Please try again later.',
      },
      '504': {
        title: 'Gateway timeout',
        message: 'An upstream service did not respond in time. Please reload the page shortly.',
      },
    },
    fallback: {
      title: 'Something went wrong',
      message: 'We could not complete your request right now. Please try again.',
    },
  },
}

export type Messages = Dict

const catalog: Record<AppLocale, Messages> = { id, en }

export function getMessages(locale?: AppLocale | string | null): Messages {
  return catalog[resolveLocale(locale)]
}
