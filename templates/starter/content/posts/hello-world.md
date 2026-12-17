---
title: Hello, world
description: A first post that shows how a Stupefy post is put together.
date: 2026-12-17
tags:
  - getting-started
  - markdown
draft: false
---

Welcome to your new site. This is a sample post: read it once, keep it around as a reference while
you write your own, then delete it. It's easiest to follow with `content/posts/hello-world.md` open
next to the page, so you can see the Markdown behind each part.

## The block at the top

Every post starts with **frontmatter**: a few lines of YAML between two `---` lines. Stupefy reads
them as details about the post rather than as text. The title of this page comes from `title`, the
date from `date`, and the post is published because `draft` is `false`. Everything after the second
`---` is the post itself.

## What you can write

Plain Markdown works as you'd expect: **bold**, _italic_, `inline code`,
[links to other pages](/about/), and lists. On top of that, Stupefy understands GitHub-flavoured
Markdown, so tables like this one work too:

| You type                | You get                      |
| ----------------------- | ---------------------------- |
| `~~old plan~~`          | ~~old plan~~                 |
| `https://example.com`   | a link, without extra syntax |
| `- [x] Install Stupefy` | a ticked checkbox            |

A few of those lines in a row make a task list:

- [x] Install Stupefy
- [ ] Write a post of my own
- [ ] Publish the site

Code blocks are highlighted when you name the language after the opening backticks. Here is the
frontmatter you'd start your next post with:

```yaml
---
title: My second post
description: What this post is about, in one sentence.
date: 2026-12-18
draft: true
---
```

> Quotes start with `>`. They're handy for citing someone, or for a note that should stand out.

For images, put the file in the `assets/` folder and point to it, with a short description of the
picture for readers who can't see it: `![Sunset over the river](/assets/sunset.jpg)`.

## Your next post

1. Create a file in `content/posts/`, for example `my-second-post.md`. The file name becomes the
   post's address, `/posts/my-second-post/`, so use lowercase words joined by hyphens.
2. Paste the frontmatter from the code block above, `---` lines included, and change the title,
   description and date.
3. Leave `draft: true` while you're still writing, and switch it to `false` when it's ready.
4. Run `stupefy dev` to see the site in your browser while you edit.
