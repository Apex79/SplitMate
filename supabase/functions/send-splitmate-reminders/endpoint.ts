const permittedPath: Record<string, RegExp> = {
  'fcm.googleapis.com': /^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:.%/+~=-]+$/,
  // Chromium uses this exact Google staging route on some release channels.
  'jmt17.google.com': /^\/fcm\/send\/[A-Za-z0-9_:.%/+~=-]+$/,
  'updates.push.services.mozilla.com': /^\/wpush\/v2\/[A-Za-z0-9_:.%/+~=-]+$/,
  'web.push.apple.com': /^\/[A-Za-z0-9_:.%/+~=-]+$/,
}

export function isPermittedPushEndpoint(endpoint: string) {
  if (endpoint.length < 30 || endpoint.length > 2048) return false
  try {
    const url = new URL(endpoint)
    // Check canonical output before passing the *original* string to node:https (no redirects).
    const path = Object.hasOwn(permittedPath, url.hostname)
      ? permittedPath[url.hostname]
      : undefined
    return Boolean(
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.href === endpoint &&
      path?.test(url.pathname),
    )
  } catch {
    return false
  }
}
