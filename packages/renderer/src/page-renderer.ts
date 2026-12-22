import type { Renderer, TemplateContext, Theme } from "@stupefy/shared";
import { createTemplateEngine, type TemplateEngineOptions } from "./template-engine.js";

/**
 * Creates a {@link Renderer} that renders pages with the theme's Nunjucks layouts.
 *
 * Templates see the four `TemplateContext` fields as variables: `site`, `page`, `content` and
 * `collections` (`undefined` when the caller doesn't pass any). Variables are escaped, so the
 * Markdown HTML has to be printed as `{{ content | safe }}`.
 *
 * @example
 * ```ts
 * const renderer = createPageRenderer(theme);
 * const html = await renderer.renderPage("post.njk", { site, page, content });
 * ```
 *
 * @param theme - Theme whose layouts and partials are rendered.
 * @param options - Engine settings; `autoescape` defaults to `true`.
 * @returns A renderer whose `renderPage` takes the layout's exact filename, such as `"post.njk"`.
 * @throws `TemplateError` If the theme's layouts folder is missing, or either folder path
 * isn't a directory.
 */
export function createPageRenderer(theme: Theme, options: TemplateEngineOptions = {}): Renderer {
  const engine = createTemplateEngine(theme, options);

  return {
    async renderPage(layout: string, context: TemplateContext): Promise<string> {
      const { site, page, content, collections } = context;
      return engine.render(layout, { site, page, content, collections });
    },
  };
}
