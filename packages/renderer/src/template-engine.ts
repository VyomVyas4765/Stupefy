import { statSync } from "node:fs";
import path from "node:path";
import nunjucks from "nunjucks";
import type { Theme } from "@stupefy/shared";

/** Options for {@link createTemplateEngine}. */
export interface TemplateEngineOptions {
  /**
   * Escape every variable printed in a template unless it is marked `| safe`.
   * Defaults to `true`.
   */
  autoescape?: boolean;
}

/** Renders theme templates by filename. */
export interface TemplateEngine {
  /**
   * Renders a template from the theme with the given variables.
   *
   * @param templateName - Exact filename of the template, such as `"post.njk"` or `"page.html"`.
   * @param data - Variables available to the template.
   * @returns The rendered HTML.
   * @throws {@link TemplateError} If the template can't be found, or fails to compile or render.
   */
  render(templateName: string, data: object): Promise<string>;
}

/** Thrown when a theme can't be loaded or one of its templates fails to render. */
export class TemplateError extends Error {
  /** Filename of the template being rendered, when the error is about a template. */
  readonly templateName?: string;

  /**
   * @param message - Readable description of what went wrong.
   * @param templateName - Template that was being rendered, if any.
   * @param options - Standard error options, used to keep the underlying error as `cause`.
   */
  constructor(message: string, templateName?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TemplateError";
    this.templateName = templateName;
  }
}

/**
 * Creates a Nunjucks engine that loads templates from a theme's layouts and partials folders.
 *
 * Templates are referenced by filename with no folder prefix: a layout can
 * `{% extends "base.njk" %}` another layout and `{% include "header.njk" %}` a partial.
 * The layouts folder is searched first, so it wins when both folders hold a file with the
 * same name. Templates are read from disk on every render, so edits show up straight away.
 *
 * @param theme - Theme whose `layoutsDir` and `partialsDir` hold the templates.
 * @param options - Engine settings; `autoescape` defaults to `true`.
 * @returns An engine that renders templates from the theme.
 * @throws {@link TemplateError} If the layouts folder is missing, or either folder path isn't a
 * directory. A missing partials folder is allowed, for themes without partials.
 */
export function createTemplateEngine(
  theme: Theme,
  options: TemplateEngineOptions = {},
): TemplateEngine {
  const layoutsDir = checkDirectory(theme, theme.layoutsDir, "layouts", true);
  const partialsDir = checkDirectory(theme, theme.partialsDir, "partials", false);
  const searchPaths = partialsDir ? [layoutsDir, partialsDir] : [layoutsDir];

  const environment = new nunjucks.Environment(
    new nunjucks.FileSystemLoader(searchPaths, { noCache: true }),
    { autoescape: options.autoescape ?? true },
  );

  return {
    async render(templateName, data) {
      if (typeof templateName !== "string" || templateName.trim().length === 0) {
        throw new TemplateError("Template name must be a non-empty string");
      }
      // Nunjucks only checks that a resolved path starts with a search path, so
      // "../layouts-old/x.njk" from "layouts" would still load. Layout names may come from
      // frontmatter, so refuse anything that could leave the theme folders.
      if (
        path.isAbsolute(templateName) ||
        /^[a-zA-Z]:/.test(templateName) ||
        templateName.split(/[\\/]/).includes("..")
      ) {
        throw new TemplateError(
          `Template name "${templateName}" must stay inside the theme folders`,
          templateName,
        );
      }

      try {
        return await new Promise<string>((resolve, reject) => {
          environment.render(templateName, data, (error, output) => {
            if (error) {
              reject(error);
            } else {
              resolve(output ?? "");
            }
          });
        });
      } catch (error) {
        throw toTemplateError(error, templateName, theme, searchPaths);
      }
    },
  };
}

/**
 * Resolves one of the theme's template folders and checks it is a directory.
 * Returns `undefined` for a missing folder that isn't required.
 */
function checkDirectory(theme: Theme, directory: string, label: string, required: true): string;
function checkDirectory(
  theme: Theme,
  directory: string,
  label: string,
  required: false,
): string | undefined;
function checkDirectory(
  theme: Theme,
  directory: string,
  label: string,
  required: boolean,
): string | undefined {
  if (typeof directory !== "string" || directory.trim().length === 0) {
    throw new TemplateError(`Theme "${theme.name}" has no ${label} directory set`);
  }

  const resolved = path.resolve(directory);
  let isDirectory: boolean;
  try {
    isDirectory = statSync(resolved).isDirectory();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      if (!required) {
        return undefined;
      }
      throw new TemplateError(
        `Theme "${theme.name}" ${label} directory not found: ${resolved}`,
        undefined,
        { cause: error },
      );
    }
    throw new TemplateError(
      `Theme "${theme.name}" ${label} directory can't be read: ${resolved}`,
      undefined,
      { cause: error },
    );
  }

  if (!isDirectory) {
    throw new TemplateError(`Theme "${theme.name}" ${label} path is not a directory: ${resolved}`);
  }
  return resolved;
}

/** Wraps an error from Nunjucks in a {@link TemplateError} that names the template and theme. */
function toTemplateError(
  error: unknown,
  templateName: string,
  theme: Theme,
  searchPaths: string[],
): TemplateError {
  const message = error instanceof Error ? error.message : String(error);

  // Nunjucks reports a missing top-level template as a plain Error with this message and no
  // path. Problems inside a template, including a missing `extends` or `include` target, come
  // as "Template render error" with the file path (and line and column for syntax errors).
  const isRenderError = error instanceof Error && error.name === "Template render error";
  if (!isRenderError && message.startsWith("template not found:")) {
    return new TemplateError(
      `Template "${templateName}" not found in theme "${theme.name}" (searched ${searchPaths.join(", ")})`,
      templateName,
      { cause: error },
    );
  }

  return new TemplateError(
    `Failed to render template "${templateName}" in theme "${theme.name}": ${message.trim()}`,
    templateName,
    { cause: error },
  );
}
