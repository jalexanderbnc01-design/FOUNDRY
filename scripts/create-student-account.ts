/**
 * Creates one local student sign-in account. Run it yourself in a terminal; the password is typed
 * at a hidden prompt and is never printed or logged.
 *
 *   powershell -ExecutionPolicy Bypass -File scripts\create-student-account.ps1 <studentId>
 *
 * The PowerShell wrapper collects the password and passes it in FOUNDRY_NEW_ACCOUNT_PASSWORD for this one run.
 * Running this file directly (npx tsx scripts/create-student-account.ts <studentId>) prompts in the terminal instead.
 * Writes to data/whiteboard/whiteboard.sqlite under the current folder (the same file the board store uses).
 */
import path from "path";
import readline from "readline";
import { BoardAccessRepository } from "../src/server/security/boardAccessRepository";
import { createStudentAccount, MIN_PASSWORD_LENGTH } from "../src/server/security/studentAccounts";

/** One input interface for the whole session, so piped or typed answers are never lost between prompts. */
function makePrompter() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const internal = rl as unknown as { _writeToOutput: (s: string) => void };
  const originalWrite = internal._writeToOutput;
  let muted = false;
  internal._writeToOutput = (s: string) => {
    if (!muted) originalWrite.call(rl, s);
  };
  const buffered: string[] = [];
  const waiting: Array<(line: string | null) => void> = [];
  let closed = false;
  rl.on("line", (line) => {
    const next = waiting.shift();
    if (next) next(line);
    else buffered.push(line);
  });
  rl.on("close", () => {
    closed = true;
    while (waiting.length) waiting.shift()!(null);
  });
  return {
    ask(prompt: string, hidden: boolean): Promise<string | null> {
      process.stdout.write(prompt);
      muted = hidden;
      const finish = (line: string | null) => {
        muted = false;
        process.stdout.write("\n");
        return line;
      };
      if (buffered.length) return Promise.resolve(finish(buffered.shift()!));
      if (closed) return Promise.resolve(finish(null));
      return new Promise((resolve) => waiting.push((line) => resolve(finish(line))));
    },
    close() {
      rl.close();
    },
  };
}

/** Returns the password, or null with a message already printed. */
async function obtainPassword(): Promise<string | null> {
  const preset = process.env.FOUNDRY_NEW_ACCOUNT_PASSWORD;
  delete process.env.FOUNDRY_NEW_ACCOUNT_PASSWORD;
  if (preset !== undefined) return preset;
  const prompter = makePrompter();
  try {
    const first = await prompter.ask(`Password (at least ${MIN_PASSWORD_LENGTH} characters, hidden): `, true);
    const second = first === null ? null : await prompter.ask("Type it again: ", true);
    if (first === null || second === null) {
      console.error("No password entered. No account was created.");
      return null;
    }
    if (first !== second) {
      console.error("The two entries do not match. No account was created.");
      return null;
    }
    return first;
  } finally {
    prompter.close();
  }
}

async function main(): Promise<void> {
  const studentId = process.argv[2];
  if (!studentId || !/^[A-Za-z0-9_-]{1,64}$/.test(studentId)) {
    console.error("Usage: create-student-account.ps1 <studentId>  (letters, digits, _ or -, up to 64)");
    process.exit(2);
  }
  const password = await obtainPassword();
  if (password === null) {
    process.exitCode = 1;
    return;
  }
  const dbPath = path.join(process.cwd(), "data", "whiteboard", "whiteboard.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  try {
    createStudentAccount(repo, studentId, password, Date.now());
    console.log(`Account created for ${studentId}.`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`No account created: ${message}`);
    process.exitCode = 1;
  } finally {
    repo.close();
  }
}

void main();
