/**
 * Authentication and authorization helpers for Edge Functions
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

export interface AuthContext {
  userId: string;
  isAdmin: boolean;
  supabase: ReturnType<typeof createClient>;
}

/**
 * Extract and validate JWT from Authorization header
 */
export async function getAuthContext(request: Request): Promise<AuthContext | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) {
    return null;
  }

  const token = authHeader.replace('Bearer ', '');
  if (!token) {
    return null;
  }

  // Create Supabase client with user's token
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase configuration');
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
  });

  // Get user from token
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return null;
  }

  // Check if user is admin (has 'creator' role)
  const { data: roles } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'creator')
    .maybeSingle();

  return {
    userId: user.id,
    isAdmin: !!roles,
    supabase,
  };
}

/**
 * Get Supabase admin client (bypasses RLS)
 */
export function getAdminClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing Supabase admin configuration');
  }

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Check if user has admin role
 */
export async function checkAdminRole(userId: string): Promise<boolean> {
  const adminClient = getAdminClient();
  
  const { data } = await adminClient
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('role', 'creator')
    .maybeSingle();

  return !!data;
}

/**
 * Require authentication
 */
export function requireAuth(context: AuthContext | null): AuthContext {
  if (!context) {
    throw new Error('Authentication required');
  }
  return context;
}

/**
 * Require admin role
 */
export function requireAdmin(context: AuthContext | null): AuthContext {
  const auth = requireAuth(context);
  if (!auth.isAdmin) {
    throw new Error('Admin role required');
  }
  return auth;
}
