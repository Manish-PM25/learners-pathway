# Supabase Setup Guide

This guide walks you through setting up the Supabase backend for the partner management system.

## Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) installed
- A Supabase project created (or use local development)

## Local Development Setup

1. **Start Supabase locally:**
   ```bash
   supabase start
   ```

2. **Apply migrations:**
   ```bash
   supabase db reset
   ```

3. **Generate TypeScript types:**
   ```bash
   supabase gen types typescript --local > src/integrations/supabase/types.ts
   ```

4. **Set up environment variables:**
   
   Copy `.env.example` to `.env` and fill in your values from `supabase status`.

## Production Setup

1. **Link your project:**
   ```bash
   supabase link --project-ref your-project-id
   ```

2. **Push migrations:**
   ```bash
   supabase db push
   ```

3. **Generate and update types:**
   ```bash
   supabase gen types typescript --linked > src/integrations/supabase/types.ts
   ```

4. **Deploy Edge Functions:**
   ```bash
   supabase functions deploy partner-management
   ```

5. **Set secrets for Edge Functions:**
   ```bash
   # Generate a secure encryption key
   export ENCRYPTION_KEY=$(openssl rand -base64 32)
   
   # Set the secret
   supabase secrets set PARTNER_CREDENTIAL_KEY="$ENCRYPTION_KEY"
   ```

   Note: Save this encryption key securely! You'll need it if you ever need to decrypt credentials.

## Database Schema

The partner management system includes three main tables:

### partners
Stores basic partner information and approval status.

### partner_credentials
Stores encrypted OAuth, SAML, and API credentials with encryption metadata.

### partner_integrations
Stores integration configurations for LMS, SSO, API, and webhook integrations.

## Storage Bucket

The `partner-logos` bucket is automatically created by the migration. It's configured to:
- Allow public read access
- Allow uploads/updates/deletes only for admin users (creator role)

## Testing the Setup

1. **Check database tables:**
   ```bash
   supabase db diff
   ```

2. **Test the Edge Function locally:**
   ```bash
   supabase functions serve partner-management
   ```

3. **Make a test request:**
   ```bash
   curl http://localhost:54321/functions/v1/partner-management \
     -H "Authorization: Bearer YOUR_JWT_TOKEN"
   ```

## Admin Role Setup

To test admin functionality, you need a user with the 'creator' role:

```sql
-- After creating a user via auth, add the creator role
INSERT INTO public.user_roles (user_id, role)
VALUES ('your-user-id', 'creator');
```

## Security Considerations

1. **Never commit the PARTNER_CREDENTIAL_KEY** to version control
2. **Store the encryption key securely** in a password manager
3. **Rotate the encryption key periodically** (requires re-encrypting existing credentials)
4. **Use service role key only in Edge Functions**, never in client code
5. **Review RLS policies** before deploying to production

## Troubleshooting

### Edge Function not working?
- Check that all environment variables are set: `supabase secrets list`
- Check function logs: `supabase functions logs partner-management`
- Verify JWT token is valid and not expired

### Can't create partners?
- Verify user has the 'creator' role in the user_roles table
- Check RLS policies are enabled and correct

### Encryption errors?
- Ensure PARTNER_CREDENTIAL_KEY is exactly 32 bytes (base64 encoded)
- Generate a new key if needed: `openssl rand -base64 32`

## Maintenance

### Backing up encryption key
```bash
# Get the current key (requires project owner access)
supabase secrets list
```

### Rotating encryption key
To rotate the encryption key, you need to:
1. Generate a new key
2. Deploy a migration function to re-encrypt all credentials with the new key
3. Update the PARTNER_CREDENTIAL_KEY secret

This is a complex operation - plan it carefully!
