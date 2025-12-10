# Partner SSO and Sync Implementation

This document provides an overview of the partner SSO and synchronization implementation.

## Architecture Overview

The partner integration system consists of three main components:

1. **Database Schema** - Tables and policies for managing partners, users, sessions, and courses
2. **Edge Functions** - Serverless functions for SSO, sync, and webhooks
3. **Security Layer** - Encryption, JWT signing, and HMAC verification

## Database Schema

### Tables Created

#### `partners`
Stores partner organization information and configuration.
- **Type**: `oauth` or `saml`
- **Status**: `pending`, `approved`, or `suspended`
- **Configuration**: SSO endpoints, API endpoints, mapping configs
- **Security**: Encrypted credentials stored in `credentials_encrypted`

#### `partner_users`
Maps platform users to partner user IDs.
- Links `user_id` to `partner_user_id` for each partner
- Stores metadata like email
- Enforces unique constraints

#### `partner_user_sessions`
Tracks SSO session state and PKCE parameters.
- OAuth: Stores `state` and `pkce_verifier`
- SAML: Stores `saml_request_id`
- Expires after 15 minutes
- Records `returned_at` when user returns from partner

#### `partner_courses`
Cached partner course catalog data.
- External course ID and metadata
- Synchronized hourly via cron job
- Used for mapping partner completions to platform progress

### Modifications to Existing Tables

#### `progress`
Added `partner_course_id` column to link progress records to partner courses.

## Edge Functions

### 1. partner-sso

**Endpoints:**
- `POST /start` - Initiates SSO flow
- `GET|POST /callback` - Handles OAuth/SAML callbacks

**OAuth Flow:**
```
User → POST /start → Generate PKCE → Store session → Redirect to partner
Partner → Authorize → Redirect to /callback → Exchange code → Get user ID
Create/update partner_user → Issue JWT → Redirect with token
```

**SAML Flow:**
```
User → POST /start → Generate AuthnRequest → Store session → Redirect to partner
Partner → Authenticate → POST SAMLResponse to /callback → Validate → Extract user ID
Create/update partner_user → Issue JWT → Redirect with token
```

**JWT Payload:**
```json
{
  "userId": "platform-user-uuid",
  "partnerId": "partner-uuid",
  "partnerUserId": "partner's-user-id",
  "courseId": "course-uuid-if-specified",
  "exp": "15-minutes-from-now"
}
```

### 2. partner-sync

**Purpose:** Scheduled job to sync partner course catalogs

**Schedule:** Hourly (cron: `0 * * * *`)

**Process:**
1. Query all approved partners with `course_api_endpoint`
2. For OAuth partners, obtain access token via client credentials
3. Fetch course data from partner API
4. Apply field mapping from `course_mapping_config`
5. Upsert courses into `partner_courses`
6. Update `last_synced_at` or `last_sync_error`

**Field Mapping:**
The `course_mapping_config` JSONB allows partners to customize field names:
```json
{
  "id": "courseId",
  "title": "courseName",
  "description": "courseDescription",
  "duration_minutes": "durationInMinutes",
  "thumbnail_url": "imageUrl",
  "course_url": "courseLink"
}
```

### 3. partner-webhook

**Purpose:** Receives completion notifications from partners

**Endpoint:** `POST /partner-webhook?partnerId={uuid}`

**Headers:**
- `X-Webhook-Signature`: HMAC-SHA256 signature (optional but recommended)
- `Content-Type`: `application/json`

**Payload:**
```json
{
  "partner_user_id": "partner's-user-id",
  "course_id": "platform-course-uuid-optional",
  "external_course_id": "partner-course-id-optional",
  "completed": true,
  "progress_percentage": 100,
  "completed_at": "2024-01-15T10:30:00Z",
  "metadata": {}
}
```

**Process:**
1. Verify HMAC signature if provided
2. Look up platform user from `partner_user_id`
3. Find course by `course_id` or `external_course_id`
4. Create/update progress record
5. Update session `returned_at` if completed

## Security Implementation

### Credential Encryption
- Uses AES-256-GCM encryption
- Key: `PARTNER_CREDENTIALS_KEY` (32 characters)
- Stores IV with ciphertext
- Base64 encoding for storage

### JWT Signing
- Algorithm: HS256
- Secret: `PARTNER_SSO_JWT_SECRET`
- Expiry: 15 minutes
- Payload includes user and partner context

### HMAC Verification
- Algorithm: HMAC-SHA256
- Secret: `webhook_secret` from encrypted credentials
- Signature format: `sha256=<hex-digest>`
- Constant-time comparison prevents timing attacks

### Row Level Security (RLS)
- Partners: Only approved partners visible to authenticated users
- Partner Users: Users can only see/manage their own mappings
- Partner Courses: Visible only if partner is approved
- Partner Sessions: Users can only see their own sessions

## Integration Patterns

### Adding a New Partner (OAuth)

1. **Create Partner Record:**
```sql
INSERT INTO partners (name, type, status, authorize_endpoint, token_endpoint, client_id, credentials_encrypted)
VALUES (
  'Example Partner',
  'oauth',
  'approved',
  'https://partner.com/oauth/authorize',
  'https://partner.com/oauth/token',
  'client-id-from-partner',
  '<encrypted-credentials>'
);
```

2. **Encrypt Credentials:**
```typescript
import { encryptCredentials } from './_shared/crypto.ts';
const encrypted = await encryptCredentials({
  client_secret: 'secret-from-partner',
  webhook_secret: 'shared-webhook-secret'
});
```

3. **Configure Course Sync (Optional):**
```sql
UPDATE partners SET
  course_api_endpoint = 'https://partner.com/api/courses',
  course_mapping_config = '{"id": "courseId", "title": "name"}'
WHERE id = '<partner-id>';
```

### Adding a New Partner (SAML)

1. **Create Partner Record:**
```sql
INSERT INTO partners (name, type, status, sso_url, x509_certificate, credentials_encrypted)
VALUES (
  'Example SAML Partner',
  'saml',
  'approved',
  'https://partner.com/saml/sso',
  '<x509-certificate-pem>',
  '<encrypted-credentials>'
);
```

2. **Provide Partner with:**
- Entity ID/Issuer: `<your-supabase-url>`
- ACS URL: `<your-supabase-url>/functions/v1/partner-sso/callback`
- NameID Format: `urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified`

### Initiating SSO from Frontend

```typescript
const response = await fetch(
  `${SUPABASE_URL}/functions/v1/partner-sso/start`,
  {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      partnerId: 'partner-uuid',
      courseId: 'course-uuid-optional',
    }),
  }
);

const { redirectUrl } = await response.json();
window.location.href = redirectUrl;
```

### Handling Partner Redirect

After SSO completes, the partner should redirect to their `webhook_return_url` with the JWT:
```
https://partner.com/return?token=<jwt>&courseId=<course-id>
```

The partner can then:
1. Verify the JWT signature
2. Extract user identity
3. Auto-login the user
4. Present the course

## Monitoring and Troubleshooting

### Logs
All edge functions log to Supabase Edge Function logs:
- SSO errors (invalid credentials, expired sessions)
- Sync errors (API failures, mapping issues)
- Webhook errors (signature verification, unknown users)

### Database Queries

**Check recent SSO sessions:**
```sql
SELECT * FROM partner_user_sessions
ORDER BY created_at DESC
LIMIT 10;
```

**Check sync status:**
```sql
SELECT name, last_synced_at, last_sync_error
FROM partners
WHERE status = 'approved';
```

**Check partner course counts:**
```sql
SELECT p.name, COUNT(pc.id) as course_count
FROM partners p
LEFT JOIN partner_courses pc ON pc.partner_id = p.id
GROUP BY p.id, p.name;
```

### Common Issues

1. **SSO flow fails at callback**
   - Check PKCE verifier matches
   - Verify token endpoint is correct
   - Check credentials are not expired

2. **Sync fails**
   - Verify API endpoint is accessible
   - Check OAuth credentials are valid
   - Review field mapping configuration

3. **Webhook rejected**
   - Verify HMAC signature calculation
   - Check webhook_secret matches
   - Ensure partner_user_id exists

## Future Enhancements

Potential improvements to consider:

1. **Multi-factor authentication** for SSO flows
2. **Incremental sync** based on last modified timestamps
3. **Retry logic** for failed sync attempts
4. **Partner analytics dashboard** showing usage metrics
5. **Self-service partner portal** for configuration
6. **Batch webhook processing** for high-volume partners
7. **Course recommendation engine** based on partner data
8. **Cross-partner progress tracking** and certificates
