-- Enable pgcrypto extension for encrypted storage
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Extend app_role enum to include admin role
ALTER TYPE public.app_role ADD VALUE 'admin' BEFORE 'creator';

-- Update has_role function to handle all roles including admin
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- Create partners table
CREATE TABLE public.partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  contact_email TEXT,
  contact_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected, suspended
  auth_method TEXT NOT NULL DEFAULT 'oauth', -- oauth, saml, api_key
  is_approved BOOLEAN DEFAULT false,
  approval_date TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  webhook_url TEXT,
  webhook_secret_encrypted BYTEA, -- encrypted secret
  metadata JSONB, -- additional partner metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- Partners RLS policies
CREATE POLICY "Admins can manage all partners"
  ON public.partners FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Authenticated users can view approved partners"
  ON public.partners FOR SELECT
  USING (auth.role() = 'authenticated' AND is_approved = true);

CREATE POLICY "Service role can manage all partners"
  ON public.partners FOR ALL
  USING (auth.role() = 'service_role');

-- Create partner_credentials table
CREATE TABLE public.partner_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  oauth_client_id TEXT,
  oauth_client_secret_encrypted BYTEA, -- encrypted
  oauth_tenant_id TEXT,
  saml_entity_id TEXT,
  saml_certificate_encrypted BYTEA, -- encrypted
  saml_sso_url TEXT,
  api_key_encrypted BYTEA, -- encrypted
  api_endpoint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.partner_credentials ENABLE ROW LEVEL SECURITY;

-- Partner credentials RLS policies - only service role can access
CREATE POLICY "Service role can manage credentials"
  ON public.partner_credentials FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Admins can view credentials"
  ON public.partner_credentials FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

-- Create partner_integrations table
CREATE TABLE public.partner_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  integration_type TEXT NOT NULL, -- user_sync, course_sync, grade_sync, enrollment_sync
  is_active BOOLEAN DEFAULT false,
  status TEXT NOT NULL DEFAULT 'inactive', -- inactive, syncing, active, error, paused
  last_synced_at TIMESTAMPTZ,
  next_sync_at TIMESTAMPTZ,
  config JSONB NOT NULL, -- integration-specific configuration
  mapping_config JSONB, -- field mapping configuration for data sync
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, integration_type)
);

ALTER TABLE public.partner_integrations ENABLE ROW LEVEL SECURITY;

-- Partner integrations RLS policies
CREATE POLICY "Service role can manage integrations"
  ON public.partner_integrations FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Admins can view integrations"
  ON public.partner_integrations FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

-- Create partner_courses table
CREATE TABLE public.partner_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE NOT NULL,
  external_course_id TEXT NOT NULL,
  external_course_name TEXT,
  external_course_url TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending', -- pending, synced, error, disabled
  is_active BOOLEAN DEFAULT true,
  last_synced_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, course_id)
);

ALTER TABLE public.partner_courses ENABLE ROW LEVEL SECURITY;

-- Partner courses RLS policies
CREATE POLICY "Service role can manage partner courses"
  ON public.partner_courses FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Authenticated users can view active partner courses"
  ON public.partner_courses FOR SELECT
  USING (is_active = true);

CREATE POLICY "Admins can manage all partner courses"
  ON public.partner_courses FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));

-- Create partner_user_sessions table
CREATE TABLE public.partner_user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  external_user_id TEXT NOT NULL,
  external_user_name TEXT,
  external_email TEXT,
  session_token_encrypted BYTEA, -- encrypted token
  refresh_token_encrypted BYTEA, -- encrypted refresh token
  token_expires_at TIMESTAMPTZ,
  last_activity_at TIMESTAMPTZ,
  metadata JSONB, -- additional session metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, partner_id)
);

ALTER TABLE public.partner_user_sessions ENABLE ROW LEVEL SECURITY;

-- Partner user sessions RLS policies
CREATE POLICY "Users can view their own sessions"
  ON public.partner_user_sessions FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage their own sessions"
  ON public.partner_user_sessions FOR ALL
  USING (user_id = auth.uid());

CREATE POLICY "Service role can manage all sessions"
  ON public.partner_user_sessions FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "Admins can view all sessions"
  ON public.partner_user_sessions FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

-- Create triggers for updated_at timestamps
CREATE TRIGGER update_partners_updated_at
  BEFORE UPDATE ON public.partners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_credentials_updated_at
  BEFORE UPDATE ON public.partner_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_integrations_updated_at
  BEFORE UPDATE ON public.partner_integrations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_courses_updated_at
  BEFORE UPDATE ON public.partner_courses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_user_sessions_updated_at
  BEFORE UPDATE ON public.partner_user_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
