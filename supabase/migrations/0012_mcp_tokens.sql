CREATE TABLE public.mcp_tokens (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mcp_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY mcp_tokens_owner ON public.mcp_tokens FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
REVOKE ALL ON public.mcp_tokens FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcp_tokens TO authenticated, service_role;
