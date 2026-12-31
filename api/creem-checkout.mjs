import { metric } from '@vercel/functions';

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
  let tier = 'unknown';

  try {
    const body = await request.json().catch(() => null);
    tier = body && (body.tier === 'annual' || body.tier === 'lifetime') ? body.tier : '';
    const uid = body && typeof body.uid === 'string' ? body.uid.trim() : '';
    const email = body && typeof body.email === 'string' ? body.email.trim() : '';
    const name = body && typeof body.name === 'string' ? body.name.trim() : '';

    if (!tier) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '올바른 요금제(annual / lifetime)를 선택해 주세요.' }, { status: 400 });
    }
    if (!uid) {
      outcome = 'unauthorized';
      return Response.json({ ok: false, error: '결제를 진행하려면 먼저 Google 또는 카카오 계정으로 로그인해 주세요.' }, { status: 401 });
    }

    const apiKey = (process.env.CREEM_API_KEY || '').trim();
    const productId = (
      tier === 'lifetime'
        ? process.env.CREEM_PRODUCT_LIFETIME
        : process.env.CREEM_PRODUCT_ANNUAL
    )?.trim() || '';

    if (!apiKey || !productId) {
      outcome = 'not_configured';
      return Response.json(
        {
          ok: false,
          code: 'CREEM_NOT_CONFIGURED',
          error: 'Creem 결제 설정(CREEM_API_KEY, 상품 ID)이 아직 Vercel 환경변수에 등록되지 않았습니다.'
        },
        { status: 503 }
      );
    }

    const origin =
      request.headers.get('origin') ||
      `https://${request.headers.get('host') || 'mygodssang.cloud'}`;
    const successUrl = `${origin}/?payment=success&tier=${encodeURIComponent(tier)}`;
    const baseUrl = getCreemBaseUrl(apiKey);

    const hasRealEmail = Boolean(email && email.includes('@') && !email.endsWith('.local'));
    const creemPayload = {
      product_id: productId,
      units: 1,
      success_url: successUrl,
      ...(hasRealEmail
        ? { customer: { email, ...(name ? { name } : {}) } }
        : {}),
      metadata: {
        uid,
        ...(hasRealEmail ? { email } : {}),
        tier
      }
    };

    const res = await fetch(`${baseUrl}/v1/checkouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      body: JSON.stringify(creemPayload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.checkout_url) {
      console.error('[creem-checkout] Creem API error:', res.status, JSON.stringify(data).slice(0, 300));
      outcome = 'provider_error';
      return Response.json(
        {
          ok: false,
          error: `Creem 결제창 생성에 실패했습니다 (${res.status}). 상품 ID와 API 키(Test/Live 일치 여부)를 확인해 주세요.`
        },
        { status: 502 }
      );
    }

    outcome = 'success';
    return Response.json({
      ok: true,
      checkoutUrl: data.checkout_url,
      checkoutId: data.id || '',
      mode: apiKey.startsWith('creem_test_') ? 'test' : 'live'
    });
  } catch (err) {
    console.error('[creem-checkout] Unexpected error:', err);
    return Response.json({ ok: false, error: '결제 요청 중 오류가 발생했습니다.' }, { status: 500 });
  } finally {
    metric('creem.checkout', 1, { outcome, tier });
    metric('creem.checkout_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
