'use server'

import { cookies } from 'next/headers'
import { PUBLIC_DEMO_COOKIE } from '@/server/public-demo'

export async function enterPublicDemo() {
  const cookieStore = await cookies()
  cookieStore.set(PUBLIC_DEMO_COOKIE, 'v1', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 4,
  })
}

export async function exitPublicDemo() {
  const cookieStore = await cookies()
  cookieStore.delete(PUBLIC_DEMO_COOKIE)
}
