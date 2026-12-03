const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

function isPublicConfig() {
  if (!url || !key || key.startsWith('sb_secret_')) return false
  try {
    const endpoint = new URL(url)
    const localHttp =
      endpoint.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname)
    if (endpoint.protocol !== 'https:' && !localHttp) return false
    if (key.startsWith('sb_publishable_')) return true
    const claims = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return claims.role === 'anon'
  } catch {
    return false
  }
}

export const supabase = isPublicConfig()
  ? (await import('@supabase/supabase-js')).createClient(url!, key!, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null
