import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { validateTestCase, type ValidateTestCaseRequest } from './validateTestCase.js';

export const compilerApp = express();

const allowedOrigins = (process.env.COMPILER_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((origin) => origin.trim());
compilerApp.use(cors({ origin: allowedOrigins }));

compilerApp.get('/health', (_req, res) => res.json({ ok: true }));

const authorizeTeacher: express.RequestHandler = async (req, res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
  if (!token) {
    res.status(401).json({ error: 'Sign in to validate test cases.' });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !publishableKey) {
    res.status(503).json({ error: 'Compiler authentication is not configured.' });
    return;
  }

  try {
    const supabase = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user || user.is_anonymous) {
      res.status(401).json({ error: 'Your session is invalid or expired. Sign in again.' });
      return;
    }

    const { data: profile, error: profileError } = await supabase.from('users')
      .select('role, must_change_password').eq('id', user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile || !['teacher', 'admin', 'superadmin'].includes(profile.role) || profile.must_change_password) {
      res.status(403).json({ error: 'An active teacher or administrator account is required.' });
      return;
    }
    next();
  } catch {
    res.status(503).json({ error: 'Compiler could not verify your access. Try again shortly.' });
  }
};

// Validates one test case: compiles the assembled source, runs it,
// and reports whether the output matched what was expected.
compilerApp.post(['/validate-test-case', '/api/compiler/validate-test-case'], authorizeTeacher, express.json({ limit: '1mb' }), async (req, res) => {
  const body = (req.body ?? {}) as Partial<ValidateTestCaseRequest>;

  // Basic shape check before doing any real work.
  if (
    !['cProgram', 'cFunction'].includes(body.programType ?? '') ||
    typeof body.referenceSolution !== 'string' || !body.referenceSolution.trim() ||
    typeof body.input !== 'string' ||
    typeof body.expectedOutput !== 'string' ||
    !Number.isInteger(body.timeLimitMs) || body.timeLimitMs! < 1 || body.timeLimitMs! > 30000
  ) {
    res.status(400).json({ error: 'Missing or invalid fields in request body.' });
    return;
  }

  // cFunction questions must include the hidden main to call the function.
  if (body.programType === 'cFunction' && (typeof body.mainCode !== 'string' || !body.mainCode.trim())) {
    res.status(400).json({ error: 'mainCode is required for cFunction questions.' });
    return;
  }

  try {
    const result = await validateTestCase(body as ValidateTestCaseRequest, req.path.toLowerCase().startsWith('/api/'));
    res.json(result); // send back pass/fail and details
  } catch (err) {
    console.error('Compiler validation failed:', err instanceof Error ? err.message : 'Unknown error');
    // Something unexpected broke, not a normal compile/run failure.
    res.status(500).json({ error: 'Validation failed unexpectedly.' });
  }
});
