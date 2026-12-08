import { spawn } from 'child_process';

export type ProcessResult =
  | { kind: 'exited'; code: number | null; stderrTail: string }
  | { kind: 'timeout'; stderrTail: string }
  | { kind: 'error'; error: Error };

export interface RunProcessOptions {
  cwd: string;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
  stderrTailChars?: number;
  killGraceMs?: number;
}

const DEFAULT_STDERR_TAIL_CHARS = 4096;
const DEFAULT_KILL_GRACE_MS = 5000;

export function runProcess(
  command: string,
  args: string[],
  {
    cwd,
    timeoutMs,
    env,
    stderrTailChars = DEFAULT_STDERR_TAIL_CHARS,
    killGraceMs = DEFAULT_KILL_GRACE_MS,
  }: RunProcessOptions,
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    let stderrTail = '';
    let timedOut = false;
    let settled = false;
    let graceTimer: NodeJS.Timeout | undefined;

    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      // stdout is ignored, not piped: an unread pipe fills up and stalls the child.
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      // A descendant that inherited stderr can keep 'close' from ever firing.
      graceTimer = setTimeout(() => {
        child.stderr?.destroy();
        settle({ kind: 'timeout', stderrTail });
      }, killGraceMs);
    }, timeoutMs);

    const settle = (result: ProcessResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(graceTimer);
      resolve(result);
    };

    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      stderrTail = (stderrTail + chunk).slice(-stderrTailChars);
    });

    child.on('error', (error) => settle({ kind: 'error', error }));
    child.on('close', (code) =>
      settle(timedOut ? { kind: 'timeout', stderrTail } : { kind: 'exited', code, stderrTail }),
    );
  });
}
