import 'dotenv/config';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { compilerApp } from './app.js';
import { recordCompilerEvents } from './technicalLogs.js';

// Use the same Supabase settings as the local teacher app unless overridden here.
const teacherWeb = resolve(import.meta.dirname, '../../teacher-web');
config({ path: ['.env.development.local', '.env.development', '.env.local', '.env']
  .map((file) => resolve(teacherWeb, file)) });

const port = Number(process.env.COMPILER_SERVER_PORT ?? 4500);
process.on('uncaughtExceptionMonitor', () => {
  console.error('Compiler process experienced an uncaught exception.');
  recordCompilerEvents([{ kind: 'crash', operation: 'compiler_process', outcome: 'failure', detail_code: 'uncaught_exception' }]);
});
compilerApp.listen(port, '127.0.0.1', () => {
  console.log(`Compiler server listening on port ${port}`);
  recordCompilerEvents([{ kind: 'lifecycle', operation: 'compiler_process', outcome: 'success', detail_code: 'started' }]);
});
