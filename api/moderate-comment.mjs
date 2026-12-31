import { metric } from '@vercel/functions';
import { callAiJson } from './_aiClient.mjs';

const POLITICAL_PATTERNS = [
  /윤석열|이재명|한동훈|조국|문재인|박근혜|이명박|노무현|이준석|홍준표|오세훈/i,
  /민주당|국민의힘|국힘|더불어|조국혁신당|개혁신당|정의당|진보당|여당|야당|좌파|우파|보수꼴통|극좌|극우/i,
  /좌빨|우빨|빨갱이|수꼴|개딸|대깨문|대깨윤|틀딱|찢재명|윤돼지|내란당|친일파|매국노|탄핵|계엄|총선|대선\s*투표|정권\s*교체|정치\s*선동/i
];

const ABUSE_PATTERNS = [
  /씨발|시발|씨팔|시팔|개새끼|개색기|새끼야|병신|븅신|미친놈|미친년|지랄|좆|존나|꺼져|죽어라|뒤져|닥쳐|머저리|등신|호구새끼|쓰레기같은/i,
  /ㅅㅂ|ㅆㅂ|ㅂㅅ|ㅄ|ㅈㄹ|ㄱㅅㄲ|ㅁㅊ놈|ㅁㅊ년/i,
  /일베|메갈|워마드|한남충|김치녀|맘충|틀니|장애인\s*같|저능아|대가리\s*빈/i
];

function ruleInspectText(text) {
  const clean = String(text || '').trim();
  if (!clean) return { flagged: false, category: '정상', severity: 'low', reason: '' };

  for (const re of POLITICAL_PATTERNS) {
    if (re.test(clean)) {
      return {
        flagged: true,
        category: '정치·이념 비방',
        severity: 'high',
        reason: '수험 커뮤니티 목적에 맞지 않는 정치적 언급·정당/인물 비방 표현이 감지되었습니다.'
      };
    }
  }

  for (const re of ABUSE_PATTERNS) {
    if (re.test(clean)) {
      return {
        flagged: true,
        category: '상대방 비방·욕설',
        severity: 'high',
        reason: '상대방에 대한 욕설·혐오·인신공격 표현이 감지되었습니다.'
      };
    }
  }

  return { flagged: false, category: '정상', severity: 'low', reason: '' };
}

export function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';
  let provider = 'rules_only';

  try {
    const body = await request.json().catch(() => null);
    const rawItems = Array.isArray(body?.items)
      ? body.items
      : (typeof body?.text === 'string' ? [{ id: 'single', text: body.text }] : []);

    if (rawItems.length === 0) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '검사할 텍스트가 없습니다.' }, { status: 400 });
    }

    const items = rawItems.slice(0, 40).map((it, idx) => ({
      id: String(it.id || `item_${idx}`),
      text: String(it.text || '').slice(0, 400)
    }));

    // Layer 1: Instant Korean rule check (always active, zero latency)
    const resultMap = new Map();
    const needsAi = [];
    items.forEach((it) => {
      const ruleHit = ruleInspectText(it.text);
      resultMap.set(it.id, { id: it.id, ...ruleHit });
      if (!ruleHit.flagged && it.text.trim().length >= 2) {
        needsAi.push(it);
      }
    });

    // Layer 2: Gemini AI semantic moderation for subtle political propaganda / indirect defamation
    let aiNotice = '';
    if (needsAi.length > 0) {
      const prompt = [
        '당신은 수험생 공부 커뮤니티「나의 GOD生」의 관리자 보조 AI 검수기입니다.',
        '각 게시글/댓글을 보고 아래 위반 사항이 있는지 판별하세요:',
        '1) 정치적 목적, 정당/정치인 선동 또는 비방, 이념 갈등 유발 (category: "정치·이념 비방")',
        '2) 상대방 비방, 조롱, 인신공격, 혐오, 욕설 (category: "상대방 비방·욕설")',
        '3) 스팸·불법 홍보 (category: "스팸·광고")',
        '일반적인 수험 고민, 공부 질문, 응원, 가벼운 잡담은 반드시 flagged: false로 판정하세요.',
        '',
        '검사 대상 목록:',
        JSON.stringify(needsAi),
        '',
        '반드시 아래 JSON 형식만 출력하세요:',
        '{"results":[{"id":"항목id","flagged":true 또는 false,"category":"정치·이념 비방"|"상대방 비방·욕설"|"스팸·광고"|"정상","severity":"high"|"medium"|"low","reason":"한국어 짧은 사유"}]}'
      ].join('\n');

      const aiRes = await callAiJson({
        request,
        prompt,
        maxOutputTokens: 600,
        logTag: 'moderate-comment'
      });

      if (aiRes.ok && aiRes.json && Array.isArray(aiRes.json.results)) {
        provider = `ai+${aiRes.provider}`;
        aiRes.json.results.forEach((r) => {
          if (!r || !r.id || !resultMap.has(String(r.id))) return;
          if (r.flagged) {
            resultMap.set(String(r.id), {
              id: String(r.id),
              flagged: true,
              category: String(r.category || '비방·부적절').slice(0, 24),
              severity: ['high', 'medium', 'low'].includes(r.severity) ? r.severity : 'medium',
              reason: String(r.reason || '커뮤니티 운영 정책 위반 표현이 감지되었습니다.').slice(0, 120)
            });
          }
        });
      } else {
        aiNotice = aiRes.error || '';
      }
    }

    const results = items.map((it) => resultMap.get(it.id));
    const flaggedCount = results.filter((r) => r.flagged).length;
    outcome = flaggedCount > 0 ? 'flagged' : 'clean';

    return Response.json({
      ok: true,
      mode: provider === 'rules_only' ? 'rules_only' : 'ai_hybrid',
      provider,
      aiNotice,
      flaggedCount,
      results
    });
  } catch (err) {
    console.error('[moderate-comment] Unexpected error:', err);
    return Response.json({ ok: false, error: '댓글 검수 처리 중 오류가 발생했습니다.' }, { status: 500 });
  } finally {
    metric('community.moderate', 1, { outcome, provider });
    metric('community.moderate_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
