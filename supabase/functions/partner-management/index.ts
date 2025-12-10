/**
 * Partner Management API Edge Function
 * 
 * REQUIRED ENVIRONMENT VARIABLES:
 * - SUPABASE_URL: Your Supabase project URL
 * - SUPABASE_ANON_KEY: Supabase anonymous key for user authentication
 * - SUPABASE_SERVICE_ROLE_KEY: Service role key for admin operations (bypasses RLS)
 * - PARTNER_CREDENTIAL_KEY: Base64-encoded 256-bit AES key for credential encryption
 * 
 * REQUIRED HEADERS:
 * - Authorization: Bearer <jwt_token> - User's JWT token from Supabase Auth
 * 
 * ENDPOINTS:
 * - POST /partner-management/register - Self-serve partner registration
 * - POST /partner-management/create - Admin-created partners
 * - GET /partner-management - List all partners (admins see all, others see approved only)
 * - GET /partner-management/:id - Get partner details
 * - PUT /partner-management/:id/approve - Approve/reject/suspend partner (admin only)
 * - PUT /partner-management/:id - Update partner details (admin only)
 * - DELETE /partner-management/:id - Delete partner (admin only)
 * - POST /partner-management/upload-url - Generate signed upload URL for partner logo (admin only)
 * 
 * ACCEPTANCE CRITERIA:
 * ✓ POSTing registration data creates partner + credentials + integration rows with encrypted payloads
 * ✓ Admins can approve/edit via the API
 * ✓ Responses never leak secrets (credentials are redacted for non-admins)
 * ✓ All routes return clear error codes
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { getAuthContext, getAdminClient, requireAuth, requireAdmin } from '../_shared/auth.ts';
import { encrypt, encryptCredentialField } from '../_shared/encryption.ts';
import {
  validateRequest,
  PartnerRegistrationSchema,
  AdminPartnerCreationSchema,
  PartnerStatusUpdateSchema,
  PartnerUpdateSchema,
  UploadURLRequestSchema,
} from '../_shared/validation.ts';

/**
 * CORS headers for all responses
 */
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, PUT, DELETE, OPTIONS',
};

/**
 * JSON response helper
 */
function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Error response helper
 */
function errorResponse(message: string, status = 400) {
  return jsonResponse({ error: message }, status);
}

/**
 * Redact sensitive fields from partner credentials
 */
function redactCredentials(credentials: any[], isAdmin: boolean) {
  if (isAdmin) {
    return credentials; // Admins see everything (but encrypted)
  }

  // Non-admins only see metadata, not actual credential values
  return credentials.map(cred => ({
    id: cred.id,
    partner_id: cred.partner_id,
    credential_type: cred.credential_type,
    created_at: cred.created_at,
    updated_at: cred.updated_at,
    // All encrypted fields are redacted
  }));
}

/**
 * Redact sensitive fields from partner integrations
 */
function redactIntegrations(integrations: any[], isAdmin: boolean) {
  if (isAdmin) {
    return integrations;
  }

  return integrations.map(int => ({
    id: int.id,
    partner_id: int.partner_id,
    integration_type: int.integration_type,
    enabled: int.enabled,
    created_at: int.created_at,
    updated_at: int.updated_at,
    // Sensitive config fields are redacted
  }));
}

/**
 * Handle partner registration (self-serve)
 */
async function handleRegister(request: Request, authContext: any) {
  const auth = requireAuth(authContext);
  const adminClient = getAdminClient();

  // Parse and validate request body
  const body = await request.json();
  const validation = validateRequest(PartnerRegistrationSchema, body);
  if (!validation.success) {
    return errorResponse(validation.error, 400);
  }

  const { basic_info, oauth_settings, saml_settings, api_key_settings, integration_config } = validation.data;

  try {
    // Create partner record
    const { data: partner, error: partnerError } = await adminClient
      .from('partners')
      .insert({
        ...basic_info,
        status: 'pending', // Self-serve registrations start as pending
        created_by: auth.userId,
      })
      .select()
      .single();

    if (partnerError) {
      console.error('Partner creation error:', partnerError);
      return errorResponse('Failed to create partner', 500);
    }

    // Create credentials if provided
    if (oauth_settings) {
      const encryptedSecret = await encryptCredentialField(oauth_settings.client_secret);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'oauth',
        encrypted: true,
        encryption_version: 'v1',
        oauth_client_id_encrypted: oauth_settings.client_id, // Store client_id as-is (not sensitive)
        oauth_client_secret_encrypted: encryptedSecret?.encrypted,
        oauth_client_secret_iv: encryptedSecret?.iv,
        oauth_redirect_uri: oauth_settings.redirect_uri,
        oauth_scopes: oauth_settings.scopes,
      });
    }

    if (saml_settings) {
      const encryptedCert = await encryptCredentialField(saml_settings.certificate);
      const encryptedKey = await encryptCredentialField(saml_settings.private_key);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'saml',
        encrypted: true,
        encryption_version: 'v1',
        saml_entity_id: saml_settings.entity_id,
        saml_sso_url: saml_settings.sso_url,
        saml_certificate_encrypted: encryptedCert?.encrypted,
        saml_certificate_iv: encryptedCert?.iv,
        saml_private_key_encrypted: encryptedKey?.encrypted,
        saml_private_key_iv: encryptedKey?.iv,
      });
    }

    if (api_key_settings) {
      const encryptedKey = await encryptCredentialField(api_key_settings.api_key);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'api_key',
        encrypted: true,
        encryption_version: 'v1',
        api_key_encrypted: encryptedKey?.encrypted,
        api_key_iv: encryptedKey?.iv,
      });
    }

    // Create integrations if provided
    if (integration_config && integration_config.length > 0) {
      for (const config of integration_config) {
        const encryptedWebhookSecret = config.webhook_secret
          ? await encryptCredentialField(config.webhook_secret)
          : null;

        await adminClient.from('partner_integrations').insert({
          partner_id: partner.id,
          integration_type: config.integration_type,
          enabled: config.enabled,
          config: config.config,
          webhook_url: config.webhook_url,
          webhook_secret_encrypted: encryptedWebhookSecret?.encrypted,
          webhook_secret_iv: encryptedWebhookSecret?.iv,
          webhook_events: config.webhook_events,
        });
      }
    }

    return jsonResponse({
      message: 'Partner registered successfully',
      partner: {
        id: partner.id,
        name: partner.name,
        status: partner.status,
      },
    }, 201);
  } catch (error) {
    console.error('Registration error:', error);
    return errorResponse('Registration failed: ' + error.message, 500);
  }
}

/**
 * Handle admin partner creation
 */
async function handleAdminCreate(request: Request, authContext: any) {
  const auth = requireAdmin(authContext);
  const adminClient = getAdminClient();

  const body = await request.json();
  const validation = validateRequest(AdminPartnerCreationSchema, body);
  if (!validation.success) {
    return errorResponse(validation.error, 400);
  }

  const { basic_info, oauth_settings, saml_settings, api_key_settings, integration_config, status } = validation.data;

  try {
    // Create partner with optional status override
    const { data: partner, error: partnerError } = await adminClient
      .from('partners')
      .insert({
        ...basic_info,
        status: status || 'approved', // Admins can create pre-approved partners
        created_by: auth.userId,
        approved_by: status === 'approved' ? auth.userId : null,
        approved_at: status === 'approved' ? new Date().toISOString() : null,
      })
      .select()
      .single();

    if (partnerError) {
      console.error('Partner creation error:', partnerError);
      return errorResponse('Failed to create partner', 500);
    }

    // Create credentials (same as registration)
    if (oauth_settings) {
      const encryptedSecret = await encryptCredentialField(oauth_settings.client_secret);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'oauth',
        encrypted: true,
        encryption_version: 'v1',
        oauth_client_id_encrypted: oauth_settings.client_id,
        oauth_client_secret_encrypted: encryptedSecret?.encrypted,
        oauth_client_secret_iv: encryptedSecret?.iv,
        oauth_redirect_uri: oauth_settings.redirect_uri,
        oauth_scopes: oauth_settings.scopes,
      });
    }

    if (saml_settings) {
      const encryptedCert = await encryptCredentialField(saml_settings.certificate);
      const encryptedKey = await encryptCredentialField(saml_settings.private_key);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'saml',
        encrypted: true,
        encryption_version: 'v1',
        saml_entity_id: saml_settings.entity_id,
        saml_sso_url: saml_settings.sso_url,
        saml_certificate_encrypted: encryptedCert?.encrypted,
        saml_certificate_iv: encryptedCert?.iv,
        saml_private_key_encrypted: encryptedKey?.encrypted,
        saml_private_key_iv: encryptedKey?.iv,
      });
    }

    if (api_key_settings) {
      const encryptedKey = await encryptCredentialField(api_key_settings.api_key);
      await adminClient.from('partner_credentials').insert({
        partner_id: partner.id,
        credential_type: 'api_key',
        encrypted: true,
        encryption_version: 'v1',
        api_key_encrypted: encryptedKey?.encrypted,
        api_key_iv: encryptedKey?.iv,
      });
    }

    // Create integrations
    if (integration_config && integration_config.length > 0) {
      for (const config of integration_config) {
        const encryptedWebhookSecret = config.webhook_secret
          ? await encryptCredentialField(config.webhook_secret)
          : null;

        await adminClient.from('partner_integrations').insert({
          partner_id: partner.id,
          integration_type: config.integration_type,
          enabled: config.enabled,
          config: config.config,
          webhook_url: config.webhook_url,
          webhook_secret_encrypted: encryptedWebhookSecret?.encrypted,
          webhook_secret_iv: encryptedWebhookSecret?.iv,
          webhook_events: config.webhook_events,
        });
      }
    }

    return jsonResponse({
      message: 'Partner created successfully',
      partner: {
        id: partner.id,
        name: partner.name,
        status: partner.status,
      },
    }, 201);
  } catch (error) {
    console.error('Admin creation error:', error);
    return errorResponse('Creation failed: ' + error.message, 500);
  }
}

/**
 * Handle partner approval/status update
 */
async function handleApproval(partnerId: string, request: Request, authContext: any) {
  const auth = requireAdmin(authContext);
  const adminClient = getAdminClient();

  const body = await request.json();
  const validation = validateRequest(PartnerStatusUpdateSchema, body);
  if (!validation.success) {
    return errorResponse(validation.error, 400);
  }

  const { status } = validation.data;

  try {
    const updateData: any = { status };

    if (status === 'approved') {
      updateData.approved_by = auth.userId;
      updateData.approved_at = new Date().toISOString();
    }

    const { data: partner, error } = await adminClient
      .from('partners')
      .update(updateData)
      .eq('id', partnerId)
      .select()
      .single();

    if (error) {
      console.error('Approval error:', error);
      return errorResponse('Failed to update partner status', 500);
    }

    if (!partner) {
      return errorResponse('Partner not found', 404);
    }

    return jsonResponse({
      message: `Partner status updated to ${status}`,
      partner: {
        id: partner.id,
        name: partner.name,
        status: partner.status,
      },
    });
  } catch (error) {
    console.error('Approval error:', error);
    return errorResponse('Approval failed: ' + error.message, 500);
  }
}

/**
 * Handle partner update
 */
async function handleUpdate(partnerId: string, request: Request, authContext: any) {
  const auth = requireAdmin(authContext);
  const adminClient = getAdminClient();

  const body = await request.json();
  const validation = validateRequest(PartnerUpdateSchema, body);
  if (!validation.success) {
    return errorResponse(validation.error, 400);
  }

  const { basic_info, oauth_settings, saml_settings, api_key_settings, integration_config, logo_url } = validation.data;

  try {
    // Update basic partner info
    if (basic_info || logo_url) {
      const updateData: any = {};
      if (basic_info) Object.assign(updateData, basic_info);
      if (logo_url) updateData.logo_url = logo_url;

      const { error } = await adminClient
        .from('partners')
        .update(updateData)
        .eq('id', partnerId);

      if (error) {
        console.error('Partner update error:', error);
        return errorResponse('Failed to update partner', 500);
      }
    }

    // Update OAuth credentials
    if (oauth_settings) {
      const encryptedSecret = oauth_settings.client_secret
        ? await encryptCredentialField(oauth_settings.client_secret)
        : null;

      const updateData: any = {};
      if (oauth_settings.client_id) updateData.oauth_client_id_encrypted = oauth_settings.client_id;
      if (encryptedSecret) {
        updateData.oauth_client_secret_encrypted = encryptedSecret.encrypted;
        updateData.oauth_client_secret_iv = encryptedSecret.iv;
      }
      if (oauth_settings.redirect_uri) updateData.oauth_redirect_uri = oauth_settings.redirect_uri;
      if (oauth_settings.scopes !== undefined) updateData.oauth_scopes = oauth_settings.scopes;

      await adminClient
        .from('partner_credentials')
        .upsert({
          partner_id: partnerId,
          credential_type: 'oauth',
          encrypted: true,
          encryption_version: 'v1',
          ...updateData,
        }, {
          onConflict: 'partner_id,credential_type',
        });
    }

    // Update SAML credentials
    if (saml_settings) {
      const encryptedCert = saml_settings.certificate
        ? await encryptCredentialField(saml_settings.certificate)
        : null;
      const encryptedKey = saml_settings.private_key
        ? await encryptCredentialField(saml_settings.private_key)
        : null;

      const updateData: any = {};
      if (saml_settings.entity_id) updateData.saml_entity_id = saml_settings.entity_id;
      if (saml_settings.sso_url) updateData.saml_sso_url = saml_settings.sso_url;
      if (encryptedCert) {
        updateData.saml_certificate_encrypted = encryptedCert.encrypted;
        updateData.saml_certificate_iv = encryptedCert.iv;
      }
      if (encryptedKey) {
        updateData.saml_private_key_encrypted = encryptedKey.encrypted;
        updateData.saml_private_key_iv = encryptedKey.iv;
      }

      await adminClient
        .from('partner_credentials')
        .upsert({
          partner_id: partnerId,
          credential_type: 'saml',
          encrypted: true,
          encryption_version: 'v1',
          ...updateData,
        }, {
          onConflict: 'partner_id,credential_type',
        });
    }

    // Update API key credentials
    if (api_key_settings) {
      const encryptedKey = await encryptCredentialField(api_key_settings.api_key);

      await adminClient
        .from('partner_credentials')
        .upsert({
          partner_id: partnerId,
          credential_type: 'api_key',
          encrypted: true,
          encryption_version: 'v1',
          api_key_encrypted: encryptedKey?.encrypted,
          api_key_iv: encryptedKey?.iv,
        }, {
          onConflict: 'partner_id,credential_type',
        });
    }

    // Update integrations
    if (integration_config && integration_config.length > 0) {
      for (const config of integration_config) {
        const encryptedWebhookSecret = config.webhook_secret
          ? await encryptCredentialField(config.webhook_secret)
          : null;

        await adminClient
          .from('partner_integrations')
          .upsert({
            partner_id: partnerId,
            integration_type: config.integration_type,
            enabled: config.enabled ?? true,
            config: config.config ?? {},
            webhook_url: config.webhook_url,
            webhook_secret_encrypted: encryptedWebhookSecret?.encrypted,
            webhook_secret_iv: encryptedWebhookSecret?.iv,
            webhook_events: config.webhook_events,
          }, {
            onConflict: 'partner_id,integration_type',
          });
      }
    }

    return jsonResponse({ message: 'Partner updated successfully' });
  } catch (error) {
    console.error('Update error:', error);
    return errorResponse('Update failed: ' + error.message, 500);
  }
}

/**
 * Handle partner deletion
 */
async function handleDelete(partnerId: string, authContext: any) {
  const auth = requireAdmin(authContext);
  const adminClient = getAdminClient();

  try {
    // Check if partner exists
    const { data: partner } = await adminClient
      .from('partners')
      .select('id, name')
      .eq('id', partnerId)
      .single();

    if (!partner) {
      return errorResponse('Partner not found', 404);
    }

    // Delete partner (cascade will handle credentials and integrations)
    const { error } = await adminClient
      .from('partners')
      .delete()
      .eq('id', partnerId);

    if (error) {
      console.error('Delete error:', error);
      return errorResponse('Failed to delete partner', 500);
    }

    return jsonResponse({ message: 'Partner deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error);
    return errorResponse('Delete failed: ' + error.message, 500);
  }
}

/**
 * Handle list partners
 */
async function handleList(authContext: any) {
  const auth = requireAuth(authContext);
  const adminClient = getAdminClient();

  try {
    let query = adminClient.from('partners').select('*');

    // Non-admins only see approved partners
    if (!auth.isAdmin) {
      query = query.eq('status', 'approved');
    }

    const { data: partners, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.error('List error:', error);
      return errorResponse('Failed to fetch partners', 500);
    }

    // Redact sensitive fields for non-admins
    const sanitizedPartners = partners.map(p => {
      if (auth.isAdmin) {
        return p;
      }
      // Non-admins see limited info
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        website: p.website,
        logo_url: p.logo_url,
        status: p.status,
        created_at: p.created_at,
      };
    });

    return jsonResponse({ partners: sanitizedPartners });
  } catch (error) {
    console.error('List error:', error);
    return errorResponse('Failed to list partners: ' + error.message, 500);
  }
}

/**
 * Handle get single partner
 */
async function handleGet(partnerId: string, authContext: any) {
  const auth = requireAuth(authContext);
  const adminClient = getAdminClient();

  try {
    const { data: partner, error: partnerError } = await adminClient
      .from('partners')
      .select('*')
      .eq('id', partnerId)
      .single();

    if (partnerError || !partner) {
      return errorResponse('Partner not found', 404);
    }

    // Non-admins can only see approved partners
    if (!auth.isAdmin && partner.status !== 'approved') {
      return errorResponse('Partner not found', 404);
    }

    // Fetch credentials and integrations
    const { data: credentials } = await adminClient
      .from('partner_credentials')
      .select('*')
      .eq('partner_id', partnerId);

    const { data: integrations } = await adminClient
      .from('partner_integrations')
      .select('*')
      .eq('partner_id', partnerId);

    // Redact sensitive data for non-admins
    const response: any = { partner };

    if (auth.isAdmin) {
      response.credentials = credentials || [];
      response.integrations = integrations || [];
    } else {
      // Non-admins see limited partner info and no credentials
      response.partner = {
        id: partner.id,
        name: partner.name,
        description: partner.description,
        website: partner.website,
        logo_url: partner.logo_url,
        status: partner.status,
        created_at: partner.created_at,
      };
    }

    return jsonResponse(response);
  } catch (error) {
    console.error('Get error:', error);
    return errorResponse('Failed to fetch partner: ' + error.message, 500);
  }
}

/**
 * Handle upload URL generation
 */
async function handleUploadURL(request: Request, authContext: any) {
  const auth = requireAdmin(authContext);
  const adminClient = getAdminClient();

  const body = await request.json();
  const validation = validateRequest(UploadURLRequestSchema, body);
  if (!validation.success) {
    return errorResponse(validation.error, 400);
  }

  const { partner_id, file_name, content_type } = validation.data;

  try {
    // Verify partner exists
    const { data: partner } = await adminClient
      .from('partners')
      .select('id')
      .eq('id', partner_id)
      .single();

    if (!partner) {
      return errorResponse('Partner not found', 404);
    }

    // Generate unique file path
    const timestamp = Date.now();
    const sanitizedFileName = file_name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filePath = `${partner_id}/${timestamp}-${sanitizedFileName}`;

    // Generate signed upload URL
    const { data, error } = await adminClient.storage
      .from('partner-logos')
      .createSignedUploadUrl(filePath);

    if (error) {
      console.error('Upload URL error:', error);
      return errorResponse('Failed to generate upload URL', 500);
    }

    return jsonResponse({
      upload_url: data.signedUrl,
      path: filePath,
      token: data.token,
      expires_at: new Date(Date.now() + 3600000).toISOString(), // 1 hour
    });
  } catch (error) {
    console.error('Upload URL error:', error);
    return errorResponse('Failed to generate upload URL: ' + error.message, 500);
  }
}

/**
 * Main request handler
 */
serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Get authentication context
    const authContext = await getAuthContext(req);

    // Parse URL and route
    const url = new URL(req.url);
    const pathParts = url.pathname.split('/').filter(Boolean);
    
    // Remove 'partner-management' from path if present
    if (pathParts[0] === 'partner-management') {
      pathParts.shift();
    }

    const method = req.method;
    const action = pathParts[0];
    const id = pathParts[1];

    // Route to appropriate handler
    if (method === 'POST' && action === 'register') {
      return await handleRegister(req, authContext);
    }

    if (method === 'POST' && action === 'create') {
      return await handleAdminCreate(req, authContext);
    }

    if (method === 'POST' && action === 'upload-url') {
      return await handleUploadURL(req, authContext);
    }

    if (method === 'GET' && !action) {
      return await handleList(authContext);
    }

    if (method === 'GET' && action && !id) {
      return await handleGet(action, authContext);
    }

    if (method === 'PUT' && action && id === 'approve') {
      return await handleApproval(action, req, authContext);
    }

    if (method === 'PUT' && action && !id) {
      return await handleUpdate(action, req, authContext);
    }

    if (method === 'DELETE' && action && !id) {
      return await handleDelete(action, authContext);
    }

    return errorResponse('Not found', 404);
  } catch (error) {
    console.error('Request error:', error);
    
    if (error.message === 'Authentication required') {
      return errorResponse('Authentication required', 401);
    }
    
    if (error.message === 'Admin role required') {
      return errorResponse('Admin role required', 403);
    }
    
    return errorResponse('Internal server error: ' + error.message, 500);
  }
});
