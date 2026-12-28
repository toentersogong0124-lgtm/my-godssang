export function parseAiJson(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const jsonSlice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(jsonSlice);
}

async function callGeminiDirect({ prompt, imageMimeType, imageBase64, apiKey, maxOutputTokens }) {
  const model = process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash-lite';
  const isVertexExpress = apiKey.startsWith('AQ.');
  const endpoint = isVertexExpress
    ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const parts = [{ text: prompt }];
  if (imageMimeType && imageBase64) {
    parts.push({ inlineData: { mimeType: imageMimeType, data: imageBase64 } });
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.15,
        maxOutputTokens,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`Gemini API error (${res.status})`);
    err.status = res.status;
    err.details = errBody.slice(0, 450);
    err.isVertexExpress = isVertexExpress;
    throw err;
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return {
    json: parseAiJson(text),
    provider: isVertexExpress ? 'vertex_express' : 'gemini_direct',
    model
  };
}

async function callVercelAiGateway({ prompt, imageDataUrl, token, maxOutputTokens }) {
  const model = process.env.AI_GATEWAY_MODEL || 'google/gemini-2.5-flash-lite';
  const content = imageDataUrl
    ? [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: imageDataUrl } }
      ]
    : prompt;

  const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      max_tokens: maxOutputTokens,
      messages: [{ role: 'user', content }]
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const err = new Error(`AI Gateway error (${res.status})`);
    err.status = res.status;
    err.details = errBody.slice(0, 450);
    throw err;
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(raw) ? raw.map((c) => c?.text || '').join('\n') : String(raw || '');
  return { json: parseAiJson(text), provider: 'vercel_ai_gateway', model };
}

export async function callAiJson({
  request,
  prompt,
  imageDataUrl = '',
  imageMimeType = '',
  imageBase64 = '',
  maxOutputTokens = 350,
  logTag = 'ai'
}) {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const gatewayToken = (
    process.env.AI_GATEWAY_API_KEY ||
    process.env.VERCEL_OIDC_TOKEN ||
    (request && request.headers && request.headers.get('x-vercel-oidc-token')) ||
    ''
  ).trim();

  let geminiError = null;
  let gatewayError = null;

  if (geminiKey) {
    try {
      const res = await callGeminiDirect({
        prompt,
        imageMimeType,
        imageBase64,
        apiKey: geminiKey,
        maxOutputTokens
      });
      return { ok: true, ...res };
    } catch (err) {
      geminiError = err;
      console.error(`[${logTag}] Gemini call failed:`, err.status, err.details || err.message);
    }
  }

  if (gatewayToken) {
    try {
      const res = await callVercelAiGateway({
        prompt,
        imageDataUrl,
        token: gatewayToken,
        maxOutputTokens
      });
      return { ok: true, ...res };
    } catch (err) {
      gatewayError = err;
      console.error(`[${logTag}] Vercel AI Gateway call failed:`, err.status, err.details || err.message);
    }
  }

  const gDetails = String(geminiError?.details || '');
  const gwDetails = String(gatewayError?.details || '');
  let userMessage =
    'AI API 키가 활성화되지 않았습니다. Google AI Studio(aistudio.google.com/apikey)에서 무료 AIza 키를 발급해 Vercel 환경변수 GEMINI_API_KEY에 등록해 주세요.';

  if (geminiError?.status === 403 && gDetails.toLowerCase().includes('billing')) {
    userMessage =
      '현재 등록된 키(AQ. Vertex AI 키)는 Google Cloud 결제 계정이 필요합니다. 카드 등록 없이 무료로 쓰려면 Google AI Studio(aistudio.google.com/apikey)에서 "AIza..."로 시작하는 무료 키를 발급해 Vercel GEMINI_API_KEY를 교체해 주세요.';
  } else if (geminiError?.status === 403 && gDetails.includes('aiplatform.googleapis.com')) {
    userMessage = 'Google Cloud 프로젝트에서 Vertex AI API 사용 설정을 활성화해 주세요.';
  } else if (geminiError?.status === 400 || geminiError?.status === 401) {
    userMessage = '등록된 GEMINI_API_KEY가 올바르지 않거나 만료되었습니다. Vercel 환경변수를 확인해 주세요.';
  } else if (gatewayError?.status === 403 && gwDetails.includes('customer_verification_required')) {
    userMessage =
      'AI 호출을 위해 Google AI Studio 무료 키(AIza...)를 Vercel GEMINI_API_KEY에 등록하거나, Vercel AI Gateway 무료 크레딧을 활성화해 주세요.';
  }

  return { ok: false, error: userMessage, geminiStatus: geminiError?.status || null };
}
