import { createInterface } from "node:readline";

/** Ask a yes/no question; only "y" or "yes" counts as yes, and input that ends unanswered (Ctrl-D) is no. */
export function confirm(
  question: string,
  io: { input: NodeJS.ReadableStream; output: NodeJS.WritableStream } = { input: process.stdin, output: process.stderr },
): Promise<boolean> {
  // The prompt goes to stderr so stdout stays clean for output.
  const rl = createInterface({ input: io.input, output: io.output });
  return new Promise((resolve) => {
    let answered = false;
    rl.on("close", () => {
      if (!answered) resolve(false);
    });
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      const a = answer.trim().toLowerCase();
      resolve(a === "y" || a === "yes");
    });
  });
}
