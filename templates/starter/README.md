# My Stupefy Site

This folder is a website built with [Stupefy](https://github.com/opencodeiiita/Stupefy). You write
posts and pages as Markdown files, and Stupefy turns them into a static site that you can host
anywhere.

```bash
stupefy dev     # preview the site locally while you write
stupefy build   # build the finished site into dist/
```

## What's in this folder

```text
.
├── stupefy.config.json   # site title, folders and menu links
├── content/
│   ├── posts/            # blog posts, one Markdown file each
│   │   └── hello-world.md
│   └── pages/            # standalone pages such as About
│       └── about.md
└── assets/               # stylesheets, images and other files, copied as-is
    └── style.css
```

A `dist/` folder appears after your first build. Stupefy regenerates it on every build, so don't
edit it by hand: change the files in `content/` or `assets/` and build again. If you keep your site
in git, add `dist/` to your `.gitignore`.

## Writing a post

Create a Markdown file in `content/posts/`. The file name becomes the post's address:
`content/posts/first-week-in-lisbon.md` is published at `/posts/first-week-in-lisbon/`, so use
lowercase words joined by hyphens.

Start the file with a frontmatter block, the YAML between the two `---` lines:

```markdown
---
title: First week in Lisbon
description: Trams, hills and far too many pastries.
date: 2026-12-20
tags:
  - travel
  - lisbon
draft: false
---

The post starts here.
```

| Field         | What it does                                                               |
| ------------- | -------------------------------------------------------------------------- |
| `title`       | The post's title, shown on the page and in the browser tab.                |
| `description` | A one-sentence summary for post listings and search results.               |
| `date`        | Publication date as `YYYY-MM-DD`, without quotes. Posts are sorted by it.  |
| `tags`        | Optional list of topics.                                                   |
| `draft`       | `true` keeps the post out of the built site (see [Drafts](#drafts) below). |

Two things that trip people up:

- Frontmatter has to be YAML. If a value contains a colon, wrap it in quotes:
  `title: "Lisbon: week one"`.
- Indent list items such as `tags` with spaces, not tabs.

`content/posts/hello-world.md` shows the Markdown you can use in the body, including tables, task
lists and highlighted code blocks.

## Adding a page

Pages are for content outside the stream of posts: About, Contact, Projects. Create a file in
`content/pages/`; `content/pages/contact.md` is published at `/contact/`. A page only needs `title`
and `description` in its frontmatter.

New pages don't appear in the menu by themselves. Add a link to `navigation` in
`stupefy.config.json`:

```json
{
  "navigation": [
    { "label": "Home", "url": "/" },
    { "label": "About", "url": "/about/" },
    { "label": "Contact", "url": "/contact/" }
  ]
}
```

Links appear in the order you list them. A `url` can also be a full address on another site, such
as `https://github.com/your-name`.

## Drafts

Set `draft: true` on a post you're still working on. Drafts are left out of the build unless
`includeDrafts` is `true` in `stupefy.config.json`. Turn it on to preview your drafts, and turn it
off again before you publish.

## Images, styles and other files

When you build, the whole `assets/` folder is copied into `dist/` unchanged, so
`assets/tram.jpg` ends up at `/assets/tram.jpg` on your site. To show it in a post, link to that
address: `![Tram climbing a hill](/assets/tram.jpg)`.

`assets/style.css` is your own stylesheet. The theme handles layout and typography; add your
changes on top of it here.

## Configuration

`stupefy.config.json` controls the whole site:

| Key             | What it sets                                     | Starter value         |
| --------------- | ------------------------------------------------ | --------------------- |
| `title`         | Your site's name.                                | `My Stupefy Site`     |
| `description`   | A one-sentence description of the site.          | (a placeholder)       |
| `url`           | Your site's full address, including `https://`.  | `https://example.com` |
| `contentDir`    | The folder with your posts and pages.            | `content`             |
| `outputDir`     | Where `stupefy build` writes the site.           | `dist`                |
| `assetsDir`     | The folder copied into the site as-is.           | `assets`              |
| `theme`         | The theme that renders your pages.               | `default`             |
| `postsPerPage`  | How many posts each page of the post list shows. | `10`                  |
| `includeDrafts` | Whether draft posts are built.                   | `false`               |
| `navigation`    | The menu links, each with a `label` and a `url`. | Home and About        |

Folder paths are relative to this folder and must stay inside it, so `..` isn't allowed.

## Before you publish

- [ ] Change `url` from `https://example.com` to your site's real address.
- [ ] Give the site its own `title` and `description`.
- [ ] Rewrite `content/pages/about.md`.
- [ ] Delete `content/posts/hello-world.md`, or set it to `draft: true` to keep it as a reference.
- [ ] Run `stupefy build` and upload the contents of `dist/` to a static host, such as GitHub Pages,
      Netlify or Cloudflare Pages.
