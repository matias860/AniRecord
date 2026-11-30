import { proxyApiRequest } from '../../cloudflare/proxy.js'

export function onRequest({ request, env, waitUntil }) {
  return proxyApiRequest(request, env, waitUntil)
}
