import 'server-only'
import type { Notification } from '@/types'
import { googleMapsSearchLink } from '@/lib/delivery'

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
  let trustedOrigin: URL | undefined
  try {
    const origin = configuredOrigin ? new URL(configuredOrigin) : undefined
    if (origin && (origin.protocol === 'https:' || (origin.protocol === 'http:' && origin.hostname === 'localhost'))) {
      trustedOrigin = origin
    }
  } catch {
    trustedOrigin = undefined
  }

  const orderEmail = notification.type === 'order'
  const emailContent = notification.emailContent
  const heading = emailContent?.heading ?? (orderEmail ? 'Your FoodCycle order update' : notification.title)
  const proposedLinks = emailContent?.links?.length
    ? emailContent.links
    : notification.href
      ? [{ label: orderEmail ? 'View order details' : 'Open FoodCycle', href: notification.href }]
      : []
  const internalLinks = proposedLinks.flatMap(({ label, href }) => {
    if (!trustedOrigin || !href.startsWith('/') || href.startsWith('//')) return []
    return [{ label, href: new URL(href, trustedOrigin).toString() }]
  })
  const mapLinks = (emailContent?.maps ?? []).flatMap(({ label, query }) => {
    const searchQuery = query.trim().slice(0, 500)
    if (!searchQuery) return []
    const mapUrl = new URL('https://www.google.com/maps/search/')
    mapUrl.searchParams.set('api', '1')
    mapUrl.searchParams.set('query', searchQuery)
    return [{ label, href: mapUrl.toString() }]
  })
  const links = [...internalLinks, ...mapLinks]
  const details = emailContent?.details ?? []
  const text = [
    heading,
    '',
    notification.title,
    notification.message,
    ...details.map(({ label, value }) => `${label}: ${value}`),
    ...links.map(({ label, href }) => `${label}: ${href}`),
  ].join('\n')
  const detailsHtml = details.length
    ? `<dl style="margin:0 0 24px">${details.map(({ label, value }) => `<div style="padding:10px 0;border-bottom:1px solid #e2e8e4"><dt style="font-size:13px;color:#526158">${escapeHtml(label)}</dt><dd style="margin:2px 0 0;font-weight:600">${escapeHtml(value)}</dd></div>`).join('')}</dl>`
    : ''
  const linksHtml = links.map(({ label, href }) => `<p style="margin:0 0 12px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#28764b;color:#ffffff;text-decoration:none;font-weight:700">${escapeHtml(label)}</a></p>`).join('')
  const html = `<main style="max-width:560px;margin:0 auto;padding:32px 24px;font-family:Arial,sans-serif;color:#17211c;line-height:1.6"><p style="margin:0 0 20px;font-size:13px;font-weight:700;letter-spacing:1px;color:#28764b">FOODCYCLE</p><h1 style="margin:0 0 12px;font-size:24px;line-height:1.3">${escapeHtml(heading)}</h1><p style="margin:0 0 8px;font-weight:700">${escapeHtml(notification.title)}</p><p style="margin:0 0 24px">${escapeHtml(notification.message)}</p>${detailsHtml}${linksHtml}<hr style="border:0;border-top:1px solid #e2e8e4;margin:24px 0"><p style="margin:0;font-size:13px;color:#526158">You received this email because email notifications are enabled for your account.</p></main>`

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${notification.id}-email` },
    body: JSON.stringify({
      from: `FoodCycle <notifications@${domain}>`,
      to: [recipient],
      subject: (emailContent?.subject ?? notification.title).slice(0, 180),
      text,
      html,
    }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`Resend request failed (${response.status}).`)
  return 'sent' as const
}
