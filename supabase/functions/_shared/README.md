# Shared Utilities for Edge Functions

This directory contains shared utilities used across multiple Edge Functions.

## Files

### auth.ts
Authentication and authorization helpers:
- `getAuthContext()` - Extract and validate JWT from request headers
- `getAdminClient()` - Get Supabase admin client (bypasses RLS)
- `checkAdminRole()` - Check if a user has admin privileges
- `requireAuth()` - Middleware to require authentication
- `requireAdmin()` - Middleware to require admin role

### encryption.ts
Credential encryption utilities using AES-GCM:
- `encrypt()` - Encrypt a plaintext string
- `decrypt()` - Decrypt an encrypted value
- `encryptCredentialField()` - Helper for encrypting credential fields
- `decryptCredentialField()` - Helper for decrypting credential fields

All encryption uses the Web Crypto API (`crypto.subtle`) with AES-GCM mode.

### validation.ts
Zod validation schemas and helpers:
- Partner registration schemas
- OAuth, SAML, and API key schemas
- Integration configuration schemas
- `validateRequest()` - Generic validation helper

## Usage Example

```typescript
import { getAuthContext, requireAdmin } from '../_shared/auth.ts';
import { encrypt, decrypt } from '../_shared/encryption.ts';
import { validateRequest, PartnerRegistrationSchema } from '../_shared/validation.ts';

// In your Edge Function
serve(async (req) => {
  // Get auth context
  const authContext = await getAuthContext(req);
  
  // Require admin
  const auth = requireAdmin(authContext);
  
  // Validate request
  const body = await req.json();
  const validation = validateRequest(PartnerRegistrationSchema, body);
  
  if (!validation.success) {
    return new Response(JSON.stringify({ error: validation.error }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  
  // Encrypt sensitive data
  const encrypted = await encrypt(validation.data.oauth_settings.client_secret);
  
  // ... rest of your logic
});
```

## Environment Variables

These utilities require the following environment variables:

- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_ANON_KEY` - Anonymous key for user authentication
- `SUPABASE_SERVICE_ROLE_KEY` - Service role key for admin operations
- `PARTNER_CREDENTIAL_KEY` - Base64-encoded 256-bit encryption key

## Security Notes

1. **Never expose the service role key** to client code
2. **Always encrypt sensitive credentials** before storage
3. **Use RLS policies** as a defense-in-depth measure
4. **Validate all input** using Zod schemas
5. **Implement proper error handling** to avoid leaking sensitive information
