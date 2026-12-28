import { fork } from 'node:child_process';

interface ChildOptions {
  cwd: string;
  args?: string[];
  /** Sent over IPC, because arguments are visible to other processes. */
  message?: object;
  timeoutMs: number;
  /** Names the work in error messages. */
  task: string;
}

/** Runs a script in its own process and resolves with the first message it sends. */
export function runChild<T>(script: string, options: ChildOptions): Promise<T> {
  const { cwd, args = [], message, timeoutMs, task } = options;
  return new Promise((resolve, reject) => {
    // Its stdout goes to our stderr: our stdout carries the MCP protocol.
    const child = fork(script, args, {
      cwd,
      execArgv: [],
      stdio: ['ignore', 2, 2, 'ipc'],
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
    });
    child.once('message', (result) => resolve(result as T));
    child.once('error', reject);
    // After a message this is a no-op, because the promise is already settled.
    child.once('close', (code, signal) =>
      reject(
        new Error(
          signal
            ? `${task} was stopped (${signal}). The limit is ${timeoutMs / 1000} seconds.`
            : `${task} failed: the process exited with code ${code}.`,
        ),
      ),
    );
    if (message) child.send(message);
  });
}
