import { copyFile, mkdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import fg from "fast-glob";

/**
 * Options for copying static site assets into the build output directory.
 */
export interface CopyAssetsOptions {
  /** Directory containing source static assets (CSS, JS, images, fonts, etc.). */
  assetsDir: string;
  /** Root output directory where built site files are written. */
  outputDir: string;
  /**
   * Subdirectory inside `outputDir` where static assets are placed.
   * Defaults to `"assets"`.
   */
  targetSubdir?: string;
  /** Additional glob patterns (relative to `assetsDir`) to exclude from copying. */
  exclude?: string[];
}

/**
 * Summary returned after copying static assets.
 */
export interface CopyAssetsResult {
  /** Total number of static files copied (aligns with `BuildResult.assetsCopied`). */
  assetsCopied: number;
  /** Copied file paths relative to `outputDir` using POSIX separators (e.g. `"assets/style.css"`). */
  copiedFiles: string[];
}

const DEFAULT_TARGET_SUBDIR = "assets";

const DEFAULT_IGNORE_PATTERNS: readonly string[] = [
  "**/node_modules/**",
  "**/Thumbs.db",
  "**/thumbs.db",
];

function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function validateDirectoryInput(value: string, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid ${fieldName}: path must be a non-empty string`);
  }
  if (value.includes("\0")) {
    throw new Error(`Invalid ${fieldName} "${value}": path cannot contain null bytes`);
  }
  return path.resolve(value);
}

function parseTargetSubdir(rawSubdir: string | undefined): {
  segments: string[];
  posixPrefix: string;
} {
  if (rawSubdir === undefined) {
    return {
      segments: [DEFAULT_TARGET_SUBDIR],
      posixPrefix: DEFAULT_TARGET_SUBDIR,
    };
  }

  if (typeof rawSubdir !== "string") {
    throw new Error("Invalid targetSubdir: must be a string");
  }
  if (rawSubdir.includes("\0")) {
    throw new Error(`Invalid targetSubdir "${rawSubdir}": cannot contain null bytes`);
  }
  if (rawSubdir.length > 0 && rawSubdir.trim().length === 0) {
    throw new Error("Invalid targetSubdir: cannot be whitespace-only");
  }

  const trimmed = rawSubdir.trim();
  if (
    path.isAbsolute(trimmed) ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("\\") ||
    (process.platform === "win32" && /^[a-zA-Z]:/.test(trimmed))
  ) {
    throw new Error(`Invalid targetSubdir "${rawSubdir}": must be a relative path`);
  }

  const rawSegments = trimmed.split(/[\\/]+/);
  if (rawSegments.some((segment) => segment === "..")) {
    throw new Error(
      `Invalid targetSubdir "${rawSubdir}": cannot contain ".." path traversal segments`,
    );
  }

  const segments = rawSegments.filter((segment) => segment.length > 0 && segment !== ".");
  return {
    segments,
    posixPrefix: segments.join("/"),
  };
}

function isSameOrSubPath(parentDir: string, candidateDir: string): boolean {
  const normalizedParent = process.platform === "win32" ? parentDir.toLowerCase() : parentDir;
  const normalizedCandidate =
    process.platform === "win32" ? candidateDir.toLowerCase() : candidateDir;
  const relative = path.relative(normalizedParent, normalizedCandidate);
  const isOutside =
    relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  return relative === "" || !isOutside;
}

async function resolveRealPathWithFallback(targetPath: string): Promise<string> {
  const resolved = path.resolve(targetPath);
  const missingSegments: string[] = [];
  let current = resolved;

  while (true) {
    try {
      const realAncestor = await realpath(current);
      return path.resolve(realAncestor, ...missingSegments);
    } catch (error) {
      const code = getErrorCode(error);
      if (code !== "ENOENT" && code !== "ENOTDIR") {
        throw error;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return resolved;
      }
      missingSegments.unshift(path.basename(current));
      current = parent;
    }
  }
}

function assertNonOverlappingPaths(
  assetsPath: string,
  outputPath: string,
  targetPath: string,
): void {
  if (isSameOrSubPath(assetsPath, outputPath)) {
    throw new Error(
      `Invalid asset copy paths: outputDir "${outputPath}" cannot be inside or equal to assetsDir "${assetsPath}"`,
    );
  }
  if (isSameOrSubPath(assetsPath, targetPath)) {
    throw new Error(
      `Invalid asset copy paths: destination "${targetPath}" cannot be inside or equal to assetsDir "${assetsPath}"`,
    );
  }
  if (isSameOrSubPath(targetPath, assetsPath)) {
    throw new Error(
      `Invalid asset copy paths: assetsDir "${assetsPath}" cannot be inside destination "${targetPath}"`,
    );
  }
}

function normalizeExcludePatterns(exclude: string[] | undefined): string[] {
  if (!exclude || exclude.length === 0) {
    return [];
  }

  return exclude
    .map((raw) => {
      let pattern = raw
        .trim()
        .replace(/\\/g, "/")
        .replace(/^(\.\/|\/)+/, "");
      if (pattern.endsWith("/")) {
        pattern = `${pattern}**`;
      }
      return pattern;
    })
    .filter((pattern) => pattern.length > 0);
}

/**
 * Copies static assets from `options.assetsDir` into `path.join(options.outputDir, targetSubdir)`.
 *
 * Preserves nested directory structures, overwrites existing destination files cleanly, skips
 * hidden dotfiles/dotdirs, `Thumbs.db`, `node_modules`, and any `options.exclude` patterns, and
 * returns `{ assetsCopied: 0, copiedFiles: [] }` when `assetsDir` does not exist.
 *
 * @param options - Source, output, target subdirectory, and exclusion settings.
 * @returns Count and `outputDir`-relative POSIX paths of all copied files.
 * @throws {Error} When `assetsDir` is not a directory, paths overlap or escape `outputDir`, or a copy fails.
 */
export async function copyStaticAssets(options: CopyAssetsOptions): Promise<CopyAssetsResult> {
  const resolvedAssetsDir = validateDirectoryInput(options.assetsDir, "assetsDir");
  const resolvedOutputDir = validateDirectoryInput(options.outputDir, "outputDir");
  const { segments: subdirSegments, posixPrefix } = parseTargetSubdir(options.targetSubdir);
  const resolvedTargetDir =
    subdirSegments.length > 0
      ? path.resolve(resolvedOutputDir, ...subdirSegments)
      : resolvedOutputDir;

  if (!isSameOrSubPath(resolvedOutputDir, resolvedTargetDir)) {
    throw new Error(
      `Invalid targetSubdir "${options.targetSubdir}": resolved path escapes outputDir`,
    );
  }

  // Guard upfront against invalid or self-referential path layouts before touching disk.
  assertNonOverlappingPaths(resolvedAssetsDir, resolvedOutputDir, resolvedTargetDir);

  let assetsStat;
  try {
    assetsStat = await stat(resolvedAssetsDir);
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { assetsCopied: 0, copiedFiles: [] };
    }
    throw new Error(
      `Failed to inspect assets directory "${resolvedAssetsDir}": ${formatErrorMessage(error)}`,
      { cause: error },
    );
  }

  if (!assetsStat.isDirectory()) {
    throw new Error(`Assets path is not a directory: ${resolvedAssetsDir}`);
  }

  // Re-check resolved real paths to catch symlinked overlaps (and macOS /var -> /private/var).
  const [realAssetsDir, realOutputDir, realTargetDir] = await Promise.all([
    resolveRealPathWithFallback(resolvedAssetsDir),
    resolveRealPathWithFallback(resolvedOutputDir),
    resolveRealPathWithFallback(resolvedTargetDir),
  ]);
  assertNonOverlappingPaths(realAssetsDir, realOutputDir, realTargetDir);

  const ignorePatterns = [...DEFAULT_IGNORE_PATTERNS, ...normalizeExcludePatterns(options.exclude)];

  let relativeFiles: string[];
  try {
    relativeFiles = await fg("**/*", {
      cwd: resolvedAssetsDir,
      onlyFiles: true,
      dot: false,
      ignore: ignorePatterns,
    });
  } catch (error) {
    throw new Error(
      `Failed to scan assets directory "${resolvedAssetsDir}": ${formatErrorMessage(error)}`,
      { cause: error },
    );
  }

  if (relativeFiles.length === 0) {
    return { assetsCopied: 0, copiedFiles: [] };
  }

  relativeFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const copiedFiles: string[] = [];
  for (const relPosixPath of relativeFiles) {
    const pathSegments = relPosixPath.split("/");
    const sourcePath = path.join(resolvedAssetsDir, ...pathSegments);
    const destPath = path.join(resolvedTargetDir, ...pathSegments);

    try {
      await mkdir(path.dirname(destPath), { recursive: true });
      await copyFile(sourcePath, destPath);
    } catch (error) {
      throw new Error(
        `Failed to copy asset "${sourcePath}" to "${destPath}": ${formatErrorMessage(error)}`,
        { cause: error },
      );
    }

    copiedFiles.push(posixPrefix ? path.posix.join(posixPrefix, relPosixPath) : relPosixPath);
  }

  return {
    assetsCopied: copiedFiles.length,
    copiedFiles,
  };
}
