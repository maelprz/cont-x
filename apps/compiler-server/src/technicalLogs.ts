import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';

type CompilerEvent = {
  kind: 'request' | 'compiler' | 'crash' | 'lifecycle';
  operation: 'health_check' | 'validate_test_case' | 'compiler_endpoint' | 'compiler_process';
  outcome: 'success' | 'failure' | 'observed';
  detail_code?: 'compile_error' | 'timeout' | 'runtime_error' | 'unexpected_error' | 'output_mismatch' | 'uncaught_exception' | 'started';
  status?: number;
  duration_ms?: number;
};

const streamId = randomUUID();

export function recordCompilerEvents(events: CompilerEvent[], token?: string) {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return;
  const occurredAt = new Date().toISOString();
  const records = events.map((event) => ({
    ...event, id: randomUUID(), stream_id: streamId, source: 'compiler_server', occurred_at: occurredAt,
  }));
  const upload = fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/record_technical_events`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ p_events: records }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
  if (process.env.VERCEL === '1') {
    try { waitUntil(upload); } catch { /* The request context may already be closed. */ }
  }
}
