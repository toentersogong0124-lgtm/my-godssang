import { metric } from '@vercel/functions';

const STUDY_VERIFY_PROMPT = [
  '당신은 수험생·대학생 공부 인증 커뮤니티「나의 GOD生」의 엄격한 사진 검수 AI입니다.',
  '업로드된 이미지가 실제로 "공부·학습"과 직접 관련된 사진인지 판별하세요.',
  '',
  '[허용(approved: true) 기준]',
  '- 책상 위에 펼쳐진 책, 수험서, 전공서, 문제집, 프린트, 논문',
  '- 손에 펜·연필·형광펜·애플펜슬을 쥐고 필기하거나 문제를 풀고 있는 모습',
  '- 직접 작성한 필기 노트, 요약 노트, 오답 노트, 스터디 플래너, 공부 계획표',
  '- 스톱워치·타이머와 교재가 함께 놓인 공부 책상, 독서실·도서관·스터디카페 공부 자리',
  '- 태블릿(아이패드/갤탭)·노트북 화면에 인강, 강의 슬라이드, PDF 교재, 필기 앱, 코딩/학습 과제가 명확히 보이는 사진',
  '',
  '[거절(approved: false) 기준]',
  '- 공부 맥락이 없는 셀카, 인물 사진, 거울샷, 일상 사진',
  '- 음식, 디저트, 카페 음료만 찍은 사진 (교재·필기 등 공부 요소 없음)',
  '- 풍경, 여행, 반려동물, 패션, 쇼핑, 자동차 등 일상 사진',
  '- 게임 화면, 유튜브 예능/쇼츠, SNS, 웹툰, 밈(짤), 단순 텍스트 스크린샷(공부 무관)',
  '- 폭력적·선정적·부적절한 이미지 또는 무엇인지 전혀 알아볼 수 없는 빈/검은 화면',
  '',
  '반드시 아래 JSON 형식만 출력하고 마크다운 코드블록이나 추가 설명은 절대 쓰지 마세요:',
  '{"approved": true 또는 false, "category": "책상·교재" | "필기·펜" | "노트·플래너" | "인강·태블릿" | "독서실·도서관" | "공부 무관", "reason": "한국어 1문장 판정 사유"}'
].join('\n');

function parseAiJson(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const jsonSlice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(jsonSlice);

  return {
    approved: Boolean(parsed.approved),
    category: typeof parsed.category === 'string' && parsed.category.trim()
      ? parsed.category.trim().slice(0, 24)
      : (parsed.approved ? '공부 인증' : '공부 무관'),
    reason: typeof parsed.reason === 'string' && parsed.reason.trim()
      ? parsed.reason.trim().slice(0, 140)
      : (parsed.approved ? '공부 관련 사진으로 확인되었습니다.' : '공부와 직접 관련된 요소가 확인되지 않았습니다.')
  };
}

async function verifyViaGeminiApi({ mimeType, base64Data, apiKey }) {
  const model = process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash-lite';
  const isVertexExpress = apiKey.startsWith('AQ.');
  const endpoint = isVertexExpress
    ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: STUDY_VERIFY_PROMPT },
            { inlineData: { mimeType, data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 200,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`Gemini API error (${res.status})`);
    err.status = res.status;
    err.details = errBody.slice(0, 300);
    throw err;
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return {
    result: parseAiJson(text),
    provider: isVertexExpress ? 'vertex_express' : 'gemini_direct',
    model
  };
}

async function verifyViaVercelAiGateway({ imageDataUrl, token }) {
  const model = process.env.AI_GATEWAY_MODEL || 'google/gemini-2.5-flash-lite';
  const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 200,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: STUDY_VERIFY_PROMPT },
            { type: 'image_url', image_url: { url: imageDataUrl } }
          ]
        }
      ]
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`AI Gateway error (${res.status})`);
    err.status = res.status;
    err.details = errBody.slice(0, 400);
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((c) => c?.text || '').join('\n')
    : String(content || '');

  return { result: parseAiJson(text), provider: 'vercel_ai_gateway', model };
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';
  let provider = 'none';

  try {
    const body = await request.json().catch(() => null);
    const imageDataUrl = body && typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';

    if (!imageDataUrl) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '검사할 이미지가 전달되지 않았습니다.' }, { status: 400 });
    }

    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: 'JPG, PNG, WEBP 형식의 이미지만 업로드할 수 있습니다.' }, { status: 400 });
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    if (base64Data.length > 3_500_000) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '이미지 용량이 너무 큽니다. 더 작은 사진으로 시도해 주세요.' }, { status: 413 });
    }

    const geminiKey = process.env.GEMINI_API_KEY || '';
    const gatewayToken =
      process.env.AI_GATEWAY_API_KEY ||
      process.env.VERCEL_OIDC_TOKEN ||
      request.headers.get('x-vercel-oidc-token') ||
      '';

    let verified = null;
    let lastError = null;

    if (geminiKey) {
      try {
        verified = await verifyViaGeminiApi({ mimeType, base64Data, apiKey: geminiKey });
      } catch (err) {
        lastError = err;
        console.error('[verify-study-photo] Gemini direct call failed:', err.status, err.details || err.message);
      }
    }

    if (!verified && gatewayToken) {
      try {
        verified = await verifyViaVercelAiGateway({ imageDataUrl, token: gatewayToken });
      } catch (err) {
        lastError = err;
        console.error('[verify-study-photo] Vercel AI Gateway call failed:', err.status, err.details || err.message);
      }
    }

    if (!verified) {
      outcome = 'not_configured';
      const detailText = String(lastError?.details || '');
      const needsBilling = lastError?.status === 403 && detailText.includes('customer_verification_required');
      const noFunds = lastError?.status === 402;

      let userMessage = 'AI 공부 사진 판별 API 키가 아직 연결되지 않았습니다. Vercel 프로젝트 환경변수에 GEMINI_API_KEY(Google AI Studio 무료 발급)를 등록해 주세요.';
      if (needsBilling || noFunds) {
        userMessage = 'Vercel AI Gateway 무료 크레딧 활성화(결제수단 인증) 또는 Vercel 환경변수에 무료 GEMINI_API_KEY 등록이 필요합니다.';
      } else if (lastError) {
        userMessage = `AI 사진 판별 서버 응답 오류(${lastError.status || 'network'}). 잠시 후 다시 시도해 주세요.`;
      }

      return Response.json(
        { ok: false, code: 'AI_UNAVAILABLE', error: userMessage },
        { status: 503 }
      );
    }

    provider = verified.provider;
    outcome = verified.result.approved ? 'approved' : 'rejected';

    return Response.json({
      ok: true,
      approved: verified.result.approved,
      category: verified.result.category,
      reason: verified.result.reason,
      provider: verified.provider
    });
  } catch (err) {
    console.error('[verify-study-photo] Unexpected error:', err);
    return Response.json(
      { ok: false, error: '사진 판별 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  } finally {
    metric('study_photo.verify', 1, { outcome, provider });
    metric('study_photo.verify_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
