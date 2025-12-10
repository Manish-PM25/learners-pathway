import { create, verify } from 'https://deno.land/x/djwt@v3.0.2/mod.ts';

const JWT_SECRET = Deno.env.get('PARTNER_SSO_JWT_SECRET');

if (!JWT_SECRET) {
  throw new Error('PARTNER_SSO_JWT_SECRET environment variable is required');
}

const encoder = new TextEncoder();
const keyData = encoder.encode(JWT_SECRET);

async function getKey(): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createPartnerJWT(payload: Record<string, unknown>): Promise<string> {
  const key = await getKey();
  
  return await create(
    { alg: 'HS256', typ: 'JWT' },
    {
      ...payload,
      exp: Math.floor(Date.now() / 1000) + (15 * 60),
    },
    key
  );
}

export async function verifyPartnerJWT(token: string): Promise<Record<string, unknown>> {
  const key = await getKey();
  return await verify(token, key) as Record<string, unknown>;
}
