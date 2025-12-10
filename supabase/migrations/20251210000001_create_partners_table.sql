-- Create partners table
CREATE TABLE IF NOT EXISTS public.partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_name text NOT NULL,
  contact_name text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  logo_url text,
  
  -- Authentication configuration
  auth_type text NOT NULL CHECK (auth_type IN ('oauth', 'saml')),
  
  -- OAuth fields
  oauth_client_id text,
  oauth_client_secret text, -- Should be encrypted in production
  oauth_authorization_url text,
  oauth_token_url text,
  oauth_scopes text,
  
  -- SAML fields
  saml_sso_url text,
  saml_entity_id text,
  saml_certificate text,
  
  -- Integration configuration
  api_endpoint text,
  api_key text, -- Should be encrypted in production
  webhook_url text,
  webhook_secret text,
  
  -- Status and sync tracking
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  last_sync_at timestamptz,
  sync_status text,
  sync_error text,
  
  -- Metadata
  notes text,
  rejection_reason text,
  
  -- Timestamps
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Create index on status for filtering
CREATE INDEX IF NOT EXISTS idx_partners_status ON public.partners(status);

-- Create index on organization name for searching
CREATE INDEX IF NOT EXISTS idx_partners_org_name ON public.partners(organization_name);

-- Add RLS policies
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- Allow public to insert (self-registration)
CREATE POLICY "Anyone can create partners"
ON public.partners
FOR INSERT
TO public
WITH CHECK (true);

-- Allow admins to view all partners
CREATE POLICY "Admins can view all partners"
ON public.partners
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'admin'
  )
);

-- Allow admins to update partners
CREATE POLICY "Admins can update partners"
ON public.partners
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'admin'
  )
);

-- Allow admins to delete partners
CREATE POLICY "Admins can delete partners"
ON public.partners
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'admin'
  )
);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_partners_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update updated_at
CREATE TRIGGER update_partners_updated_at_trigger
BEFORE UPDATE ON public.partners
FOR EACH ROW
EXECUTE FUNCTION public.update_partners_updated_at();

-- Create storage bucket for partner logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('partner-logos', 'partner-logos', true)
ON CONFLICT (id) DO NOTHING;

-- Add storage policies for partner logos
CREATE POLICY "Anyone can upload partner logos"
ON storage.objects
FOR INSERT
TO public
WITH CHECK (bucket_id = 'partner-logos');

CREATE POLICY "Anyone can view partner logos"
ON storage.objects
FOR SELECT
TO public
USING (bucket_id = 'partner-logos');

CREATE POLICY "Admins can update partner logos"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'partner-logos' AND
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'admin'
  )
);

CREATE POLICY "Admins can delete partner logos"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'partner-logos' AND
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'admin'
  )
);
