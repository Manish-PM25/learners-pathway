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

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/bfd8e9d3-aa43-473d-b0bc-bd6a56a5f7a2) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)

## Partner SSO and Sync Integration

This project includes Supabase Edge Functions for partner SSO authentication and course catalog synchronization.

### Features

- **OAuth 2.0 and SAML SSO**: Authenticate users with external partners
- **Course Catalog Sync**: Automatically sync partner courses on an hourly schedule
- **Webhook Integration**: Receive completion updates from partners

### Setup

1. Apply the database migration:
   ```sh
   # The migration will be automatically applied when deploying to Supabase
   # File: supabase/migrations/20251210202610_partner_sso_sync.sql
   ```

2. Configure environment variables in Supabase Dashboard:
   - `PARTNER_CREDENTIALS_KEY` - 32-character encryption key
   - `PARTNER_SSO_JWT_SECRET` - JWT signing secret
   - See `supabase/functions/.env.example` for details

3. Deploy Edge Functions:
   ```sh
   # Functions are deployed automatically with the Supabase CLI
   # Or manually via the Supabase Dashboard
   ```

### Documentation

See `supabase/functions/README.md` for detailed documentation on:
- API endpoints and usage
- Security considerations
- Partner integration patterns
