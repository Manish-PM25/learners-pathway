# Partner Management Edge Function

This Edge Function provides a comprehensive API for managing partner integrations, including self-serve registration, admin approval workflows, credential management with encryption, and logo upload capabilities.

## Environment Variables

The following environment variables must be configured:

- `SUPABASE_URL`: Your Supabase project URL
- `SUPABASE_ANON_KEY`: Supabase anonymous key for user authentication
- `SUPABASE_SERVICE_ROLE_KEY`: Service role key for admin operations (bypasses RLS)
- `PARTNER_CREDENTIAL_KEY`: Base64-encoded 256-bit AES key for credential encryption

### Generating the Encryption Key

To generate a secure encryption key:

```bash
# Generate a 256-bit (32-byte) random key and encode it as base64
openssl rand -base64 32
```

Set this value as the `PARTNER_CREDENTIAL_KEY` environment variable.

## Required Headers

All requests must include:

- `Authorization: Bearer <jwt_token>` - User's JWT token from Supabase Auth

## API Endpoints

### 1. Self-Serve Partner Registration

**POST** `/partner-management/register`

Register a new partner. The partner will be created with `pending` status and require admin approval.

**Request Body:**
```json
{
  "basic_info": {
    "name": "Partner Name",
    "description": "Partner description",
    "website": "https://partner.com",
    "contact_email": "contact@partner.com",
    "contact_name": "John Doe"
  },
  "oauth_settings": {
    "client_id": "oauth-client-id",
    "client_secret": "oauth-client-secret",
    "redirect_uri": "https://partner.com/callback",
    "scopes": "read write"
  },
  "saml_settings": {
    "entity_id": "https://partner.com/saml",
    "sso_url": "https://partner.com/sso",
    "certificate": "-----BEGIN CERTIFICATE-----\n...",
    "private_key": "-----BEGIN PRIVATE KEY-----\n..."
  },
  "api_key_settings": {
    "api_key": "partner-api-key"
  },
  "integration_config": [
    {
      "integration_type": "webhook",
      "enabled": true,
      "config": {
        "custom_field": "value"
      },
      "webhook_url": "https://partner.com/webhook",
      "webhook_secret": "webhook-secret",
      "webhook_events": ["user.created", "user.updated"]
    }
  ]
}
```

**Response:**
```json
{
  "message": "Partner registered successfully",
  "partner": {
    "id": "uuid",
    "name": "Partner Name",
    "status": "pending"
  }
}
```

### 2. Admin Partner Creation

**POST** `/partner-management/create`

**Admin only.** Create a new partner with optional pre-approval.

**Request Body:** Same as registration, plus:
```json
{
  "status": "approved" // Optional: pending, approved, rejected, suspended
}
```

### 3. List Partners

**GET** `/partner-management`

List all partners. Admins see all partners; regular users only see approved partners.

**Response:**
```json
{
  "partners": [
    {
      "id": "uuid",
      "name": "Partner Name",
      "description": "Description",
      "website": "https://partner.com",
      "logo_url": "https://...",
      "status": "approved",
      "created_at": "2024-01-01T00:00:00Z"
    }
  ]
}
```

### 4. Get Partner Details

**GET** `/partner-management/:id`

Get detailed information about a specific partner. Admins see full details including credentials and integrations; regular users see basic info only.

**Response:**
```json
{
  "partner": {
    "id": "uuid",
    "name": "Partner Name",
    "description": "Description",
    "website": "https://partner.com",
    "logo_url": "https://...",
    "status": "approved",
    "contact_email": "contact@partner.com",
    "contact_name": "John Doe",
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  },
  "credentials": [...], // Admin only
  "integrations": [...] // Admin only
}
```

### 5. Approve/Update Partner Status

**PUT** `/partner-management/:id/approve`

**Admin only.** Update a partner's approval status.

**Request Body:**
```json
{
  "status": "approved", // pending, approved, rejected, suspended
  "reason": "Optional reason for status change"
}
```

**Response:**
```json
{
  "message": "Partner status updated to approved",
  "partner": {
    "id": "uuid",
    "name": "Partner Name",
    "status": "approved"
  }
}
```

### 6. Update Partner

**PUT** `/partner-management/:id`

**Admin only.** Update partner details, credentials, or integrations.

**Request Body:**
```json
{
  "basic_info": {
    "name": "Updated Name"
  },
  "oauth_settings": {
    "client_secret": "new-secret"
  },
  "logo_url": "https://..."
}
```

All fields are optional. Only provided fields will be updated.

### 7. Delete Partner

**DELETE** `/partner-management/:id`

**Admin only.** Delete a partner and all associated credentials and integrations.

**Response:**
```json
{
  "message": "Partner deleted successfully"
}
```

### 8. Generate Logo Upload URL

**POST** `/partner-management/upload-url`

**Admin only.** Generate a signed URL for uploading a partner logo to the `partner-logos` storage bucket.

**Request Body:**
```json
{
  "partner_id": "uuid",
  "file_name": "logo.png",
  "content_type": "image/png"
}
```

**Response:**
```json
{
  "upload_url": "https://...",
  "path": "partner-id/timestamp-logo.png",
  "token": "...",
  "expires_at": "2024-01-01T01:00:00Z"
}
```

## Security Features

### Credential Encryption

All sensitive credential fields are encrypted using AES-GCM encryption before storage:

- OAuth client secrets
- SAML certificates and private keys
- API keys
- Webhook secrets

Each encrypted value is stored with:
- `*_encrypted`: Base64-encoded ciphertext
- `*_iv`: Base64-encoded initialization vector
- `encryption_version`: Version identifier for future key rotation

### Access Control

- **RLS Policies:** Row-level security ensures proper access control at the database level
- **Admin Check:** Admin-only endpoints verify the user has the 'creator' role
- **Redaction:** Non-admin users never see encrypted credentials or sensitive configuration

### Error Handling

All endpoints return clear HTTP status codes:

- `200`: Success
- `201`: Created
- `400`: Bad request (validation error)
- `401`: Authentication required
- `403`: Admin role required
- `404`: Not found
- `500`: Internal server error

Error responses include descriptive messages:
```json
{
  "error": "Detailed error message"
}
```

## Database Schema

### partners
- Basic partner information
- Status tracking (pending, approved, rejected, suspended)
- Approval metadata (who approved, when)

### partner_credentials
- Encrypted OAuth, SAML, and API key credentials
- Separate columns for each credential type
- Encryption metadata (IV, version)

### partner_integrations
- Integration configurations (LMS, SSO, API, webhook)
- JSONB config field for flexible integration-specific settings
- Webhook configuration with encrypted secrets

## Testing

Example using curl:

```bash
# Register a new partner
curl -X POST https://your-project.supabase.co/functions/v1/partner-management/register \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "basic_info": {
      "name": "Test Partner",
      "contact_email": "test@partner.com"
    },
    "oauth_settings": {
      "client_id": "test-client",
      "client_secret": "test-secret",
      "redirect_uri": "https://test.com/callback"
    }
  }'

# List partners (admin)
curl -X GET https://your-project.supabase.co/functions/v1/partner-management \
  -H "Authorization: Bearer YOUR_ADMIN_JWT_TOKEN"

# Approve a partner
curl -X PUT https://your-project.supabase.co/functions/v1/partner-management/:id/approve \
  -H "Authorization: Bearer YOUR_ADMIN_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status": "approved"}'
```

## Deployment

Deploy using the Supabase CLI:

```bash
supabase functions deploy partner-management
```

Set the required environment variables:

```bash
supabase secrets set PARTNER_CREDENTIAL_KEY=<base64-encoded-key>
```
