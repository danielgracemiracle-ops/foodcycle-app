import { toNextJsHandler } from 'better-auth/next-js'
import { auth } from '@/lib/auth'
import { isPublicDemoMode } from '@/server/public-demo'

const handlers = toNextJsHandler(auth)

function demoBlocked() {
  return Response.json(
    { error: 'Authentication is unavailable in the read-only public demo.' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function GET(request: Request) {
  if (await isPublicDemoMode()) return demoBlocked()
  return handlers.GET(request)
}

export async function POST(request: Request) {
  if (await isPublicDemoMode()) return demoBlocked()
  return handlers.POST(request)
}
