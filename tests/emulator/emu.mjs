// Firebase エミュレーター（demo-day-scheduler）を直接たたく道具。本番には使えない（demo- のプロジェクト名はエミュレーター専用）
export const PROJECT = 'demo-day-scheduler';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const AUTH = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
const DOCS = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
/** エミュレーターでは「owner」でルールを通さずに読み書きできる（テストの準備用） */
export const OWNER = 'owner';
export const PASSWORD = 'abcdef';

async function post(url, body, token) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return res.json();
}

/** アカウントを作り、ID トークンを返す。uid を指定すると、その UID で作る（前の実行で作ってあれば付け替える） */
export async function account(email, uid) {
  if (uid) {
    const made = await post(`${AUTH}/projects/${PROJECT}/accounts`, { localId: uid, email, password: PASSWORD }, OWNER);
    if (made.error) {
      const upd = await post(`${AUTH}/projects/${PROJECT}/accounts:update`, { localId: uid, email, password: PASSWORD }, OWNER);
      if (upd.error) throw new Error(JSON.stringify(upd.error));
    }
  } else {
    const made = await post(`${AUTH}/accounts:signUp?key=demo-key`, { email, password: PASSWORD, returnSecureToken: true });
    if (made.error) throw new Error(JSON.stringify(made.error));
  }
  return signIn(email);
}

/** ログインして { uid, token } を返す。ログインできなければ null */
export async function signIn(email) {
  const r = await post(`${AUTH}/accounts:signInWithPassword?key=demo-key`, { email, password: PASSWORD, returnSecureToken: true });
  return r.error ? null : { uid: r.localId, token: r.idToken };
}

function encode(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
}

function decode(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, decode(x)]));
}

const headers = (token) => (token ? { authorization: `Bearer ${token}` } : {});

/** 読む。{ status, data } */
export async function read(path, token) {
  const res = await fetch(`${DOCS}/${path}`, { headers: headers(token) });
  const body = await res.json();
  return { status: res.status, data: res.ok && body.fields ? decode({ mapValue: { fields: body.fields } }) : null, body };
}

/** 書く。merge: true なら渡した項目だけを書き換える（アプリの setDoc(..., { merge: true }) と同じ） */
export async function write(path, data, token, { merge = false } = {}) {
  const mask = merge ? '?' + Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&') : '';
  const res = await fetch(`${DOCS}/${path}${mask}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', ...headers(token) },
    body: JSON.stringify({ fields: encode(data).mapValue.fields }),
  });
  return res.status;
}

export async function remove(path, token) {
  return (await fetch(`${DOCS}/${path}`, { method: 'DELETE', headers: headers(token) })).status;
}

export const run = Date.now().toString(36);
