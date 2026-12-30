// Shared request and signing helpers for the store listing adapters. Errors name the method,
// path and the store's own error text; they never include headers, request bodies or keys.
import { createPrivateKey, sign } from 'node:crypto';

const segment = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signJwt({ header, claims, privateKey, credentialName }) {
  const payload = `${segment(header)}.${segment(claims)}`;
  try {
    const key = createPrivateKey(privateKey);
    const signature = sign('sha256', Buffer.from(payload), {
      key,
      // ES256 signatures are the raw r||s pair; RSA ignores this option.
      dsaEncoding: 'ieee-p1363',
    });
    return `${payload}.${signature.toString('base64url')}`;
  } catch {
    throw new Error(`${credentialName} does not contain a usable private key`);
  }
}

export async function readBack(read) {
  try {
    return await read();
  } catch (error) {
    throw new Error(
      `${error.message}\nThe text was sent but could not be read back. Run a dry run to check it.`,
    );
  }
}

function storeErrorText(body) {
  try {
    const data = JSON.parse(body);
    const errors = data.errors ?? (data.error ? [data.error] : []);
    return errors
      .map((error) =>
        typeof error === 'string'
          ? error
          : [error.status, error.code, error.title, error.detail, error.message]
              .filter((part) => typeof part === 'string' || typeof part === 'number')
              .join(' '),
      )
      .join('; ')
      .slice(0, 600);
  } catch {
    return '';
  }
}

export async function requestJson(fetcher, label, url, { method = 'GET', headers, body, timeoutMs = 30_000 } = {}) {
  const where = `${label} ${method} ${new URL(url).pathname}`;
  let response;
  let text;
  try {
    response = await fetcher(url, {
      method,
      headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch {
    throw new Error(`${where} did not complete`);
  }
  if (!response.ok) {
    throw new Error(`${where} failed with ${response.status} ${storeErrorText(text)}`.trim());
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${where} returned a response that is not JSON`);
  }
}
