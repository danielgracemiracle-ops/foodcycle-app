import 'server-only'
import type { Notification } from '@/types'

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

export async function sendNotificationEmail(notification: Notification, recipient: string) {
  const apiKey = process.env.RESEND_API_KEY
  const domain = process.env.RESEND_EMAIL_DOMAIN
  if (!apiKey || !domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return 'skipped' as const

  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL
    ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined)
    ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
  let actionHref: string | undefined
  if (configuredOrigin && notification.href?.startsWith('/') && !notification.href.startsWith('//')) {
    try {
      const origin = new URL(configuredOrigin)
      if (origin.protocol === 'https:' || origin.hostname === 'localhost') {
        actionHref = new URL(notification.href, origin).toString()
      }
    } catch {
      actionHref = undefined
    }
  }

  const orderEmail = notification.type === 'order'
  const heading = orderEmail ? 'Your FoodCycle order update' : notification.title
  const text = `${heading}\n\n${notification.title}\n${notification.message}${actionHref ? `\n\nView your order: ${actionHref}` : ''}`
  const html = `<main style="max-width:560px;margin:0 auto;padding:32px 24px;font-family:Arial,sans-serif;color:#17211c;line-height:1.6"><p style="margin:0 0 20px;font-size:13px;font-weight:700;letter-spacing:1px;color:#28764b">FOODCYCLE</p><h1 style="margin:0 0 12px;font-size:24px;line-height:1.3">${escapeHtml(heading)}</h1><p style="margin:0 0 8px;font-weight:700">${escapeHtml(notification.title)}</p><p style="margin:0 0 24px">${escapeHtml(notification.message)}</p>${actionHref ? `<p style="margin:0 0 28px"><a href="${escapeHtml(actionHref)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#28764b;color:#ffffff;text-decoration:none;font-weight:700">${orderEmail ? 'View order details' : 'Open FoodCycle'}</a></p>` : ''}<hr style="border:0;border-top:1px solid #e2e8e4;margin:24px 0"><p style="margin:0;font-size:13px;color:#526158">You received this email because email notifications are enabled for your account.</p></main>`

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${notification.id}-email` },
    body: JSON.stringify({
      from: `FoodCycle <notifications@${domain}>`,
      to: [recipient],
      subject: notification.title.slice(0, 180),
      text,
      html,
    }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`Resend request failed (${response.status}).`)
  return 'sent' as const
}
