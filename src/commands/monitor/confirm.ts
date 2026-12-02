import { createInterface } from "node:readline/promises";

/** Ask a yes/no question on the terminal; only "y" or "yes" counts as yes. */
export async function confirm(question: string): Promise<boolean> {
  // The prompt goes to stderr so stdout stays clean for output.
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = (await rl.question(question)).trim().toLowerCase();
    return answer === "y" || answer === "yes";
  } finally {
    rl.close();
  }
}
