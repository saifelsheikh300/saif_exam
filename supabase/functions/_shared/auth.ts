import { createClient } from 'jsr:@supabase/supabase-js@2';

export interface AuthContext {
  userId: string;
  userClient: ReturnType<typeof createClient>;
  adminClient: ReturnType<typeof createClient>;
}

export async function authenticateRequest(req: Request): Promise<AuthContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!authHeader.startsWith('Bearer ')) {
    throw { code: 'AUTH_REQUIRED', message: 'Missing Bearer token.', status: 401 };
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: userData, error } = await userClient.auth.getUser();
  if (error || !userData?.user) {
    throw { code: 'AUTH_REQUIRED', message: 'Invalid or expired session token.', status: 401 };
  }

  return { userId: userData.user.id, userClient, adminClient };
}
