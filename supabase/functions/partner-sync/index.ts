import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { supabaseAdmin } from '../_shared/supabase.ts';
import { decryptCredentials } from '../_shared/crypto.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface PartnerCourse {
  id?: string;
  title?: string;
  name?: string;
  description?: string;
  duration?: number;
  duration_minutes?: number;
  thumbnail?: string;
  thumbnail_url?: string;
  image_url?: string;
  url?: string;
  course_url?: string;
  [key: string]: unknown;
}

async function getOAuthAccessToken(
  tokenEndpoint: string,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to obtain access token: ${response.statusText}`);
  }

  const data = await response.json();
  return data.access_token;
}

function mapCourseFields(course: PartnerCourse, mappingConfig: Record<string, string> | null): {
  external_course_id: string;
  title: string;
  description: string | null;
  duration_minutes: number | null;
  thumbnail_url: string | null;
  course_url: string | null;
  metadata: Record<string, unknown>;
} {
  const mapping = mappingConfig || {};
  
  const getId = (c: PartnerCourse): string => {
    const idField = mapping.id || 'id';
    return String(c[idField] || c.id || '');
  };

  const getTitle = (c: PartnerCourse): string => {
    const titleField = mapping.title || 'title';
    return String(c[titleField] || c.title || c.name || 'Untitled');
  };

  const getDescription = (c: PartnerCourse): string | null => {
    const descField = mapping.description || 'description';
    return c[descField] ? String(c[descField]) : (c.description || null);
  };

  const getDuration = (c: PartnerCourse): number | null => {
    const durationField = mapping.duration_minutes || 'duration_minutes';
    const value = c[durationField] || c.duration_minutes || c.duration;
    return value ? Number(value) : null;
  };

  const getThumbnail = (c: PartnerCourse): string | null => {
    const thumbField = mapping.thumbnail_url || 'thumbnail_url';
    return c[thumbField] ? String(c[thumbField]) : (c.thumbnail_url || c.thumbnail || c.image_url || null);
  };

  const getUrl = (c: PartnerCourse): string | null => {
    const urlField = mapping.course_url || 'course_url';
    return c[urlField] ? String(c[urlField]) : (c.course_url || c.url || null);
  };

  return {
    external_course_id: getId(course),
    title: getTitle(course),
    description: getDescription(course),
    duration_minutes: getDuration(course),
    thumbnail_url: getThumbnail(course),
    course_url: getUrl(course),
    metadata: course,
  };
}

async function syncPartnerCourses(partnerId: string): Promise<{ success: boolean; error?: string; synced?: number }> {
  try {
    const { data: partner, error: partnerError } = await supabaseAdmin
      .from('partners')
      .select('*')
      .eq('id', partnerId)
      .eq('status', 'approved')
      .single();

    if (partnerError || !partner) {
      throw new Error('Partner not found or not approved');
    }

    if (!partner.course_api_endpoint) {
      throw new Error('Partner has no course API endpoint configured');
    }

    let accessToken: string | null = null;

    if (partner.credentials_encrypted) {
      const credentials = await decryptCredentials(partner.credentials_encrypted);
      
      if (partner.type === 'oauth' && partner.token_endpoint) {
        accessToken = await getOAuthAccessToken(
          partner.token_endpoint,
          partner.client_id,
          credentials.client_secret as string
        );
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    const coursesResponse = await fetch(partner.course_api_endpoint, {
      method: 'GET',
      headers,
    });

    if (!coursesResponse.ok) {
      throw new Error(`Failed to fetch courses: ${coursesResponse.statusText}`);
    }

    const coursesData = await coursesResponse.json();
    const courses: PartnerCourse[] = Array.isArray(coursesData) ? coursesData : (coursesData.courses || coursesData.data || []);

    if (!Array.isArray(courses)) {
      throw new Error('Invalid courses response format');
    }

    const mappedCourses = courses.map(course => {
      const mapped = mapCourseFields(course, partner.course_mapping_config);
      return {
        partner_id: partnerId,
        ...mapped,
      };
    });

    for (const course of mappedCourses) {
      const { error: upsertError } = await supabaseAdmin
        .from('partner_courses')
        .upsert(course, {
          onConflict: 'partner_id,external_course_id',
        });

      if (upsertError) {
        console.error(`Failed to upsert course ${course.external_course_id}:`, upsertError);
      }
    }

    await supabaseAdmin
      .from('partners')
      .update({
        last_synced_at: new Date().toISOString(),
        last_sync_error: null,
      })
      .eq('id', partnerId);

    return { success: true, synced: mappedCourses.length };
  } catch (error) {
    console.error(`Sync error for partner ${partnerId}:`, error);
    
    await supabaseAdmin
      .from('partners')
      .update({
        last_sync_error: error instanceof Error ? error.message : 'Unknown error',
      })
      .eq('id', partnerId);

    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { data: partners, error: partnersError } = await supabaseAdmin
      .from('partners')
      .select('id')
      .eq('status', 'approved')
      .not('course_api_endpoint', 'is', null);

    if (partnersError) {
      console.error('Failed to fetch partners:', partnersError);
      return new Response(JSON.stringify({ error: 'Failed to fetch partners' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const results = await Promise.all(
      partners.map(partner => syncPartnerCourses(partner.id))
    );

    const summary = {
      total: partners.length,
      successful: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results,
    };

    console.log('Sync summary:', summary);

    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Sync handler error:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
