import { createContentDocument, type TemplateContext } from "@stupefy/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createPageRenderer, TemplateError } from "../src/index.js";
import { createThemeFixtures } from "./theme-fixture.js";

function createContext(overrides: Partial<TemplateContext> = {}): TemplateContext {
  const page = createContentDocument({
    id: "posts/hello-world",
    type: "post",
    title: "Hello, world",
    slug: "hello-world",
    content: "Welcome to your new site.",
    metadata: { description: "A first post", author: "Ada" },
    tags: ["intro"],
  });

  return {
    site: { title: "My Stupefy Site", navigation: [{ label: "Home", url: "/" }] },
    page,
    content: "<p>Welcome to your <strong>new</strong> site.</p>",
    ...overrides,
  };
}

describe("createPageRenderer", () => {
  const { createTheme, cleanup } = createThemeFixtures();

  afterEach(cleanup);

  it("renders Markdown HTML, site, page and metadata variables", async () => {
    const theme = await createTheme({
      layouts: {
        "post.njk": [
          "<title>{{ page.title }} | {{ site.title }}</title>",
          '<meta name="description" content="{{ page.source.metadata.description }}">',
          '{% for item in site.navigation %}<a href="{{ item.url }}">{{ item.label }}</a>{% endfor %}',
          "<p>By {{ page.source.metadata.author }}, tagged {{ page.tags | join(', ') }}</p>",
          "<article>{{ content | safe }}</article>",
        ].join("\n"),
      },
    });

    const html = await createPageRenderer(theme).renderPage("post.njk", createContext());

    expect(html).toBe(
      [
        "<title>Hello, world | My Stupefy Site</title>",
        '<meta name="description" content="A first post">',
        '<a href="/">Home</a>',
        "<p>By Ada, tagged intro</p>",
        "<article><p>Welcome to your <strong>new</strong> site.</p></article>",
      ].join("\n"),
    );
  });

  it("escapes untrusted variables but not content marked safe", async () => {
    const theme = await createTheme({
      layouts: {
        "post.njk":
          "{{ site.title }}|{{ page.title }}|{{ page.source.metadata.note }}|{{ content | safe }}|{{ content }}",
      },
    });
    const context = createContext({
      site: { title: "Tom & Jerry" },
      page: createContentDocument({
        id: "posts/xss",
        type: "post",
        title: "<script>alert(1)</script>",
        slug: "xss",
        content: "",
        metadata: { note: '<img src=x onerror="alert(1)">' },
      }),
      content: "<p>ok</p>",
    });

    const html = await createPageRenderer(theme).renderPage("post.njk", context);

    expect(html).toBe(
      [
        "Tom &amp; Jerry",
        "&lt;script&gt;alert(1)&lt;/script&gt;",
        "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
        "<p>ok</p>",
        "&lt;p&gt;ok&lt;/p&gt;",
      ].join("|"),
    );
  });

  it("exposes collections to listing templates", async () => {
    const theme = await createTheme({
      layouts: {
        "home.njk":
          "{% for post in collections.posts %}<li>{{ post.title }}</li>{% endfor %}" +
          "{% for tag, docs in collections.tags %}{{ tag }}={{ docs | length }}{% endfor %}",
      },
    });
    const context = createContext();
    const collections = {
      posts: [context.page],
      pages: [],
      tags: { intro: [context.page] },
      categories: {},
    };

    const html = await createPageRenderer(theme).renderPage("home.njk", {
      ...context,
      collections,
    });

    expect(html).toBe("<li>Hello, world</li>intro=1");
  });

  it("renders when no collections are passed", async () => {
    const theme = await createTheme({
      layouts: {
        "page.njk": "{% if collections %}listing{% else %}{{ page.title }}{% endif %}",
      },
    });

    expect(await createPageRenderer(theme).renderPage("page.njk", createContext())).toBe(
      "Hello, world",
    );
  });

  it("renders layouts that extend a base layout and include partials", async () => {
    const theme = await createTheme({
      layouts: {
        "base.njk": '{% include "header.njk" %}<main>{% block main %}{% endblock %}</main>',
        "post.njk":
          '{% extends "base.njk" %}{% block main %}<h1>{{ page.title }}</h1>{{ content | safe }}{% endblock %}',
      },
      partials: { "header.njk": "<header>{{ site.title }}</header>" },
    });

    const html = await createPageRenderer(theme).renderPage("post.njk", createContext());

    expect(html).toBe(
      "<header>My Stupefy Site</header><main><h1>Hello, world</h1><p>Welcome to your <strong>new</strong> site.</p></main>",
    );
  });

  it("only passes site, page, content and collections to templates", async () => {
    const theme = await createTheme({ layouts: { "post.njk": "[{{ extra }}]" } });
    const context = { ...createContext(), extra: "leaked" } as TemplateContext;

    expect(await createPageRenderer(theme).renderPage("post.njk", context)).toBe("[]");
  });

  it("rejects with a TemplateError when the layout is missing", async () => {
    const theme = await createTheme({ layouts: { "post.njk": "post" } });

    const result = createPageRenderer(theme).renderPage("missing.njk", createContext());

    await expect(result).rejects.toBeInstanceOf(TemplateError);
    await expect(result).rejects.toThrow('Template "missing.njk" not found in theme "test-theme"');
  });
});
