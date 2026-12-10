import { supabase, technicalLogs } from './supabaseClient';
import { httpFailureCode, requestFailureCode } from '../../../../packages/shared/technicalEvents';

const COMPILER_SERVER_URL =
  import.meta.env.VITE_COMPILER_SERVER_URL?.replace(/\/+$/, "") ||
  (import.meta.env.DEV ? "http://127.0.0.1:4500" : "/api/compiler");

// What we send for one test case validation.
export interface ValidateTestCaseRequest {
  programType: "cProgram" | "cFunction"; // which question format this is
  referenceSolution: string; // teacher's complete program, or completed function
  mainCode?: string; // hidden main, only needed for cFunction
  input: string; // this test case's input, piped to stdin
  expectedOutput: string; // what the output should match
  timeLimitMs: number; // how long to allow the program to run
}

// What the server sends back for one test case.
export interface ValidateTestCaseResponse {
  passed: boolean; // true only if it compiled, ran, and output matched
  actualOutput: string; // what the program actually printed
  compileError: string | null; // set only if compilation failed
  runtimeError: string | null; // set only if the program crashed or errored
  timedOut: boolean; // true if the program ran too long and was killed
}

// Sends one test case to the compiler-server and returns the result.
export async function validateTestCase(
  request: ValidateTestCaseRequest,
): Promise<ValidateTestCaseResponse> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to validate test cases.");
  const started = Date.now();
  const response = await fetch(`${COMPILER_SERVER_URL}/validate-test-case`, {
    method: "POST", // sending data, not just reading
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(request), // the test case data as JSON text
  }).catch((error: unknown) => {
    technicalLogs.record({ kind: "request", operation: "compiler_validation", outcome: "failure", detail_code: requestFailureCode(error), duration_ms: Date.now() - started });
    throw error;
  });
  technicalLogs.record({ kind: "request", operation: "compiler_validation", outcome: response.ok ? "success" : "failure", status: response.status,
    ...(response.ok ? {} : { detail_code: httpFailureCode(response.status) }), duration_ms: Date.now() - started });

  if (!response.ok) {
    // Something about the request itself was rejected by the server.
    const body = await response.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? "Could not reach the compiler server.");
  }

  return response.json(); // the pass/fail result
}
