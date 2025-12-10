# Partner Management API - Quick Start Guide

Get up and running with the Partner Management API in 5 minutes.

## Prerequisites

- Supabase CLI installed: `npm install -g supabase`
- Supabase project (or run locally)
- OpenSSL (for generating encryption key)

## 1. Database Setup

Apply the migration to create partner tables:

```bash
# Local development
supabase db reset

# OR Production
supabase db push
```

This creates:
- `partners` table
- `partner_credentials` table
- `partner_integrations` table
- `partner-logos` storage bucket

## 2. Generate Encryption Key

```bash
openssl rand -base64 32
```

Save this key securely! Example output:
```
K7vJ8fX2mP9qL4nR5tY6uW3zB1cE0dG7hI8jK9lM2nO=
```

## 3. Configure Environment

Set the encryption key as a secret:

```bash
# For local development, create .env file in functions directory
echo "PARTNER_CREDENTIAL_KEY=K7vJ8fX2mP9qL4nR5tY6uW3zB1cE0dG7hI8jK9lM2nO=" > supabase/functions/.env

# For production
supabase secrets set PARTNER_CREDENTIAL_KEY=K7vJ8fX2mP9qL4nR5tY6uW3zB1cE0dG7hI8jK9lM2nO=
```

## 4. Deploy Function

```bash
# Local development
supabase functions serve partner-management

# Production
supabase functions deploy partner-management
```

## 5. Test the API

### Get your JWT token

```bash
# From your app's browser console or Supabase dashboard
const { data: { session } } = await supabase.auth.getSession();
console.log(session.access_token);
```

### Make a test request

```bash
# List partners (replace URL and TOKEN)
curl -X GET https://your-project.supabase.co/functions/v1/partner-management \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# Register a partner
curl -X POST https://your-project.supabase.co/functions/v1/partner-management/register \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "basic_info": {
      "name": "Test Partner",
      "contact_email": "test@partner.com",
      "website": "https://partner.com"
    },
    "oauth_settings": {
      "client_id": "test-client-id",
      "client_secret": "test-client-secret",
      "redirect_uri": "https://partner.com/callback"
    }
  }'
```

## 6. Set Up Admin User

To approve partners and use admin endpoints, you need a user with the 'creator' role:

```sql
-- In Supabase SQL Editor
INSERT INTO public.user_roles (user_id, role)
VALUES ('your-user-id-from-auth-users', 'creator');
```

Get your user ID:
```bash
# From browser console
const { data: { user } } = await supabase.auth.getUser();
console.log(user.id);
```

## 7. Frontend Integration

Install the example API service in your React app:

```typescript
// src/services/partnerApi.ts
// (Copy from INTEGRATION_EXAMPLES.md)

// Use in your components
import { usePartners } from '@/hooks/usePartners';

function PartnerList() {
  const { data, isLoading } = usePartners();
  // ...
}
```

## Common Issues

### "Authentication required"
- Make sure you're passing a valid JWT token in the Authorization header
- Token format: `Bearer YOUR_TOKEN`
- Check token hasn't expired

### "Admin role required"
- Verify user has 'creator' role in user_roles table
- Check RLS policies are enabled

### "PARTNER_CREDENTIAL_KEY environment variable is not set"
- Set the encryption key secret (step 3)
- Restart the function after setting secrets

### "Failed to create partner"
- Check request body matches the schema
- Review validation error messages
- Enable function logs: `supabase functions logs partner-management`

## Next Steps

- Read the [full API documentation](./README.md)
- Check out [integration examples](./INTEGRATION_EXAMPLES.md)
- Review the [implementation summary](./IMPLEMENTATION_SUMMARY.md)
- Set up [local development environment](../../SETUP.md)

## API Endpoints Summary

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/register` | POST | User | Self-serve registration |
| `/create` | POST | Admin | Admin-created partner |
| `/` | GET | User | List partners |
| `/:id` | GET | User | Get partner details |
| `/:id/approve` | PUT | Admin | Approve/reject |
| `/:id` | PUT | Admin | Update partner |
| `/:id` | DELETE | Admin | Delete partner |
| `/upload-url` | POST | Admin | Get logo upload URL |

## Support

- Check function logs: `supabase functions logs partner-management`
- Enable debug mode: `supabase functions serve --debug`
- Review error messages in API responses

Happy coding! 🚀
