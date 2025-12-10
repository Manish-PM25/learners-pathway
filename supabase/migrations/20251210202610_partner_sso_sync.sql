-- Create enum for partner types
CREATE TYPE public.partner_type AS ENUM ('oauth', 'saml');

-- Create enum for partner approval status
CREATE TYPE public.partner_status AS ENUM ('pending', 'approved', 'suspended');

-- Create partners table
CREATE TABLE public.partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type partner_type NOT NULL,
  status partner_status NOT NULL DEFAULT 'pending',
  sso_url TEXT,
  token_endpoint TEXT,
  authorize_endpoint TEXT,
  client_id TEXT,
  x509_certificate TEXT,
  course_api_endpoint TEXT,
  course_mapping_config JSONB,
  webhook_return_url TEXT,
  credentials_encrypted TEXT,
  last_synced_at TIMESTAMPTZ,
  last_sync_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- Admins only for partner management (for now, allow authenticated users to view approved partners)
CREATE POLICY "Authenticated users can view approved partners"
  ON public.partners FOR SELECT
  TO authenticated
  USING (status = 'approved');

-- Create partner_users table (maps platform users to partner user IDs)
CREATE TABLE public.partner_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  partner_user_id TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, user_id),
  UNIQUE(partner_id, partner_user_id)
);

ALTER TABLE public.partner_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own partner user mappings"
  ON public.partner_users FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can manage own partner user mappings"
  ON public.partner_users FOR ALL
  USING (user_id = auth.uid());

-- Create partner_user_sessions table (tracks SSO sessions)
CREATE TABLE public.partner_user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  pkce_verifier TEXT,
  saml_request_id TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  returned_at TIMESTAMPTZ,
  return_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.partner_user_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own partner sessions"
  ON public.partner_user_sessions FOR SELECT
  USING (user_id = auth.uid());

-- Create index for quick session lookup
CREATE INDEX idx_partner_user_sessions_state ON public.partner_user_sessions(state);
CREATE INDEX idx_partner_user_sessions_expires ON public.partner_user_sessions(expires_at) WHERE returned_at IS NULL;

-- Create partner_courses table (synced from partner APIs)
CREATE TABLE public.partner_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID REFERENCES public.partners(id) ON DELETE CASCADE NOT NULL,
  external_course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  duration_minutes INTEGER,
  thumbnail_url TEXT,
  course_url TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(partner_id, external_course_id)
);

ALTER TABLE public.partner_courses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view partner courses"
  ON public.partner_courses FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partners
      WHERE partners.id = partner_id AND partners.status = 'approved'
    )
  );

-- Add triggers for updated_at
CREATE TRIGGER update_partners_updated_at
  BEFORE UPDATE ON public.partners
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_users_updated_at
  BEFORE UPDATE ON public.partner_users
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_partner_courses_updated_at
  BEFORE UPDATE ON public.partner_courses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Add partner_course_id to progress table to track partner course progress
ALTER TABLE public.progress ADD COLUMN partner_course_id UUID REFERENCES public.partner_courses(id) ON DELETE SET NULL;

-- Create index for partner course progress lookups
CREATE INDEX idx_progress_partner_course ON public.progress(partner_course_id) WHERE partner_course_id IS NOT NULL;
