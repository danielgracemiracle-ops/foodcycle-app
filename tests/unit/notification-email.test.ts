import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Notification } from '@/types'

vi.mock('server-only', () => ({}))

import { sendNotificationEmail } from '@/server/notification-email'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const orderNotification: Notification = {
  id: 'notice-123',
  userId: 'customer-123',
  type: 'order',
  title: 'Order confirmed',
  message: 'Restaurant confirmed order FC-204.',
  href: '/orders/FC-204',
  read: false,
  createdAt: '2026-12-14T10:00:00.000Z',
}

describe('order notification email (mock Resend)', () => {
  it('sends the order update to the intended recipient with an idempotency key and safe action link', async () => {
    vi.stubEnv('RESEND_API_KEY', 'mock-resend-key')
    vi.stubEnv('RESEND_EMAIL_DOMAIN', 'foodcycle.example.test')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://foodcycle.example.test')
    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', mockFetch)

    await expect(sendNotificationEmail(orderNotification, 'customer@example.test')).resolves.toBe('sent')

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, request] = mockFetch.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(request.headers).toMatchObject({
      Authorization: 'Bearer mock-resend-key',
      'Idempotency-Key': 'notice-123-email',
    })
    const payload = JSON.parse(request.body as string)
    expect(payload.to).toEqual(['customer@example.test'])
    expect(payload.subject).toBe('Order confirmed')
    expect(payload.text).toContain('https://foodcycle.example.test/orders/FC-204')
    expect(payload.html).toContain('View order details')
    expect(payload.html).toContain('https://foodcycle.example.test/orders/FC-204')
  })

  it('escapes untrusted notification text and rejects an unsafe external action path', async () => {
    vi.stubEnv('RESEND_API_KEY', 'mock-resend-key')
    vi.stubEnv('RESEND_EMAIL_DOMAIN', 'foodcycle.example.test')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://foodcycle.example.test')
    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', mockFetch)
    const maliciousNotification = {
      ...orderNotification,
      title: 'Order <confirmed>',
      message: 'Details <script>alert(1)</script>',
      href: '//attacker.example/collect',
    }

    await sendNotificationEmail(maliciousNotification, 'customer@example.test')

    const payload = JSON.parse(mockFetch.mock.calls[0][1].body as string)
    expect(payload.html).toContain('Order &lt;confirmed&gt;')
    expect(payload.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(payload.html).not.toContain('<script>')
    expect(payload.html).not.toContain('attacker.example')
    expect(payload.text).not.toContain('attacker.example')
  })

  it('does not call Resend when the sender configuration is incomplete', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    vi.stubEnv('RESEND_EMAIL_DOMAIN', 'foodcycle.example.test')
    const mockFetch = vi.fn()
    vi.stubGlobal('fetch', mockFetch)

    await expect(sendNotificationEmail(orderNotification, 'customer@example.test')).resolves.toBe('skipped')
    expect(mockFetch).not.toHaveBeenCalled()
  })
})
