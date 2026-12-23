import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger, formatBuildStep, type Logger, type LogStream } from "../src/utils/index.js";

const ESC = "\u001b";

class FakeStream implements LogStream {
  output = "";

  constructor(readonly isTTY?: boolean) {}

  write(text: string): void {
    this.output += text;
  }
}

function createStreams(isTTY?: boolean): { stdout: FakeStream; stderr: FakeStream } {
  return { stdout: new FakeStream(isTTY), stderr: new FakeStream(isTTY) };
}

function logEveryLevel(logger: Logger): void {
  logger.info("Starting build");
  logger.success("Configuration loaded");
  logger.warn("No posts found");
  logger.error("Build failed");
  logger.debug("contentDir is content");
}

beforeEach(() => {
  // Keep the results the same on machines and CI runners that set NO_COLOR themselves.
  vi.stubEnv("NO_COLOR", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createLogger", () => {
  describe("modes", () => {
    it("prints everything except debug by default, with warnings and errors on stderr", () => {
      const streams = createStreams();

      logEveryLevel(createLogger(streams));

      expect(streams.stdout.output).toBe("Starting build\n✓ Configuration loaded\n");
      expect(streams.stderr.output).toBe("warning: No posts found\nerror: Build failed\n");
    });

    it("prints only errors in quiet mode", () => {
      const streams = createStreams();

      logEveryLevel(createLogger({ ...streams, quiet: true }));

      expect(streams.stdout.output).toBe("");
      expect(streams.stderr.output).toBe("error: Build failed\n");
    });

    it("adds debug messages on stdout in verbose mode", () => {
      const streams = createStreams();

      logEveryLevel(createLogger({ ...streams, verbose: true }));

      expect(streams.stdout.output).toBe(
        "Starting build\n✓ Configuration loaded\ndebug: contentDir is content\n",
      );
      expect(streams.stderr.output).toBe("warning: No posts found\nerror: Build failed\n");
    });

    it("lets quiet win when both quiet and verbose are set", () => {
      const streams = createStreams();

      logEveryLevel(createLogger({ ...streams, quiet: true, verbose: true }));

      expect(streams.stdout.output).toBe("");
      expect(streams.stderr.output).toBe("error: Build failed\n");
    });
  });

  it("prints an Error's message without its stack, or its name when the message is empty", () => {
    const streams = createStreams();
    const logger = createLogger(streams);

    logger.error(new Error("Content directory does not exist"));
    logger.error(new TypeError());

    expect(streams.stderr.output).toBe(
      "error: Content directory does not exist\nerror: TypeError\n",
    );
  });

  it("writes to process.stdout and process.stderr when no streams are given", () => {
    const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const logger = createLogger({ color: false });

    logger.info("to stdout");
    logger.error("to stderr");

    expect(stdout.mock.calls).toEqual([["to stdout\n"]]);
    expect(stderr.mock.calls).toEqual([["error: to stderr\n"]]);
  });

  it("has methods that work on their own, so they can be passed as a log callback", () => {
    const { stdout, stderr } = createStreams();
    const { info } = createLogger({ stdout, stderr });

    ["one", "two"].forEach((message) => info(message));

    expect(stdout.output).toBe("one\ntwo\n");
  });

  describe("colors", () => {
    it("colors the tick and the level labels on a terminal", () => {
      const streams = createStreams(true);
      const logger = createLogger({ ...streams, verbose: true });

      logEveryLevel(logger);
      logger.success("Build completed successfully.", { tick: false });

      expect(streams.stdout.output).toBe(
        [
          "Starting build",
          `${ESC}[32m✓${ESC}[39m Configuration loaded`,
          `${ESC}[2mdebug: contentDir is content${ESC}[22m`,
          `${ESC}[32mBuild completed successfully.${ESC}[39m`,
          "",
        ].join("\n"),
      );
      expect(streams.stderr.output).toBe(
        `${ESC}[33mwarning:${ESC}[39m No posts found\n${ESC}[31merror:${ESC}[39m Build failed\n`,
      );
    });

    it("prints no escape codes when NO_COLOR is set", () => {
      vi.stubEnv("NO_COLOR", "1");
      const streams = createStreams(true);

      logEveryLevel(createLogger({ ...streams, verbose: true }));

      expect(streams.stdout.output + streams.stderr.output).not.toContain(ESC);
      expect(streams.stdout.output).toContain("✓ Configuration loaded\n");
    });

    it("ignores an empty NO_COLOR", () => {
      vi.stubEnv("NO_COLOR", "");
      const streams = createStreams(true);

      createLogger(streams).success("Configuration loaded");

      expect(streams.stdout.output).toContain(ESC);
    });

    it("prints no escape codes when the streams aren't terminals", () => {
      const streams = createStreams(false);

      logEveryLevel(createLogger({ ...streams, verbose: true }));

      expect(streams.stdout.output + streams.stderr.output).not.toContain(ESC);
    });

    it("decides per stream, so redirecting stdout to a file keeps errors colored", () => {
      const stdout = new FakeStream(false);
      const stderr = new FakeStream(true);

      logEveryLevel(createLogger({ stdout, stderr }));

      expect(stdout.output).not.toContain(ESC);
      expect(stderr.output).toContain(`${ESC}[31merror:${ESC}[39m`);
    });

    it("prints no escape codes on a terminal when color is false", () => {
      const streams = createStreams(true);

      logEveryLevel(createLogger({ ...streams, verbose: true, color: false }));

      expect(streams.stdout.output + streams.stderr.output).not.toContain(ESC);
    });

    // Commander sets `color: true` by default for commands that have a --no-color flag.
    it("still respects NO_COLOR and non-TTY streams when color is true", () => {
      const piped = createStreams(false);
      logEveryLevel(createLogger({ ...piped, verbose: true, color: true }));
      expect(piped.stdout.output + piped.stderr.output).not.toContain(ESC);

      vi.stubEnv("NO_COLOR", "1");
      const terminal = createStreams(true);
      logEveryLevel(createLogger({ ...terminal, verbose: true, color: true }));
      expect(terminal.stdout.output + terminal.stderr.output).not.toContain(ESC);
    });
  });
});

describe("build-step output", () => {
  it("prints ticked steps followed by a plain closing line", () => {
    const streams = createStreams();
    const logger = createLogger(streams);

    logger.success("Configuration loaded");
    logger.success(formatBuildStep("Discovered", 12, "content file"));
    logger.success(formatBuildStep("Generated", 12, "page"));
    logger.success("Build completed successfully.", { tick: false });

    expect(streams.stdout.output).toBe(
      [
        "✓ Configuration loaded",
        "✓ Discovered 12 content files",
        "✓ Generated 12 pages",
        "Build completed successfully.",
        "",
      ].join("\n"),
    );
  });

  it("uses the singular only for a count of one", () => {
    expect(formatBuildStep("Generated", 0, "page")).toBe("Generated 0 pages");
    expect(formatBuildStep("Generated", 1, "page")).toBe("Generated 1 page");
    expect(formatBuildStep("Generated", 2, "page")).toBe("Generated 2 pages");
  });

  it("accepts a plural for nouns that don't just take an s", () => {
    expect(formatBuildStep("Found", 1, "category", "categories")).toBe("Found 1 category");
    expect(formatBuildStep("Found", 3, "category", "categories")).toBe("Found 3 categories");
  });
});
