/**
 * Zod validation schemas for partner management API
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';

// Partner basic info schema
export const PartnerBasicInfoSchema = z.object({
  name: z.string().min(1, 'Partner name is required').max(255),
  description: z.string().optional(),
  website: z.string().url('Invalid website URL').optional(),
  contact_email: z.string().email('Invalid email address'),
  contact_name: z.string().optional(),
});

// OAuth settings schema
export const OAuthSettingsSchema = z.object({
  client_id: z.string().min(1, 'OAuth client ID is required'),
  client_secret: z.string().min(1, 'OAuth client secret is required'),
  redirect_uri: z.string().url('Invalid redirect URI'),
  scopes: z.string().optional(),
});

// SAML settings schema
export const SAMLSettingsSchema = z.object({
  entity_id: z.string().min(1, 'SAML entity ID is required'),
  sso_url: z.string().url('Invalid SSO URL'),
  certificate: z.string().min(1, 'SAML certificate is required'),
  private_key: z.string().optional(),
});

// API Key settings schema
export const APIKeySettingsSchema = z.object({
  api_key: z.string().min(1, 'API key is required'),
});

// Integration config schema
export const IntegrationConfigSchema = z.object({
  integration_type: z.enum(['lms', 'sso', 'api', 'webhook'], {
    errorMap: () => ({ message: 'Invalid integration type' }),
  }),
  enabled: z.boolean().optional().default(true),
  config: z.record(z.any()).optional().default({}),
  webhook_url: z.string().url('Invalid webhook URL').optional(),
  webhook_secret: z.string().optional(),
  webhook_events: z.array(z.string()).optional(),
});

// Partner registration schema (self-serve)
export const PartnerRegistrationSchema = z.object({
  basic_info: PartnerBasicInfoSchema,
  oauth_settings: OAuthSettingsSchema.optional(),
  saml_settings: SAMLSettingsSchema.optional(),
  api_key_settings: APIKeySettingsSchema.optional(),
  integration_config: z.array(IntegrationConfigSchema).optional().default([]),
});

// Admin partner creation schema
export const AdminPartnerCreationSchema = PartnerRegistrationSchema.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional(),
});

// Partner status update schema
export const PartnerStatusUpdateSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']),
  reason: z.string().optional(),
});

// Partner update schema
export const PartnerUpdateSchema = z.object({
  basic_info: PartnerBasicInfoSchema.partial().optional(),
  oauth_settings: OAuthSettingsSchema.partial().optional(),
  saml_settings: SAMLSettingsSchema.partial().optional(),
  api_key_settings: APIKeySettingsSchema.partial().optional(),
  integration_config: z.array(IntegrationConfigSchema.partial()).optional(),
  logo_url: z.string().url().optional(),
});

// Upload URL request schema
export const UploadURLRequestSchema = z.object({
  partner_id: z.string().uuid('Invalid partner ID'),
  file_name: z.string().min(1, 'File name is required'),
  content_type: z.string().optional(),
});

/**
 * Validate request body against a schema
 */
export function validateRequest<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { success: true; data: T } | { success: false; error: string } {
  try {
    const validated = schema.parse(data);
    return { success: true, data: validated };
  } catch (error) {
    if (error instanceof z.ZodError) {
      const messages = error.errors.map(e => `${e.path.join('.')}: ${e.message}`);
      return { success: false, error: messages.join('; ') };
    }
    return { success: false, error: 'Invalid request data' };
  }
}
