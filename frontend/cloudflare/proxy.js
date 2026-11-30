import { jsonError, secureResponse } from './security.js'

const BODYLESS_METHODS = new Set(['GET', 'HEAD'])
const HOP_BY_HOP_HEADERS = [
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade', 'host',
]
const DIRECT_OAUTH_PATHS = new Set([
  '/api/auth/login', '/api/auth/connect',
  '/api/anilist/oauth/login', '/api/anilist/oauth/connect',
])
const LONG_CACHE_PATHS = [
  /^\/api\/anilist\/media\/\d+(?:\/similar)?$/,
  /^\/api\/anilist\/(?:characters|staff)\/\d+$/,
  /^\/api\/anilist\/catalog\/(?:categories|genres)$/,
]
const SHORT_CACHE_PATHS = [
  /^\/api\/anilist\/(?:catalog|search|global-search|season(?:\/current)?)$/,
]

export async function proxyApiRequest(request, env, waitUntil) {
  const incomingUrl = new URL(request.url)
  if (!incomingUrl.pathname.startsWith('/api/')) return jsonError(404, 'Ruta no encontrada')

  let backendOrigin
  try {
    backendOrigin = new URL(env.BACKEND_ORIGIN)
  } catch {
    return jsonError(503, 'El backend no está configurado')
  }
  if (backendOrigin.protocol !== 'https:' || backendOrigin.pathname !== '/') {
    return jsonError(503, 'El backend no está configurado de forma segura')
  }

  const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, backendOrigin)
  if (request.method === 'GET' && DIRECT_OAUTH_PATHS.has(incomingUrl.pathname)) {
    return secureResponse(Response.redirect(upstreamUrl, 307), 'private, no-store, max-age=0')
  }

  const cacheTtl = edgeCacheTtl(request, incomingUrl.pathname)
  const edgeCache = globalThis.caches?.default
  const cacheKey = cacheTtl && edgeCache ? new Request(incomingUrl.toString(), { method: 'GET' }) : null
  if (cacheKey && !request.headers.get('Cache-Control')?.includes('no-cache')) {
    const cached = await edgeCache.match(cacheKey)
    if (cached) return withCacheStatus(cached, 'HIT')
  }

  const headers = new Headers(request.headers)
  for (const name of HOP_BY_HOP_HEADERS) headers.delete(name)
  headers.delete('cf-ray')
  headers.delete('cf-visitor')
  headers.set('Accept-Encoding', 'identity')
  headers.set('X-Forwarded-Host', incomingUrl.host)
  headers.set('X-Forwarded-Proto', incomingUrl.protocol.replace(':', ''))

  const clientAddress = request.headers.get('CF-Connecting-IP')
  if (clientAddress) headers.set('X-Forwarded-For', clientAddress)
  if (env.PROXY_SECRET) headers.set('X-AniRecord-Proxy', env.PROXY_SECRET)

  let upstream
  try {
    upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: BODYLESS_METHODS.has(request.method) ? undefined : request.body,
      redirect: 'manual',
    })
  } catch {
    return jsonError(503, 'El backend no está disponible temporalmente')
  }

  const responseHeaders = copyResponseHeaders(upstream.headers)
  responseHeaders.delete('content-length')
  responseHeaders.delete('content-encoding')
  const response = new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
  let secured = secureResponse(response)
  if (cacheKey && upstream.status === 200 && !responseHeaders.has('set-cookie')) {
    secured = withPublicCache(secured, cacheTtl)
    const write = edgeCache.put(cacheKey, secured.clone())
    if (typeof waitUntil === 'function') waitUntil(write)
    else await write
    return withCacheStatus(secured, 'MISS')
  }
  return secured
}

function edgeCacheTtl(request, path) {
  if (request.method !== 'GET' || request.headers.has('Authorization')) return 0
  if (LONG_CACHE_PATHS.some((pattern) => pattern.test(path))) return 10 * 60
  if (SHORT_CACHE_PATHS.some((pattern) => pattern.test(path))) return 2 * 60
  return 0
}

function withPublicCache(response, ttl) {
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', `public, max-age=30, s-maxage=${ttl}, stale-while-revalidate=${ttl * 3}`)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function withCacheStatus(response, status) {
  const headers = new Headers(response.headers)
  headers.set('X-AniRecord-Cache', status)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function copyResponseHeaders(source) {
  const headers = new Headers(source)
  const cookies = typeof source.getSetCookie === 'function' ? source.getSetCookie() : []
  if (cookies.length) {
    headers.delete('set-cookie')
    for (const cookie of cookies) headers.append('set-cookie', cookie)
  }
  return headers
}
