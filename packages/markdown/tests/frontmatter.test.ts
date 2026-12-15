import { describe, expect, it } from "vitest";
import { extractFrontmatter, FrontmatterError } from "../src/index.js";

const lines = (...parts: string[]): string => parts.join("\n");

const malformed = lines("---", "title: Broken", "  date: 2026-11-24", "---", "Body.");

describe("extractFrontmatter", () => {
  it("separates YAML metadata from the Markdown body", () => {
    const markdown = lines(
      "---",
      "title: My First Article",
      "date: 2026-11-24",
      "tags:",
      "  - programming",
      "draft: false",
      "---",
      "",
      "Article content.",
      "",
    );

    const { data, content } = extractFrontmatter(markdown);

    expect(data).toEqual({
      title: "My First Article",
      date: new Date("2026-11-24T00:00:00.000Z"),
      tags: ["programming"],
      draft: false,
    });
    expect(content).toBe("\nArticle content.\n");
  });

  it("returns the document unchanged when there is no frontmatter", () => {
    const markdown = lines("# Hello", "", "No frontmatter here.", "");

    expect(extractFrontmatter(markdown)).toEqual({ data: {}, content: markdown });
  });

  it("treats an empty frontmatter block as no metadata", () => {
    const markdown = lines("---", "---", "Body text.", "");

    expect(extractFrontmatter(markdown)).toEqual({ data: {}, content: "Body text.\n" });
  });

  it("accepts an explicit ---yaml opening line", () => {
    const markdown = lines("---yaml", "title: Tagged", "---", "Body.");

    expect(extractFrontmatter(markdown)).toEqual({ data: { title: "Tagged" }, content: "Body." });
  });

  it("handles Windows line endings", () => {
    const markdown = ["---", "title: Hello", "draft: true", "---", "Body.", ""].join("\r\n");

    expect(extractFrontmatter(markdown)).toEqual({
      data: { title: "Hello", draft: true },
      content: "Body.\r\n",
    });
  });

  it("leaves out optional fields the document doesn't set", () => {
    const { data } = extractFrontmatter(lines("---", "title: Just a title", "---", "Body."));

    expect(data).toEqual({ title: "Just a title" });
    expect(data).not.toHaveProperty("draft");
  });

  it("rejects malformed YAML with the parser's reason and line number", () => {
    expect(() => extractFrontmatter(malformed)).toThrow(FrontmatterError);
    expect(() => extractFrontmatter(malformed)).toThrow(/bad indentation .* line 3/);
  });

  it("throws on every parse of the same malformed document", () => {
    // gray-matter caches by input string; a cached failure comes back as `data: {}`.
    const markdown = lines("---", "tags: [unclosed", "---", "Body.");

    expect(() => extractFrontmatter(markdown)).toThrow(FrontmatterError);
    expect(() => extractFrontmatter(markdown)).toThrow(FrontmatterError);
  });

  it.each([
    ["a list", lines("---", "- one", "- two", "---", "Body.")],
    ["a single value", lines("---", "just a sentence", "---", "Body.")],
  ])("rejects frontmatter that is %s", (found, markdown) => {
    expect(() => extractFrontmatter(markdown)).toThrow(
      `Invalid frontmatter: expected key-value pairs but found ${found}`,
    );
  });

  it("refuses JavaScript frontmatter instead of evaluating it", () => {
    const markdown = lines(
      "---js",
      "{ title: (globalThis.frontmatterRan = 'yes') }",
      "---",
      "Body.",
    );

    expect(() => extractFrontmatter(markdown)).toThrow("JavaScript frontmatter is not supported");
    expect(globalThis).not.toHaveProperty("frontmatterRan");
  });

  it.each([
    ["json", lines("---json", '{ "title": "Hello" }', "---", "Body."), "JSON frontmatter"],
    ["toml", lines("---toml", 'title = "Hello"', "---", "Body."), '"toml"'],
  ])("rejects ---%s frontmatter", (_language, markdown, reason) => {
    expect(() => extractFrontmatter(markdown)).toThrow(FrontmatterError);
    expect(() => extractFrontmatter(markdown)).toThrow(reason);
  });

  describe("errors", () => {
    const sourcePath = "content/posts/broken.md";

    it("name the source file when a path is given", () => {
      expect(() => extractFrontmatter(malformed, sourcePath)).toThrow(
        `Invalid frontmatter in ${sourcePath}: bad indentation`,
      );
      expect(() => extractFrontmatter(lines("---", "- a", "---"), sourcePath)).toThrow(
        `Invalid frontmatter in ${sourcePath}: expected key-value pairs`,
      );
    });

    it("carry the path and the underlying parser error", () => {
      expect(() => extractFrontmatter(malformed, sourcePath)).toThrow(
        expect.objectContaining({ name: "FrontmatterError", sourcePath, cause: expect.any(Error) }),
      );
    });
  });
});
