-- Create enum for partner status
CREATE TYPE public.partner_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');

-- Create partners table
CREATE TABLE public.partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  website TEXT,
  logo_url TEXT,
  status partner_status NOT NULL DEFAULT 'pending',
  contact_email TEXT NOT NULL,
  contact_name TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- Admins can do everything, partners can view their own
CREATE POLICY "Admins can manage all partners"
  ON public.partners FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );

CREATE POLICY "Users can view approved partners"
  ON public.partners FOR SELECT
  USING (status = 'approved');

-- Create partner_credentials table
CREATE TABLE public.partner_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  credential_type TEXT NOT NULL, -- 'oauth', 'saml', 'api_key'
  encrypted BOOLEAN NOT NULL DEFAULT true,
  encryption_version TEXT DEFAULT 'v1',
  
  -- OAuth fields (encrypted)
  oauth_client_id_encrypted TEXT,
  oauth_client_secret_encrypted TEXT,
  oauth_client_secret_iv TEXT,
  oauth_redirect_uri TEXT,
  oauth_scopes TEXT,
  
  -- SAML fields (encrypted)
  saml_entity_id TEXT,
  saml_sso_url TEXT,
  saml_certificate_encrypted TEXT,
  saml_certificate_iv TEXT,
  saml_private_key_encrypted TEXT,
  saml_private_key_iv TEXT,
  
  -- API Key fields (encrypted)
  api_key_encrypted TEXT,
  api_key_iv TEXT,
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, credential_type)
);

ALTER TABLE public.partner_credentials ENABLE ROW LEVEL SECURITY;

-- Only admins can manage credentials
CREATE POLICY "Admins can manage all credentials"
  ON public.partner_credentials FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );

-- Create partner_integrations table
CREATE TABLE public.partner_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  integration_type TEXT NOT NULL, -- 'lms', 'sso', 'api', 'webhook'
  enabled BOOLEAN NOT NULL DEFAULT true,
  
  -- Integration config (stored as JSONB for flexibility)
  config JSONB NOT NULL DEFAULT '{}',
  
  -- Webhook config
  webhook_url TEXT,
  webhook_secret_encrypted TEXT,
  webhook_secret_iv TEXT,
  webhook_events TEXT[], -- array of event types
  
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, integration_type)
);

ALTER TABLE public.partner_integrations ENABLE ROW LEVEL SECURITY;

-- Only admins can manage integrations
CREATE POLICY "Admins can manage all integrations"
  ON public.partner_integrations FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );

-- Add triggers for updated_at
CREATE TRIGGER update_partners_updated_at
  BEFORE UPDATE ON public.partners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_credentials_updated_at
  BEFORE UPDATE ON public.partner_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_integrations_updated_at
  BEFORE UPDATE ON public.partner_integrations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Create storage bucket for partner logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('partner-logos', 'partner-logos', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for partner logos
CREATE POLICY "Anyone can view partner logos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'partner-logos');

CREATE POLICY "Admins can upload partner logos"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'partner-logos' AND
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );

CREATE POLICY "Admins can update partner logos"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'partner-logos' AND
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );

CREATE POLICY "Admins can delete partner logos"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'partner-logos' AND
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = auth.uid() AND role = 'creator'
    )
  );
