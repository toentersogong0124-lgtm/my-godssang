import crypto from 'crypto';
import { metric } from '@vercel/functions';
import { writeUserMembership } from './_firestoreAdmin.mjs';

function verifyCreemSignature(rawBody, signatureHeader, webhookSecret) {
  if (!signatureHeader || !webhookSecret) return false;
  const computed = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(String(signatureHeader).trim(), 'utf8');
  const compBuf = Buffer.from(computed, 'utf8');
  if (sigBuf.length !== compBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, compBuf);
}

function resolveTierFromPayload(obj) {
  const metaTier = obj?.metadata?.tier;
  if (metaTier === 'annual' || metaTier === 'lifetime') return metaTier;

  const prodId = obj?.product?.id || obj?.product_id || '';
  const lifetimeProd = (process.env.CREEM_PRODUCT_LIFETIME || '').trim();
  const annualProd = (process.env.CREEM_PRODUCT_ANNUAL || '').trim();
  if (lifetimeProd && prodId === lifetimeProd) return 'lifetime';
  if (annualProd && prodId === annualProd) return 'annual';
  return 'annual';
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';
  let eventType = 'unknown';

  try {
    const webhookSecret = (process.env.CREEM_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      outcome = 'not_configured';
      console.error('[creem-webhook] CREEM_WEBHOOK_SECRET is not configured');
      return Response.json({ ok: false, error: 'Webhook secret not configured' }, { status: 503 });
    }

    const rawBody = await request.text();
    const sigHeader = request.headers.get('creem-signature') || '';

    if (!verifyCreemSignature(rawBody, sigHeader, webhookSecret)) {
      outcome = 'invalid_signature';
      console.error('[creem-webhook] Invalid creem-signature header');
      return Response.json({ ok: false, error: 'Invalid signature' }, { status: 400 });
    }

    const event = JSON.parse(rawBody);
    eventType = String(event?.eventType || event?.type || 'unknown');
    const obj = event?.object || {};
    const meta = obj?.metadata || {};
    const uid = String(meta.uid || '').trim();
    const email = String(meta.email || obj?.customer?.email || '').trim();
    const customerId = String(obj?.customer?.id || obj?.customer_id || '').trim();
    const orderId = String(obj?.order?.id || obj?.id || '').trim();
    const subscriptionId = String(obj?.subscription?.id || obj?.subscription_id || '').trim();
    const productId = String(obj?.product?.id || obj?.product_id || '').trim();

    if (!uid) {
      outcome = 'missing_uid';
      console.error('[creem-webhook] Missing metadata.uid for event:', eventType);
      return Response.json({ received: true, warning: 'No uid in metadata' }, { status: 200 });
    }

    if (
      eventType === 'checkout.completed' ||
      eventType === 'subscription.active' ||
      eventType === 'subscription.paid'
    ) {
      const tier = resolveTierFromPayload(obj);
      const writeRes = await writeUserMembership({
        uid,
        email,
        tier,
        status: 'active',
        creemCustomerId: customerId,
        creemOrderId: orderId,
        creemSubscriptionId: subscriptionId,
        productId,
        source: `creem:${eventType}`
      });
      outcome = writeRes.skipped ? 'skipped_no_sa' : 'granted';
      return Response.json({ received: true, action: 'granted', tier, writeRes });
    }

    if (
      eventType === 'subscription.canceled' ||
      eventType === 'subscription.expired' ||
      eventType === 'refund.created'
    ) {
      const writeRes = await writeUserMembership({
        uid,
        email,
        tier: 'free',
        status: 'canceled',
        creemCustomerId: customerId,
        creemOrderId: orderId,
        creemSubscriptionId: subscriptionId,
        productId,
        source: `creem:${eventType}`
      });
      outcome = writeRes.skipped ? 'skipped_no_sa' : 'revoked';
      return Response.json({ received: true, action: 'revoked', writeRes });
    }

    outcome = 'ignored';
    return Response.json({ received: true, ignored: eventType });
  } catch (err) {
    console.error('[creem-webhook] Unexpected error:', err);
    return Response.json({ ok: false, error: 'Webhook processing error' }, { status: 500 });
  } finally {
    metric('creem.webhook', 1, { outcome, eventType });
    metric('creem.webhook_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
