import matter from "gray-matter";

/** A Markdown document split into its frontmatter metadata and its body. */
export interface FrontmatterResult {
  /** Key-value pairs from the YAML frontmatter, or `{}` when the document has none. */
  data: Record<string, unknown>;
  /** The Markdown body that follows the frontmatter block. */
  content: string;
}

/** Thrown when a document's frontmatter can't be read as key-value metadata. */
export class FrontmatterError extends Error {
  /** Path of the document that failed, if the caller passed one. */
  readonly sourcePath?: string;

  /**
   * @param reason - What went wrong, appended to the "Invalid frontmatter" prefix.
   * @param sourcePath - Path of the offending document, included in the message when given.
   * @param options - Standard error options, used to keep the underlying parser error as `cause`.
   */
  constructor(reason: string, sourcePath?: string, options?: ErrorOptions) {
    const location = sourcePath ? ` in ${sourcePath}` : "";
    super(`Invalid frontmatter${location}: ${reason}`, options);
    this.name = "FrontmatterError";
    this.sourcePath = sourcePath;
  }
}

// Passing options on every call matters for two reasons:
// - gray-matter only caches results when it's called without options, and it caches an input
//   before parsing it. A second parse of the same malformed file would then return the cached
//   `data: {}` instead of throwing, which a dev server rebuilding that file would hit.
// - gray-matter picks a parser from the opening line, and `---js` makes it `eval` the block.
//   Frontmatter here is YAML only, so its other two built-in engines are swapped for ones that
//   refuse. Any other language (`---toml`, say) already fails, as gray-matter has no engine for it.
const grayMatterOptions = {
  engines: {
    javascript: unsupported("JavaScript"),
    json: unsupported("JSON"),
  },
};

function unsupported(language: string): () => never {
  return () => {
    throw new Error(`${language} frontmatter is not supported, use YAML instead`);
  };
}

/**
 * Splits a Markdown document into its YAML frontmatter and its body.
 *
 * Documents with no frontmatter, or an empty `---` block, come back with `data: {}` and the
 * body untouched. Values keep the types YAML gives them, so an unquoted `date: 2026-11-24`
 * arrives as a `Date`.
 *
 * @example
 * ```ts
 * const { data, content } = extractFrontmatter("---\ntitle: Hello\n---\nBody text.\n");
 * // data: { title: "Hello" }, content: "Body text.\n"
 * ```
 *
 * @param markdown - Raw contents of a Markdown file.
 * @param sourcePath - Where the document came from. Only used to say which file an error is in.
 * @returns The parsed metadata and the Markdown body after it.
 * @throws {@link FrontmatterError} If the frontmatter isn't YAML, the YAML is malformed, or it
 * isn't a set of key-value pairs.
 */
export function extractFrontmatter(markdown: string, sourcePath?: string): FrontmatterResult {
  // gray-matter types `data` as `any`; keep it `unknown` until its shape is checked below.
  let parsed: { data: unknown; content: string };
  try {
    parsed = matter(markdown, grayMatterOptions);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new FrontmatterError(reason, sourcePath, { cause: error });
  }

  if (!isPlainObject(parsed.data)) {
    const found = Array.isArray(parsed.data) ? "a list" : "a single value";
    throw new FrontmatterError(`expected key-value pairs but found ${found}`, sourcePath);
  }

  return { data: parsed.data, content: parsed.content };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}
