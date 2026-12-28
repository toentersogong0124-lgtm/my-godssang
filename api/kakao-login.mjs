import crypto from 'crypto';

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

export async function GET(request) {
  const origin = getOrigin(request);
  const restApiKey = (process.env.KAKAO_REST_API_KEY || '').trim();

  if (!restApiKey) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/?kakao_error=not_configured`
      }
    });
  }

  const reqUrl = new URL(request.url);
  const prompt = reqUrl.searchParams.get('prompt') === 'login' ? 'login' : '';
  const redirectUri = `${origin}/api/kakao-callback`;
  const state = crypto.randomBytes(16).toString('hex');

  const authParams = new URLSearchParams({
    client_id: restApiKey,
    redirect_uri: redirectUri,
    response_type: 'code',
    state
  });
  if (prompt) {
    authParams.set('prompt', prompt);
  }

  const kakaoAuthorizeUrl = `https://kauth.kakao.com/oauth/authorize?${authParams.toString()}`;
  const isSecure = origin.startsWith('https://');
  const cookieParts = [
    `kakao_oauth_state=${state}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=600'
  ];
  if (isSecure) cookieParts.push('Secure');

  return new Response(null, {
    status: 302,
    headers: {
      Location: kakaoAuthorizeUrl,
      'Set-Cookie': cookieParts.join('; '),
      'Cache-Control': 'no-store'
    }
  });
}
