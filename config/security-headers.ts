type Csp = Record<string, string[]>

const PRODUCTION: Csp = {
  'default-src': ["'none'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"],
}

function headers(csp: Csp): Record<string, string> {
  return {
    'Content-Security-Policy': Object.entries(csp)
      .map(([name, values]) => `${name} ${values.join(' ')}`)
      .join('; '),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  }
}

/** The headers that docs/reverse-proxy.md recommends for production. */
export const productionHeaders = headers(PRODUCTION)

/** The dev server adds an inline script, styles and a websocket. They get a nonce instead of 'unsafe-inline'. */
export function devHeaders(nonce: string, port: number): Record<string, string> {
  return headers({
    ...PRODUCTION,
    'script-src': ["'self'", `'nonce-${nonce}'`],
    'style-src': ["'self'", `'nonce-${nonce}'`],
    'connect-src': ["'self'", `ws://127.0.0.1:${port}`, `ws://localhost:${port}`],
  })
}
