import { bindings, defineConfig } from 'cf/config'

// Auth BFF and Supabase secrets live on apps/api (never on apps/web or in Vite build env).
// This Worker proxies /api/* (including /api/auth/*) to apps/api via the API Service Binding.
// Origins: the web Worker has no WEB_ORIGIN var; the API Worker's WEB_ORIGIN
// (apps/api/wrangler.jsonc: top-level = production, env.staging = staging) must list this site's URL.
export default defineConfig(({ mode }) => {
  const isStaging = mode === 'staging' || process.env.CLOUDFLARE_ENV === 'staging'

  return {
    worker: {
      name: isStaging ? 'starter-app-web-staging' : 'starter-app-web',
      compatibilityDate: '2026-11-17',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint: '@tanstack/react-start/server-entry',
      observability: {
        enabled: true,
      },
      env: {
        API: bindings.worker({
          worker: isStaging ? 'starter-app-api-staging' : 'starter-app-api',
        }),
      },
    },
  }
})
