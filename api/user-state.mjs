import { metric } from '@vercel/functions';
import {
  hasFirestoreAdminConfig,
  readUserState,
  verifyFirebaseIdToken,
  writeUserState
} from './_firestoreAdmin.mjs';

function extractBearerToken(request) {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export function OPTIONS() {
  return new Response(null, { status: 204 });
}

export async function GET(request) {
  const startedAt = performance.now();
  let outcome = 'error';

  try {
    if (!hasFirestoreAdminConfig()) {
      outcome = 'not_configured';
      return Response.json({ ok: false, error: '클라우드 저장소가 아직 설정되지 않았습니다.' }, { status: 503 });
    }

    const token = extractBearerToken(request);
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      outcome = 'unauthorized';
      return Response.json({ ok: false, error: '인증 토큰이 유효하지 않습니다.' }, { status: 401 });
    }

    const result = await readUserState(verified.uid);
    outcome = result.exists ? 'hit' : 'miss';
    return Response.json(
      {
        ok: true,
        exists: Boolean(result.exists),
        state: result.state || null,
        updatedAt: result.updatedAt || 0
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[user-state][GET] Error:', err);
    outcome = 'error';
    return Response.json({ ok: false, error: '클라우드 데이터를 불러오지 못했습니다.' }, { status: 500 });
  } finally {
    metric('user_state.sync', 1, { op: 'get', outcome });
    metric('user_state.duration_ms', Math.round(performance.now() - startedAt), { op: 'get', outcome });
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';

  try {
    if (!hasFirestoreAdminConfig()) {
      outcome = 'not_configured';
      return Response.json({ ok: false, error: '클라우드 저장소가 아직 설정되지 않았습니다.' }, { status: 503 });
    }

    const token = extractBearerToken(request);
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      outcome = 'unauthorized';
      return Response.json({ ok: false, error: '인증 토큰이 유효하지 않습니다.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || !body.state || typeof body.state !== 'object') {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: '저장할 상태 데이터가 올바르지 않습니다.' }, { status: 400 });
    }

    const serialized = JSON.stringify(body.state);
    if (Buffer.byteLength(serialized, 'utf8') > 850000) {
      outcome = 'payload_too_large';
      return Response.json({ ok: false, error: '저장할 데이터 크기가 제한을 초과했습니다.' }, { status: 413 });
    }

    const updatedAt = typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
      ? Math.floor(body.updatedAt)
      : Date.now();

    const saved = await writeUserState({
      uid: verified.uid,
      email: verified.email,
      stateJson: serialized,
      updatedAt
    });

    outcome = 'success';
    return Response.json(
      { ok: true, updatedAt: saved.updatedAt },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[user-state][POST] Error:', err);
    outcome = 'error';
    return Response.json({ ok: false, error: '클라우드 저장 중 오류가 발생했습니다.' }, { status: 500 });
  } finally {
    metric('user_state.sync', 1, { op: 'save', outcome });
    metric('user_state.duration_ms', Math.round(performance.now() - startedAt), { op: 'save', outcome });
  }
}
