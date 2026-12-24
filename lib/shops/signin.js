// Sign-in on the shop's own page (OAuth with PKCE) and the token we keep:
// one encrypted file per user and shop. Nothing here is ever logged.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { exchangeAuthorization, registerClient, startAuthorization } from '@modelcontextprotocol/sdk/client/auth.js';
import { readJSON, userDir, writeJSON } from '../store.js';
import { safeFetch } from './net.js';
import { ShopError } from './policy.js';

const STATE_MS = 10 * 60e3;
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

function localRedirect(uri) {
  let url;
  try { url = new URL(uri); } catch { throw new ShopError('bad_redirect'); }
  if (url.protocol !== 'http:' || !LOCAL.has(url.hostname) || url.username || url.password || url.hash) throw new ShopError('bad_redirect');
  return uri;
}

export function createSignIn({ shopOf, env, now, timeoutMs }) {
  const pending = new Map(); // state -> sign-in in progress (memory only, holds the PKCE verifier)
  const http = safeFetch(timeoutMs);
  const fileName = (shopId) => (shopOf(shopId), `shop-${shopId}.json`);
  const context = (uid, shopId) => Buffer.from(`${uid}:${shopId}`); // a file moved to another user will not open

  function key() {
    if (!env.SESSION_SECRET) throw new ShopError('no_secret');
    return Buffer.from(crypto.hkdfSync('sha256', env.SESSION_SECRET, 'jhola-shops', 'token-v1', 32));
  }

  function save(uid, shopId, record) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(context(uid, shopId));
    const data = Buffer.concat([cipher.update(JSON.stringify(record)), cipher.final()]);
    writeJSON(fileName(shopId), { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }, uid);
  }

  // The stored record, or null when missing, expired, tampered with or unreadable.
  function load(uid, shopId) {
    const saved = readJSON(fileName(shopId), null, uid);
    if (!saved || !env.SESSION_SECRET) return null;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(saved.iv, 'base64'), { authTagLength: 16 });
      decipher.setAAD(context(uid, shopId));
      decipher.setAuthTag(Buffer.from(saved.tag, 'base64'));
      const record = JSON.parse(Buffer.concat([decipher.update(Buffer.from(saved.data, 'base64')), decipher.final()]));
      return record.until && record.until <= now() ? null : record;
    } catch {
      return null;
    }
  }

  const forget = (uid, shopId) => fs.rmSync(path.join(userDir(uid), fileName(shopId)), { force: true });

  async function start(uid, shopId, redirectUri) {
    const shop = shopOf(shopId);
    localRedirect(redirectUri);
    key();
    userDir(uid);
    for (const [state, p] of pending) if (p.expires <= now()) pending.delete(state);
    const metadata = {
      issuer: shop.issuer, authorization_endpoint: shop.authorize, token_endpoint: shop.token,
      registration_endpoint: shop.register, response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
    };
    const state = crypto.randomBytes(32).toString('base64url');
    try {
      const client = await registerClient(shop.issuer, {
        metadata,
        fetchFn: http,
        clientMetadata: {
          client_name: 'Jhola', redirect_uris: [redirectUri], scope: shop.scope,
          grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none',
        },
      });
      const { authorizationUrl, codeVerifier } = await startAuthorization(shop.issuer, {
        metadata, clientInformation: client, redirectUrl: redirectUri, scope: shop.scope, state, resource: new URL(shop.resource),
      });
      pending.set(state, { uid, shopId, redirectUri, client, metadata, codeVerifier, expires: now() + STATE_MS });
      return { url: authorizationUrl.href };
    } catch {
      throw new ShopError('sign_in_failed');
    }
  }

  async function finish(uid, { code, state, iss } = {}) {
    const p = pending.get(state);
    pending.delete(state); // single use, whoever presents it
    if (!p || p.uid !== uid || p.expires <= now() || (iss && iss !== p.metadata.issuer)) throw new ShopError('bad_state');
    if (typeof code !== 'string' || !code) throw new ShopError('sign_in_failed');
    const shop = shopOf(p.shopId);
    let tokens;
    try {
      tokens = await exchangeAuthorization(shop.issuer, {
        metadata: p.metadata, clientInformation: p.client, authorizationCode: code, codeVerifier: p.codeVerifier,
        redirectUri: p.redirectUri, resource: new URL(shop.resource), fetchFn: http,
      });
    } catch {
      throw new ShopError('sign_in_failed');
    }
    // The refresh token is dropped on purpose: a sign-in lasts as long as the access token.
    save(uid, p.shopId, {
      token: tokens.access_token, clientId: p.client.client_id, scope: tokens.scope || null,
      until: tokens.expires_in ? now() + tokens.expires_in * 1000 : null,
    });
    return { shop: p.shopId };
  }

  function status(uid, shopId) {
    const record = load(uid, shopId);
    return { connected: !!record, until: record?.until ?? null, scope: record?.scope ?? null };
  }

  function token(uid, shopId) {
    const record = load(uid, shopId);
    if (!record) throw new ShopError('not_connected');
    return record.token;
  }

  // Ends it at the shop where possible; our copy goes either way.
  async function disconnect(uid, shopId) {
    const shop = shopOf(shopId);
    const record = load(uid, shopId);
    for (const [state, p] of pending) if (p.uid === uid && p.shopId === shopId) pending.delete(state);
    forget(uid, shopId);
    if (!record) return true;
    try {
      const res = await http(shop.revoke, {
        method: 'POST',
        headers: { authorization: `Bearer ${record.token}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: record.token, client_id: record.clientId }).toString(),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  return { start, finish, status, token, disconnect, forget };
}
