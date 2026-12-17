import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { extractFrontmatter } from "@stupefy/markdown";
import { describe, expect, it } from "vitest";
import { validateConfig } from "../src/index.js";

const starterDir = fileURLToPath(new URL("../../../templates/starter/", import.meta.url));

const readStarterFile = (path: string): string => readFileSync(join(starterDir, path), "utf-8");

const rawConfig: unknown = JSON.parse(readStarterFile("stupefy.config.json"));

const markdownFiles = readdirSync(join(starterDir, "content"), {
  recursive: true,
  encoding: "utf-8",
})
  .filter((file) => file.endsWith(".md"))
  // readdirSync uses the OS separator; forward slashes keep test names the same everywhere.
  .map((file) => `content/${file.split(sep).join("/")}`)
  .sort();

describe("templates/starter", () => {
  it("ships a config that validateConfig accepts as written", () => {
    // validateConfig drops unknown keys, fills in defaults and trims strings, so comparing against
    // the file also catches a misspelt key, a missing default or a value that isn't normalized.
    expect(validateConfig(rawConfig)).toEqual(rawConfig);
  });

  it("contains the folders its config points to", () => {
    const { contentDir, assetsDir } = validateConfig(rawConfig);

    for (const dir of [join(contentDir, "posts"), join(contentDir, "pages"), assetsDir]) {
      const stats = statSync(join(starterDir, dir), { throwIfNoEntry: false });
      expect(stats?.isDirectory(), `${dir} should be a folder in the template`).toBe(true);
    }
  });

  it("includes the sample post and the About page", () => {
    expect(markdownFiles).toEqual(
      expect.arrayContaining(["content/posts/hello-world.md", "content/pages/about.md"]),
    );
  });

  it.each(markdownFiles)("%s has frontmatter with a title and description", (file) => {
    const { data } = extractFrontmatter(readStarterFile(file), file);

    expect(data).toMatchObject({
      title: expect.stringMatching(/\S/),
      description: expect.stringMatching(/\S/),
    });
  });

  it("publishes the sample post with a date and tags", () => {
    const file = "content/posts/hello-world.md";
    const { data } = extractFrontmatter(readStarterFile(file), file);

    expect(data).toMatchObject({ date: expect.any(Date), draft: false });
    expect(data.tags).toSatisfy(
      (tags: unknown) =>
        Array.isArray(tags) && tags.length > 0 && tags.every((tag) => typeof tag === "string"),
    );
  });
});
