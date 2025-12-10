import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { supabaseAdmin } from '../_shared/supabase.ts';
import { decryptCredentials } from '../_shared/crypto.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-signature',
};

async function verifyHmacSignature(
  payload: string,
  signature: string,
  secret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );

  const expectedSignature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = Array.from(new Uint8Array(expectedSignature))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  const providedSig = signature.toLowerCase().replace(/^sha256=/, '');
  
  return expectedHex === providedSig;
}

interface WebhookPayload {
  partner_user_id: string;
  course_id?: string;
  external_course_id?: string;
  completed?: boolean;
  progress_percentage?: number;
  completed_at?: string;
  metadata?: Record<string, unknown>;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', {
      status: 405,
      headers: corsHeaders,
    });
  }

  try {
    const url = new URL(req.url);
    const partnerId = url.searchParams.get('partnerId');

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

    const rawBody = await req.text();
    const signature = req.headers.get('x-webhook-signature') || req.headers.get('x-hub-signature-256');

    if (signature && partner.credentials_encrypted) {
      const credentials = await decryptCredentials(partner.credentials_encrypted);
      const webhookSecret = credentials.webhook_secret as string;

      if (webhookSecret) {
        const isValid = await verifyHmacSignature(rawBody, signature, webhookSecret);
        if (!isValid) {
          console.error('Invalid webhook signature');
          return new Response(JSON.stringify({ error: 'Invalid signature' }), {
            status: 401,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
    }

    const payload: WebhookPayload = JSON.parse(rawBody);

    if (!payload.partner_user_id) {
      return new Response(JSON.stringify({ error: 'partner_user_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: partnerUser, error: partnerUserError } = await supabaseAdmin
      .from('partner_users')
      .select('user_id')
      .eq('partner_id', partnerId)
      .eq('partner_user_id', payload.partner_user_id)
      .single();

    if (partnerUserError || !partnerUser) {
      console.error('Partner user not found:', partnerUserError);
      return new Response(JSON.stringify({ error: 'Partner user not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userId = partnerUser.user_id;

    let partnerCourseId: string | null = null;
    let courseId: string | null = null;

    if (payload.external_course_id) {
      const { data: partnerCourse, error: courseError } = await supabaseAdmin
        .from('partner_courses')
        .select('id')
        .eq('partner_id', partnerId)
        .eq('external_course_id', payload.external_course_id)
        .single();

      if (!courseError && partnerCourse) {
        partnerCourseId = partnerCourse.id;
      }
    }

    if (payload.course_id) {
      const { data: course, error: courseError } = await supabaseAdmin
        .from('courses')
        .select('id, milestone_id')
        .eq('id', payload.course_id)
        .single();

      if (!courseError && course) {
        courseId = course.id;
        
        const completed = payload.completed ?? (payload.progress_percentage === 100);
        const completedAt = payload.completed_at ? new Date(payload.completed_at).toISOString() : 
                           (completed ? new Date().toISOString() : null);

        const { error: progressError } = await supabaseAdmin
          .from('progress')
          .upsert({
            user_id: userId,
            course_id: courseId,
            milestone_id: course.milestone_id,
            partner_course_id: partnerCourseId,
            completed,
            completed_at: completedAt,
          }, {
            onConflict: 'user_id,course_id',
          });

        if (progressError) {
          console.error('Progress update error:', progressError);
        }
      }
    } else if (partnerCourseId) {
      const { data: existingProgress, error: progressError } = await supabaseAdmin
        .from('progress')
        .select('id')
        .eq('user_id', userId)
        .eq('partner_course_id', partnerCourseId)
        .maybeSingle();

      if (progressError) {
        console.error('Progress lookup error:', progressError);
      }
    }

    if (payload.completed) {
      const { data: session, error: sessionError } = await supabaseAdmin
        .from('partner_user_sessions')
        .select('id')
        .eq('user_id', userId)
        .eq('partner_id', partnerId)
        .is('returned_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!sessionError && session) {
        await supabaseAdmin
          .from('partner_user_sessions')
          .update({
            returned_at: new Date().toISOString(),
            return_data: payload.metadata || {},
          })
          .eq('id', session.id);
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Webhook handler error:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
