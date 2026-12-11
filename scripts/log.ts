// Logging for the CLI and the scripts (see src/lib/site/log.ts): records go to standard error, from the
// level LOG_LEVEL names up (`fallback` otherwise), so that standard output stays the result.
import type { LogLevel } from "@logtape/logtape";
import { logLevel, setupLogging, textSink } from "@/lib/site/log";

export const setupScriptLogging = (fallback: LogLevel = "warning"): Promise<void> =>
  setupLogging(
    logLevel(process.env.LOG_LEVEL, fallback),
    textSink((line) => process.stderr.write(line)),
  );
