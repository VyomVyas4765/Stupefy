import { styleText } from "node:util";

/** Where a logger writes its lines. `process.stdout` and `process.stderr` both fit. */
export interface LogStream {
  /** Writes text to the stream. */
  write(text: string): unknown;
  /** Whether the stream is a terminal. Anything other than `true` turns colors off. */
  isTTY?: boolean;
}

/** Options for {@link createLogger}. */
export interface LoggerOptions {
  /** Print `debug` messages. Has no effect when `quiet` is also set. Defaults to `false`. */
  verbose?: boolean;
  /** Print nothing but errors. Defaults to `false`. */
  quiet?: boolean;
  /**
   * Set to `false` to turn colors off. Defaults to `true`, which still only colors a stream that
   * is a terminal, and only when the `NO_COLOR` environment variable isn't set.
   */
  color?: boolean;
  /** Receives `info`, `success` and `debug` lines. Defaults to `process.stdout`. */
  stdout?: LogStream;
  /** Receives `warn` and `error` lines. Defaults to `process.stderr`. */
  stderr?: LogStream;
}

/** Prints CLI messages in a consistent format. */
export interface Logger {
  /** Prints a message as it is. */
  info(message: string): void;
  /**
   * Prints a finished step, such as `✓ Configuration loaded`.
   *
   * @param message - What was completed.
   * @param options - Pass `tick: false` for a closing line like `Build completed successfully.`
   */
  success(message: string, options?: { tick?: boolean }): void;
  /** Prints a `warning:` line to stderr. */
  warn(message: string): void;
  /** Prints an `error:` line to stderr, even in quiet mode. Stack traces are left out. */
  error(message: string | Error): void;
  /** Prints a `debug:` line, in verbose mode only. */
  debug(message: string): void;
}

/**
 * Creates the logger that CLI commands print through.
 *
 * Quiet mode wins if both `quiet` and `verbose` are set, so only errors are printed.
 *
 * @example
 * ```ts
 * const logger = createLogger({ verbose: options.verbose, quiet: options.quiet });
 * logger.success("Configuration loaded"); // ✓ Configuration loaded
 * logger.success(formatBuildStep("Generated", 12, "page")); // ✓ Generated 12 pages
 * logger.success("Build completed successfully.", { tick: false });
 * ```
 *
 * @param options - Output mode, colors and the streams to write to.
 * @returns A logger whose methods can also be passed around on their own.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const { verbose = false, quiet = false, color = true } = options;
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  // Checked per stream, as `stupefy build > build.log` leaves only stderr on the terminal.
  const stdoutColor = color && supportsColor(stdout);
  const stderrColor = color && supportsColor(stderr);

  return {
    info(message) {
      if (quiet) return;
      stdout.write(`${message}\n`);
    },
    success(message, { tick = true } = {}) {
      if (quiet) return;
      const line = tick
        ? `${paint("green", "✓", stdoutColor)} ${message}`
        : paint("green", message, stdoutColor);
      stdout.write(`${line}\n`);
    },
    warn(message) {
      if (quiet) return;
      stderr.write(`${paint("yellow", "warning:", stderrColor)} ${message}\n`);
    },
    error(message) {
      const text = message instanceof Error ? message.message || message.name : message;
      stderr.write(`${paint("red", "error:", stderrColor)} ${text}\n`);
    },
    debug(message) {
      if (quiet || !verbose) return;
      stdout.write(`${paint("dim", `debug: ${message}`, stdoutColor)}\n`);
    },
  };
}

/**
 * Formats a build step that handled a number of things, for use with `logger.success`.
 *
 * @example
 * ```ts
 * formatBuildStep("Discovered", 12, "content file"); // "Discovered 12 content files"
 * formatBuildStep("Generated", 1, "page"); // "Generated 1 page"
 * ```
 *
 * @param action - What the step did, such as `"Discovered"`.
 * @param count - How many things it handled.
 * @param noun - Singular name of the thing.
 * @param plural - Plural name, for nouns that don't just take an "s".
 * @returns The step's message, without the tick.
 */
export function formatBuildStep(
  action: string,
  count: number,
  noun: string,
  plural = `${noun}s`,
): string {
  return `${action} ${count} ${count === 1 ? noun : plural}`;
}

/** NO_COLOR only counts when it isn't empty (https://no-color.org). */
function supportsColor(stream: LogStream): boolean {
  return stream.isTTY === true && !process.env.NO_COLOR;
}

function paint(style: "green" | "yellow" | "red" | "dim", text: string, enabled: boolean): string {
  // By default styleText does its own check against process.stdout, which may not be the stream
  // being written to.
  return enabled ? styleText(style, text, { validateStream: false }) : text;
}
