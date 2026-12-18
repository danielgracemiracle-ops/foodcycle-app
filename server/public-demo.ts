import 'server-only'
import { cookies } from 'next/headers'

export const PUBLIC_DEMO_COOKIE = 'foodcycle_public_demo'

export async function isPublicDemoMode() {
  return (await cookies()).get(PUBLIC_DEMO_COOKIE)?.value === 'v1'
}
