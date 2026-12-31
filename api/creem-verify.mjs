import { metric } from '@vercel/functions';
import { writeUserMembership } from './_firestoreAdmin.mjs';

function getCreemBaseUrl(apiKey) {
  return String(apiKey || '').startsWith('creem_test_')
    ? 'https://test-api.creem.io'
    : 'https://api.creem.io';
}

export function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';

  try {
    const body = await request.json().catch(() => null);
    const checkoutId = body && typeof body.checkoutId === 'string' ? body.checkoutId.trim() : '';
    const uid = body && typeof body.uid === 'string' ? body.uid.trim() : '';
    const email = body && typeof body.email === 'string' ? body.email.trim() : '';

    if (!checkoutId || !uid) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '결제 확인 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const apiKey = (process.env.CREEM_API_KEY || '').trim();
    if (!apiKey) {
      outcome = 'not_configured';
      return Response.json({ ok: false, error: 'CREEM_API_KEY가 설정되지 않았습니다.' }, { status: 503 });
    }

    const baseUrl = getCreemBaseUrl(apiKey);
    const res = await fetch(`${baseUrl}/v1/checkouts?checkout_id=${encodeURIComponent(checkoutId)}`, {
      method: 'GET',
      headers: { 'x-api-key': apiKey }
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[creem-verify] Creem lookup error:', res.status, JSON.stringify(data).slice(0, 260));
      outcome = 'lookup_failed';
      return Response.json({ ok: false, error: 'Creem 결제 내역 확인에 실패했습니다.' }, { status: 502 });
    }

    const status = String(data.status || '').toLowerCase();
    const isCompleted = status === 'completed' || status === 'paid' || status === 'succeeded';
    if (!isCompleted) {
      outcome = 'not_completed';
      return Response.json({ ok: true, verified: false, status });
    }

    // Security check: ensure metadata.uid matches requesting user if present
    const metaUid = String(data?.metadata?.uid || '').trim();
    if (metaUid && metaUid !== uid) {
      outcome = 'uid_mismatch';
      return Response.json({ ok: false, error: '결제 계정 정보가 일치하지 않습니다.' }, { status: 403 });
    }

    const prodId = String(data?.product?.id || data?.product_id || '').trim();
    const lifetimeProd = (process.env.CREEM_PRODUCT_LIFETIME || '').trim();
    const tier =
      data?.metadata?.tier === 'lifetime' || (lifetimeProd && prodId === lifetimeProd)
        ? 'lifetime'
        : 'annual';

    await writeUserMembership({
      uid,
      email: email || data?.customer?.email || '',
      tier,
      status: 'active',
      creemCustomerId: String(data?.customer?.id || ''),
      creemOrderId: String(data?.order?.id || data?.id || ''),
      creemSubscriptionId: String(data?.subscription?.id || ''),
      productId: prodId,
      source: 'creem:verify_return'
    }).catch((err) => {
      console.error('[creem-verify] Firestore sync warning:', err.message);
    });

    outcome = 'verified';
    return Response.json({
      ok: true,
      verified: true,
      tier,
      status: 'active'
    });
  } catch (err) {
    console.error('[creem-verify] Unexpected error:', err);
    return Response.json({ ok: false, error: '결제 검증 중 오류가 발생했습니다.' }, { status: 500 });
  } finally {
    metric('creem.verify', 1, { outcome });
    metric('creem.verify_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
