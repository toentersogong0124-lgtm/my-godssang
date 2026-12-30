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

const DEFAULT_FIREBASE_WEB_API_KEY = 'AIzaSyBPOKtlr8FDR_qd69w689mo7lqfwDoDFFA';
const MAX_USER_STATE_BYTES = 900000;

/**
 * Verify a Firebase Auth ID token using Google Identity Toolkit REST API.
 * Returns { uid, email } on success, or null if invalid/expired.
 */
export async function verifyFirebaseIdToken(idToken) {
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken) return null;

  const apiKey = (process.env.FIREBASE_WEB_API_KEY || DEFAULT_FIREBASE_WEB_API_KEY).trim();
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: cleanToken })
    }
  );

  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const user = data && Array.isArray(data.users) ? data.users[0] : null;
  if (!user || !user.localId) return null;

  return {
    uid: String(user.localId),
    email: String(user.email || '').trim()
  };
}

/**
 * Read a user's synced application state snapshot from Firestore `user_states/{uid}`.
 */
export async function readUserState(uid) {
  if (!uid) throw new Error('uid is required to read user state');
  const sa = parseServiceAccount();
  if (!sa) {
    return { ok: false, skipped: true, reason: 'FIREBASE_SERVICE_ACCOUNT_JSON not configured' };
  }

  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const token = await getGoogleAccessToken(sa);
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/user_states/${encodeURIComponent(uid)}`;

  const res = await fetch(docUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (res.status === 404) {
    return { ok: true, exists: false, state: null, updatedAt: 0 };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore user_state read error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const doc = await res.json().catch(() => null);
  const fields = (doc && doc.fields) || {};
  const rawJson = fields.stateJson && typeof fields.stateJson.stringValue === 'string'
    ? fields.stateJson.stringValue
    : '';
  const updatedAtRaw = (fields.updatedAt && (fields.updatedAt.integerValue || fields.updatedAt.doubleValue)) || 0;
  const updatedAt = Number(updatedAtRaw) || 0;

  if (!rawJson) {
    return { ok: true, exists: false, state: null, updatedAt: 0 };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: true, exists: false, state: null, updatedAt: 0 };
  }

  return { ok: true, exists: true, state: parsed, updatedAt };
}

/**
 * Write a user's synced application state snapshot to Firestore `user_states/{uid}`.
 */
export async function writeUserState({ uid, email = '', stateJson, updatedAt }) {
  if (!uid) throw new Error('uid is required to write user state');
  const serialized = typeof stateJson === 'string' ? stateJson : JSON.stringify(stateJson || {});
  if (Buffer.byteLength(serialized, 'utf8') > MAX_USER_STATE_BYTES) {
    throw new Error('User state payload exceeds maximum allowed size');
  }

  const sa = parseServiceAccount();
  if (!sa) {
    return { ok: false, skipped: true, reason: 'FIREBASE_SERVICE_ACCOUNT_JSON not configured' };
  }

  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const token = await getGoogleAccessToken(sa);
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/user_states/${encodeURIComponent(uid)}`;
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0
    ? Math.floor(updatedAt)
    : Date.now();

  const fields = {
    uid: toFirestoreField(uid),
    email: toFirestoreField(email),
    stateJson: toFirestoreField(serialized),
    updatedAt: toFirestoreField(ts),
    serverSavedAt: toFirestoreField(Date.now())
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
    throw new Error(`Firestore user_state write error (${res.status}): ${errText.slice(0, 220)}`);
  }

  return { ok: true, uid, updatedAt: ts };
}
