import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { supabaseAdmin, getAuthToken } from '../_shared/supabase.ts';
import { decryptCredentials } from '../_shared/crypto.ts';
import { createPartnerJWT } from '../_shared/jwt.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function generateState(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array)).replace(/[^a-zA-Z0-9]/g, '');
}

function generatePKCEVerifier(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array)).replace(/[^a-zA-Z0-9]/g, '');
}

async function generatePKCEChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function handleStart(req: Request): Promise<Response> {
  try {
    const token = getAuthToken(req);
    if (!token) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { partnerId, courseId } = await req.json();
    
    if (!partnerId) {
      return new Response(JSON.stringify({ error: 'partnerId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: partner, error: partnerError } = await supabaseAdmin
      .from('partners')
      .select('*')
      .eq('id', partnerId)
      .eq('status', 'approved')
      .single();

    if (partnerError || !partner) {
      console.error('Partner fetch error:', partnerError);
      return new Response(JSON.stringify({ error: 'Partner not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const state = generateState();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    if (partner.type === 'oauth') {
      const pkceVerifier = generatePKCEVerifier();
      const pkceChallenge = await generatePKCEChallenge(pkceVerifier);

      const { error: sessionError } = await supabaseAdmin
        .from('partner_user_sessions')
        .insert({
          user_id: userData.user.id,
          partner_id: partnerId,
          course_id: courseId || null,
          state,
          pkce_verifier: pkceVerifier,
          expires_at: expiresAt.toISOString(),
        });

      if (sessionError) {
        console.error('Session creation error:', sessionError);
        return new Response(JSON.stringify({ error: 'Failed to create session' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const authorizeUrl = new URL(partner.authorize_endpoint);
      authorizeUrl.searchParams.set('client_id', partner.client_id);
      authorizeUrl.searchParams.set('response_type', 'code');
      authorizeUrl.searchParams.set('state', state);
      authorizeUrl.searchParams.set('code_challenge', pkceChallenge);
      authorizeUrl.searchParams.set('code_challenge_method', 'S256');
      authorizeUrl.searchParams.set('redirect_uri', `${Deno.env.get('SUPABASE_URL')}/functions/v1/partner-sso/callback`);

      return new Response(JSON.stringify({ redirectUrl: authorizeUrl.toString() }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } else if (partner.type === 'saml') {
      const samlRequestId = generateState();
      
      const { error: sessionError } = await supabaseAdmin
        .from('partner_user_sessions')
        .insert({
          user_id: userData.user.id,
          partner_id: partnerId,
          course_id: courseId || null,
          state,
          saml_request_id: samlRequestId,
          expires_at: expiresAt.toISOString(),
        });

      if (sessionError) {
        console.error('Session creation error:', sessionError);
        return new Response(JSON.stringify({ error: 'Failed to create session' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const issueInstant = new Date().toISOString();
      const acsUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/partner-sso/callback`;
      
      const samlRequest = `<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" 
        ID="${samlRequestId}" 
        Version="2.0" 
        IssueInstant="${issueInstant}" 
        Destination="${partner.sso_url}" 
        AssertionConsumerServiceURL="${acsUrl}">
        <saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${Deno.env.get('SUPABASE_URL')}</saml:Issuer>
      </samlp:AuthnRequest>`;

      const encodedSamlRequest = btoa(samlRequest);
      const samlUrl = new URL(partner.sso_url);
      samlUrl.searchParams.set('SAMLRequest', encodedSamlRequest);
      samlUrl.searchParams.set('RelayState', state);

      return new Response(JSON.stringify({ redirectUrl: samlUrl.toString() }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unsupported partner type' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Start SSO error:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

async function handleCallback(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const samlResponse = url.searchParams.get('SAMLResponse');
    const relayState = url.searchParams.get('RelayState');

    const sessionState = state || relayState;
    if (!sessionState) {
      return new Response('Missing state parameter', { status: 400 });
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from('partner_user_sessions')
      .select('*, partners(*)')
      .eq('state', sessionState)
      .is('returned_at', null)
      .single();

    if (sessionError || !session) {
      console.error('Session lookup error:', sessionError);
      return new Response('Invalid or expired session', { status: 400 });
    }

    if (new Date(session.expires_at) < new Date()) {
      return new Response('Session expired', { status: 400 });
    }

    const partner = session.partners;
    let partnerUserId: string | null = null;
    let partnerUserEmail: string | null = null;

    if (partner.type === 'oauth' && code) {
      const credentials = await decryptCredentials(partner.credentials_encrypted);
      
      const tokenResponse = await fetch(partner.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/partner-sso/callback`,
          client_id: partner.client_id,
          client_secret: credentials.client_secret as string,
          code_verifier: session.pkce_verifier,
        }),
      });

      if (!tokenResponse.ok) {
        const errorText = await tokenResponse.text();
        console.error('Token exchange failed:', errorText);
        return new Response('Failed to exchange authorization code', { status: 500 });
      }

      const tokenData = await tokenResponse.json();
      partnerUserId = tokenData.user_id || tokenData.sub;
      partnerUserEmail = tokenData.email;
    } else if (partner.type === 'saml' && samlResponse) {
      const decodedSaml = atob(samlResponse);
      
      if (partner.x509_certificate) {
        console.log('SAML response received, certificate validation would happen here');
      }

      const userIdMatch = decodedSaml.match(/<saml:NameID[^>]*>([^<]+)<\/saml:NameID>/);
      const emailMatch = decodedSaml.match(/<saml:Attribute Name="email"[^>]*>\s*<saml:AttributeValue[^>]*>([^<]+)<\/saml:AttributeValue>/);
      
      partnerUserId = userIdMatch ? userIdMatch[1] : null;
      partnerUserEmail = emailMatch ? emailMatch[1] : null;
    }

    if (!partnerUserId) {
      return new Response('Failed to extract partner user identity', { status: 500 });
    }

    await supabaseAdmin
      .from('partner_users')
      .upsert({
        partner_id: partner.id,
        user_id: session.user_id,
        partner_user_id: partnerUserId,
        metadata: { email: partnerUserEmail },
      }, {
        onConflict: 'partner_id,user_id',
      });

    const jwt = await createPartnerJWT({
      userId: session.user_id,
      partnerId: partner.id,
      partnerUserId,
      courseId: session.course_id,
    });

    await supabaseAdmin
      .from('partner_user_sessions')
      .update({ returned_at: new Date().toISOString() })
      .eq('id', session.id);

    const redirectUrl = partner.webhook_return_url || partner.course_api_endpoint;
    if (!redirectUrl) {
      return new Response(JSON.stringify({ success: true, token: jwt }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const finalUrl = new URL(redirectUrl);
    finalUrl.searchParams.set('token', jwt);
    if (session.course_id) {
      finalUrl.searchParams.set('courseId', session.course_id);
    }

    return Response.redirect(finalUrl.toString(), 302);
  } catch (error) {
    console.error('Callback error:', error);
    return new Response('Internal server error', { status: 500 });
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith('/start') && req.method === 'POST') {
    return handleStart(req);
  } else if (path.endsWith('/callback') && (req.method === 'GET' || req.method === 'POST')) {
    return handleCallback(req);
  }

  return new Response('Not Found', { status: 404 });
});
