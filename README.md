# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/bfd8e9d3-aa43-473d-b0bc-bd6a56a5f7a2

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/bfd8e9d3-aa43-473d-b0bc-bd6a56a5f7a2) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS
- Supabase (Auth, Database, Storage, Edge Functions)

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/bfd8e9d3-aa43-473d-b0bc-bd6a56a5f7a2) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)

## Supabase Edge Functions

This project includes Supabase Edge Functions for serverless API endpoints.

### Partner Management API

The `partner-management` Edge Function provides a comprehensive API for managing partner integrations with the following features:

- **Self-serve registration**: Partners can register themselves with their OAuth/SAML credentials
- **Admin approval workflow**: Admins can approve, reject, or suspend partner applications
- **Credential encryption**: All sensitive data (OAuth secrets, SAML keys, API keys) are encrypted using AES-GCM
- **Integration management**: Support for LMS, SSO, API, and webhook integrations
- **Logo upload**: Secure signed URL generation for partner logo uploads

See [supabase/functions/partner-management/README.md](./supabase/functions/partner-management/README.md) for detailed API documentation.

**Required Environment Variables:**
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PARTNER_CREDENTIAL_KEY` - Generate with: `openssl rand -base64 32`

**Deploy Edge Functions:**
```bash
# Deploy the partner management function
supabase functions deploy partner-management

# Set the encryption key secret
supabase secrets set PARTNER_CREDENTIAL_KEY=<your-base64-key>
```
