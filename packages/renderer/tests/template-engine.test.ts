import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTemplateEngine, TemplateError } from "../src/index.js";
import { createThemeFixtures } from "./theme-fixture.js";

describe("createTemplateEngine", () => {
  const { createTheme, cleanup } = createThemeFixtures();

  afterEach(cleanup);

  it("renders .njk and .html layouts by their exact filename", async () => {
    const theme = await createTheme({
      layouts: { "post.njk": "<h1>{{ title }}</h1>", "page.html": "<p>{{ title }}</p>" },
    });
    const engine = createTemplateEngine(theme);

    expect(await engine.render("post.njk", { title: "Hello" })).toBe("<h1>Hello</h1>");
    expect(await engine.render("page.html", { title: "About" })).toBe("<p>About</p>");
  });

  it("does not guess extensions for bare layout names", async () => {
    const theme = await createTheme({ layouts: { "post.njk": "post" } });

    await expect(createTemplateEngine(theme).render("post", {})).rejects.toThrow(
      'Template "post" not found',
    );
  });

  it("resolves extends from layouts and includes from partials without folder prefixes", async () => {
    const theme = await createTheme({
      layouts: {
        "base.njk": '<main>{% block body %}{% endblock %}</main>{% include "footer.njk" %}',
        "post.njk": '{% extends "base.njk" %}{% block body %}{{ title }}{% endblock %}',
      },
      partials: { "footer.njk": "<footer>{{ title }}</footer>" },
    });

    const html = await createTemplateEngine(theme).render("post.njk", { title: "Hi" });

    expect(html).toBe("<main>Hi</main><footer>Hi</footer>");
  });

  it("prefers the layouts folder when a partial has the same filename", async () => {
    const theme = await createTheme({
      layouts: { "shared.njk": "layout" },
      partials: { "shared.njk": "partial" },
    });

    expect(await createTemplateEngine(theme).render("shared.njk", {})).toBe("layout");
  });

  it("works for a theme without a partials folder", async () => {
    const theme = await createTheme({ layouts: { "post.njk": "no partials" } });

    expect(await createTemplateEngine(theme).render("post.njk", {})).toBe("no partials");
  });

  it("escapes variables by default and can be told not to", async () => {
    const theme = await createTheme({
      layouts: { "post.njk": "{{ value }}|{{ value | safe }}" },
    });
    const data = { value: "<b>&</b>" };

    expect(await createTemplateEngine(theme).render("post.njk", data)).toBe(
      "&lt;b&gt;&amp;&lt;/b&gt;|<b>&</b>",
    );
    expect(await createTemplateEngine(theme, { autoescape: false }).render("post.njk", data)).toBe(
      "<b>&</b>|<b>&</b>",
    );
  });

  it("reads templates from disk on every render, so edits are not stale", async () => {
    const theme = await createTheme({ layouts: { "post.njk": "first" } });
    const engine = createTemplateEngine(theme);

    expect(await engine.render("post.njk", {})).toBe("first");
    await writeFile(path.join(theme.layoutsDir, "post.njk"), "second", "utf-8");
    expect(await engine.render("post.njk", {})).toBe("second");
  });

  describe("errors", () => {
    it("throws when the layouts folder is missing, naming the path", async () => {
      const theme = await createTheme();
      await rm(theme.layoutsDir, { recursive: true });

      const error = catchError(() => createTemplateEngine(theme));

      expect(error).toBeInstanceOf(TemplateError);
      expect(error.message).toBe(
        `Theme "test-theme" layouts directory not found: ${path.resolve(theme.layoutsDir)}`,
      );
      expect((error.cause as NodeJS.ErrnoException).code).toBe("ENOENT");
    });

    it("throws when the layouts or partials path is a file", async () => {
      const theme = await createTheme();
      await rm(theme.layoutsDir, { recursive: true });
      await writeFile(theme.layoutsDir, "not a folder", "utf-8");

      expect(() => createTemplateEngine(theme)).toThrow(
        `Theme "test-theme" layouts path is not a directory: ${path.resolve(theme.layoutsDir)}`,
      );

      const other = await createTheme();
      await writeFile(other.partialsDir, "not a folder", "utf-8");

      expect(() => createTemplateEngine(other)).toThrow(
        `Theme "test-theme" partials path is not a directory: ${path.resolve(other.partialsDir)}`,
      );
    });

    it("throws when a folder path is empty", async () => {
      const theme = await createTheme();

      expect(() => createTemplateEngine({ ...theme, layoutsDir: " " })).toThrow(
        'Theme "test-theme" has no layouts directory set',
      );
    });

    it("rejects with the template name and searched folders when a layout is missing", async () => {
      const theme = await createTheme({ layouts: {}, partials: {} });

      const error = await catchRejection(createTemplateEngine(theme).render("missing.njk", {}));

      expect(error).toBeInstanceOf(TemplateError);
      expect(error.templateName).toBe("missing.njk");
      expect(error.message).toBe(
        `Template "missing.njk" not found in theme "test-theme" (searched ${path.resolve(
          theme.layoutsDir,
        )}, ${path.resolve(theme.partialsDir)})`,
      );
      expect((error.cause as Error).message).toBe("template not found: missing.njk");
    });

    it("names both templates when an extended or included template is missing", async () => {
      const theme = await createTheme({
        layouts: {
          "extends.njk": '{% extends "no-base.njk" %}',
          "includes.njk": '{% include "no-partial.njk" %}',
        },
      });
      const engine = createTemplateEngine(theme);

      for (const [name, missing] of [
        ["extends.njk", "no-base.njk"],
        ["includes.njk", "no-partial.njk"],
      ] as const) {
        const error = await catchRejection(engine.render(name, {}));

        expect(error.message).toContain(`Failed to render template "${name}"`);
        expect(error.message).toContain(`template not found: ${missing}`);
        expect(error.cause).toBeInstanceOf(Error);
      }
    });

    it("reports syntax errors with the file, line and column", async () => {
      const theme = await createTheme({ layouts: { "broken.njk": "ok\n{% if %}" } });

      const error = await catchRejection(createTemplateEngine(theme).render("broken.njk", {}));

      expect(error).toBeInstanceOf(TemplateError);
      expect(error.templateName).toBe("broken.njk");
      expect(error.message).toContain(
        'Failed to render template "broken.njk" in theme "test-theme"',
      );
      expect(error.message).toContain(path.join(theme.layoutsDir, "broken.njk"));
      expect(error.message).toContain("[Line 2, Column 7]");
      expect((error.cause as Error).name).toBe("Template render error");
    });

    it("reports runtime errors such as calling an undefined function", async () => {
      const theme = await createTheme({ layouts: { "runtime.njk": "{{ missingFn() }}" } });

      const error = await catchRejection(createTemplateEngine(theme).render("runtime.njk", {}));

      expect(error.message).toContain('Failed to render template "runtime.njk"');
      expect(error.message).toContain("Unable to call `missingFn`");
    });

    it("refuses template names that leave the theme folders", async () => {
      const theme = await createTheme({ layouts: { "post.njk": "post" } });
      await writeFile(path.join(theme.rootDir, "secret.njk"), "secret", "utf-8");
      // A sibling folder whose name starts with "layouts" gets past Nunjucks' own check.
      await mkdir(path.join(theme.rootDir, "layouts-old"));
      await writeFile(path.join(theme.rootDir, "layouts-old", "x.njk"), "outside", "utf-8");
      const engine = createTemplateEngine(theme);

      for (const name of [
        "../secret.njk",
        "../layouts-old/x.njk",
        "nested\\..\\..\\secret.njk",
        path.join(theme.rootDir, "secret.njk"),
      ]) {
        const error = await catchRejection(engine.render(name, {}));

        expect(error).toBeInstanceOf(TemplateError);
        expect(error.message).toBe(`Template name "${name}" must stay inside the theme folders`);
      }
    });

    it("still loads templates from subfolders of the theme folders", async () => {
      const theme = await createTheme({ layouts: { "post.njk": "post" } });
      await mkdir(path.join(theme.layoutsDir, "blog"));
      await writeFile(path.join(theme.layoutsDir, "blog", "post.njk"), "blog post", "utf-8");

      expect(await createTemplateEngine(theme).render("blog/post.njk", {})).toBe("blog post");
    });

    it("rejects an empty template name", async () => {
      const theme = await createTheme({ layouts: { "post.njk": "post" } });

      await expect(createTemplateEngine(theme).render("  ", {})).rejects.toThrow(
        "Template name must be a non-empty string",
      );
    });
  });
});

function catchError(action: () => unknown): TemplateError {
  try {
    action();
  } catch (error) {
    return error as TemplateError;
  }
  throw new Error("Expected the action to throw");
}

async function catchRejection(promise: Promise<unknown>): Promise<TemplateError> {
  try {
    await promise;
  } catch (error) {
    return error as TemplateError;
  }
  throw new Error("Expected the promise to reject");
}
