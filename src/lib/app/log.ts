// Logging for the app, the planner, the CLI and the scripts: LogTape (jsr:@logtape/logtape).
//
// Library code only asks for a logger (`logger("planner", "solve")`) and logs; nothing is written
// until the program that runs it calls `setupLogging` once: the app's layout script, the planner's
// worker, the CLI and the scripts. Unconfigured (in tests, say), logging costs next to nothing and
// prints nothing.
import {
  configure,
  defaultTextFormatter,
  getConsoleSink,
  getLogger,
  isLogLevel,
  type LogLevel,
  type Logger,
  type Sink,
} from "@logtape/logtape";

/** Every logger's first category: the app's own records, apart from libraries'. */
export const LOG_ROOT = "georama";

/** The logger for a part of the code, e.g. `logger("planner", "solve")`. */
export const logger = (...category: string[]): Logger => getLogger([LOG_ROOT, ...category]);

/** The level `LOG_LEVEL` names, or `fallback` when it names none. */
export const logLevel = (value: string | undefined, fallback: LogLevel): LogLevel =>
  value && isLogLevel(value) ? value : fallback;

/**
 * A sink writing each record as a line of text, for a program whose standard output is its result
 * (the CLI and the scripts write their logs to standard error).
 */
export const textSink =
  (write: (line: string) => void): Sink =>
  (record) =>
    write(defaultTextFormatter(record));

let configured = false;

/**
 * Sends the app's records from `level` up to `sink` (by default the console). Called once per
 * program (and per worker); later calls are ignored.
 */
export async function setupLogging(level: LogLevel, sink: Sink = getConsoleSink()): Promise<void> {
  if (configured) return;
  configured = true;
  await configure({
    sinks: { main: sink },
    loggers: [
      { category: [LOG_ROOT], lowestLevel: level, sinks: ["main"] },
      // LogTape's own warnings (a misconfiguration, say).
      { category: ["logtape", "meta"], lowestLevel: "warning", sinks: ["main"] },
    ],
  });
}
