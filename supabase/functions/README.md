# Partner SSO and Sync Edge Functions

This directory contains Supabase Edge Functions that power partner SSO authentication and catalog synchronization.

## Functions

### partner-sso

Handles OAuth 2.0 and SAML SSO flows for partner integrations.

**Endpoints:**

- `POST /partner-sso/start` - Initiates SSO flow
  - Request body: `{ partnerId: string, courseId?: string }`
  - Returns: `{ redirectUrl: string }`
  - Requires: Bearer token in Authorization header

- `GET/POST /partner-sso/callback` - Handles OAuth/SAML callbacks
  - Query params: `code`, `state` (OAuth) or `SAMLResponse`, `RelayState` (SAML)
  - Returns: Redirects to partner with JWT token or returns token JSON

**OAuth Flow:**
1. Generates PKCE state and verifier
2. Stores session in `partner_user_sessions`
3. Redirects to partner's authorization endpoint
4. Exchanges auth code for access token at callback
5. Creates/updates partner user mapping
6. Issues short-lived JWT and redirects

**SAML Flow:**
1. Generates SAML AuthnRequest XML
2. Stores session with request ID
3. Redirects to partner's SSO URL
4. Validates SAML response and certificate at callback
5. Extracts user identity
6. Issues short-lived JWT and redirects

### partner-sync

Synchronizes partner course catalogs on a scheduled basis (hourly cron job).

**Endpoint:**

- `POST /partner-sync` - Triggers sync for all approved partners
  - Returns: `{ total: number, successful: number, failed: number, results: Array }`
  - No authentication required (called by Supabase cron)

**Process:**
1. Fetches all approved partners with `course_api_endpoint`
2. For OAuth partners, obtains access token using client credentials
3. Fetches course data from partner API
4. Maps fields using `course_mapping_config`
5. Upserts courses into `partner_courses` table
6. Updates `last_synced_at` and `last_sync_error` on partner record

### partner-webhook

Receives webhook callbacks from partners when learners complete courses.

**Endpoint:**

- `POST /partner-webhook?partnerId={uuid}` - Receives completion webhook
  - Request body: `{ partner_user_id: string, course_id?: string, external_course_id?: string, completed?: boolean, progress_percentage?: number, completed_at?: string, metadata?: object }`
  - Headers: `X-Webhook-Signature` (optional HMAC signature)
  - Returns: `{ success: true }`

**Process:**
1. Verifies HMAC signature if provided (using `webhook_secret` from credentials)
2. Looks up platform user from `partner_user_id`
3. Finds course by `course_id` or `external_course_id`
4. Creates/updates progress record
5. Updates session `returned_at` if completion detected

## Environment Variables

Required environment variables (set in Supabase project settings):

- `SUPABASE_URL` - Your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` - Service role key for admin operations
- `PARTNER_CREDENTIALS_KEY` - 32-character key for AES-256 encryption
- `PARTNER_SSO_JWT_SECRET` - Secret for signing partner JWT tokens

## Shared Utilities

### _shared/crypto.ts

Provides AES-GCM encryption/decryption for partner credentials:
- `encryptCredentials(data)` - Encrypts object to base64 string
- `decryptCredentials(encrypted)` - Decrypts base64 string to object

### _shared/jwt.ts

JWT signing and verification for partner tokens:
- `createPartnerJWT(payload)` - Creates 15-minute JWT with HS256
- `verifyPartnerJWT(token)` - Verifies and decodes JWT

### _shared/supabase.ts

Supabase admin client and auth helper:
- `supabaseAdmin` - Client with service role key
- `getAuthToken(req)` - Extracts Bearer token from request

## Deployment

Edge functions are automatically deployed when pushed to the repository. The cron job for `partner-sync` runs hourly as configured in `config.toml`.

## Security

- All partner credentials are encrypted at rest using AES-256-GCM
- Webhook signatures are verified using HMAC-SHA256
- JWT tokens are short-lived (15 minutes) and signed with HS256
- RLS policies ensure users can only access their own data
- Service role key is used only by edge functions, never exposed to clients
