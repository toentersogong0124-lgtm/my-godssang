import { metric } from '@vercel/functions';
import { createFirebaseCustomToken, hasFirestoreAdminConfig } from './_firestoreAdmin.mjs';

function getOrigin(request) {
  const url = new URL(request.url);
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (forwardedHost) {
    const proto = forwardedProto || (forwardedHost.startsWith('localhost') ? 'http' : 'https');
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}

function readCookie(cookieHeader, name) {
  const parts = String(cookieHeader || '').split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

function redirectWithClearCookie(location, isSecure) {
  const clearParts = [
    'kakao_oauth_state=',
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecure) clearParts.push('Secure');
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Set-Cookie': clearParts.join('; '),
      'Cache-Control': 'no-store'
    }
  });
}

export async function GET(request) {
  const startedAt = performance.now();
  let outcome = 'error';

  const origin = getOrigin(request);
  const isSecure = origin.startsWith('https://');
  const reqUrl = new URL(request.url);

  try {
    const kakaoError = reqUrl.searchParams.get('error');
    if (kakaoError) {
      outcome = 'cancelled';
      return redirectWithClearCookie(`${origin}/?kakao_error=cancelled`, isSecure);
    }

    const code = (reqUrl.searchParams.get('code') || '').trim();
    const state = (reqUrl.searchParams.get('state') || '').trim();
    const expectedState = readCookie(request.headers.get('cookie'), 'kakao_oauth_state');

    if (!code) {
      outcome = 'missing_code';
      return redirectWithClearCookie(`${origin}/?kakao_error=missing_code`, isSecure);
    }
    if (expectedState && state && expectedState !== state) {
      outcome = 'invalid_state';
      return redirectWithClearCookie(`${origin}/?kakao_error=invalid_state`, isSecure);
    }

    const restApiKey = (process.env.KAKAO_REST_API_KEY || '').trim();
    const clientSecret = (process.env.KAKAO_CLIENT_SECRET || '').trim();
    if (!restApiKey || !hasFirestoreAdminConfig()) {
      outcome = 'not_configured';
      return redirectWithClearCookie(`${origin}/?kakao_error=not_configured`, isSecure);
    }

    const redirectUri = `${origin}/api/kakao-callback`;
    const tokenParams = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: restApiKey,
      redirect_uri: redirectUri,
      code
    });
    if (clientSecret) {
      tokenParams.set('client_secret', clientSecret);
    }

    const tokenRes = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: tokenParams
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error('[kakao-callback] Token exchange failed:', tokenRes.status, JSON.stringify(tokenData).slice(0, 260));
      outcome = 'token_error';
      return redirectWithClearCookie(`${origin}/?kakao_error=token_failed`, isSecure);
    }

    const userRes = await fetch('https://kapi.kakao.com/v2/user/me', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8'
      }
    });
    const profile = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !profile.id) {
      console.error('[kakao-callback] User info failed:', userRes.status, JSON.stringify(profile).slice(0, 260));
      outcome = 'profile_error';
      return redirectWithClearCookie(`${origin}/?kakao_error=profile_failed`, isSecure);
    }

    const kakaoId = String(profile.id);
    const uid = `kakao_${kakaoId}`;
    const account = profile.kakao_account || {};
    const kakaoProfile = account.profile || {};
    const props = profile.properties || {};

    const nickname = String(kakaoProfile.nickname || props.nickname || '카카오회원').trim().slice(0, 24);
    const rawPhoto = String(kakaoProfile.profile_image_url || props.profile_image || '').trim();
    const photoURL = rawPhoto.startsWith('http://') ? rawPhoto.replace(/^http:\/\//i, 'https://') : rawPhoto;
    const rawEmail = String(account.email || '').trim();

    const customToken = createFirebaseCustomToken(uid, {
      provider: 'kakao',
      kakaoId,
      ...(rawEmail ? { email: rawEmail } : {})
    });

    const payload = {
      token: customToken,
      uid,
      name: nickname,
      email: rawEmail,
      photoURL
    };

    outcome = 'success';
    const hashValue = encodeURIComponent(JSON.stringify(payload));
    return redirectWithClearCookie(`${origin}/#kakao_auth=${hashValue}`, isSecure);
  } catch (err) {
    console.error('[kakao-callback] Unexpected error:', err);
    outcome = 'error';
    return redirectWithClearCookie(`${origin}/?kakao_error=server_error`, isSecure);
  } finally {
    metric('kakao.auth', 1, { outcome });
    metric('kakao.auth_ms', Math.round(performance.now() - startedAt), { outcome });
  }
}
