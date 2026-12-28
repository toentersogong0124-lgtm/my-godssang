import crypto from 'crypto';

const DEFAULT_PROJECT_ID = 'god-life-ec5b2';

function parseServiceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    if (raw.startsWith('{')) return JSON.parse(raw);
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    return JSON.parse(decoded);
  } catch (err) {
    console.error('[firestoreAdmin] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    return null;
  }
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getGoogleAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/datastore',
      iat: now,
      exp: now + 3600
    })
  );

  const unsigned = `${header}.${claim}`;
  const privateKey = String(sa.private_key || '').replace(/\\n/g, '\n');
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(privateKey);
  const jwt = `${unsigned}.${base64UrlEncode(signature)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google OAuth token error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data.access_token;
}

function toFirestoreField(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  return { stringValue: String(val ?? '') };
}

export function hasFirestoreAdminConfig() {
  return Boolean(parseServiceAccount());
}

/**
 * Mint a Firebase Auth Custom Token (RS256 JWT) using the existing Service Account.
 * Lets Kakao-authenticated users sign in as real Firebase Auth users (zero external deps).
 */
export function createFirebaseCustomToken(uid, claims = {}) {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || cleanUid.length > 128) {
    throw new Error('Invalid uid for Firebase custom token');
  }
  const sa = parseServiceAccount();
  if (!sa || !sa.client_email || !sa.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payloadObj = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid: cleanUid
  };
  if (claims && typeof claims === 'object' && Object.keys(claims).length > 0) {
    payloadObj.claims = claims;
  }

  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const unsigned = `${header}.${payload}`;
  const privateKey = String(sa.private_key).replace(/\\n/g, '\n');
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(privateKey);
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

export async function writeUserMembership({
  uid,
  email = '',
  tier = 'free',
  status = 'active',
  creemCustomerId = '',
  creemOrderId = '',
  creemSubscriptionId = '',
  productId = '',
  source = 'creem_webhook'
}) {
  if (!uid) throw new Error('uid is required to write membership');
  const sa = parseServiceAccount();
  if (!sa) {
    return { ok: false, skipped: true, reason: 'FIREBASE_SERVICE_ACCOUNT_JSON not configured' };
  }

  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const token = await getGoogleAccessToken(sa);
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/memberships/${encodeURIComponent(uid)}`;

  const fields = {
    uid: toFirestoreField(uid),
    email: toFirestoreField(email),
    tier: toFirestoreField(tier),
    status: toFirestoreField(status),
    creemCustomerId: toFirestoreField(creemCustomerId),
    creemOrderId: toFirestoreField(creemOrderId),
    creemSubscriptionId: toFirestoreField(creemSubscriptionId),
    productId: toFirestoreField(productId),
    source: toFirestoreField(source),
    updatedAt: toFirestoreField(Date.now())
  };

  const res = await fetch(docUrl, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ fields })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore membership write error (${res.status}): ${errText.slice(0, 220)}`);
  }

  return { ok: true, uid, tier, status };
}
