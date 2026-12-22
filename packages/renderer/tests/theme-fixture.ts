import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Theme } from "@stupefy/shared";

/** Creates temporary theme folders for tests and removes them afterwards. */
export function createThemeFixtures(): {
  createTheme: (templates?: ThemeTemplates) => Promise<Theme>;
  cleanup: () => Promise<void>;
} {
  const tempDirs: string[] = [];

  return {
    async createTheme(templates = {}) {
      const rootDir = await mkdtemp(path.join(tmpdir(), "stupefy-renderer-test-"));
      tempDirs.push(rootDir);

      const theme: Theme = {
        name: "test-theme",
        rootDir,
        layoutsDir: path.join(rootDir, "layouts"),
        partialsDir: path.join(rootDir, "partials"),
        defaultLayouts: { home: "home.njk", post: "post.njk", page: "page.njk" },
      };

      await mkdir(theme.layoutsDir);
      await writeTemplates(theme.layoutsDir, templates.layouts);
      if (templates.partials) {
        await mkdir(theme.partialsDir);
        await writeTemplates(theme.partialsDir, templates.partials);
      }
      return theme;
    },

    async cleanup() {
      await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
    },
  };
}

/** Template files to write, by filename. Partials get their own folder only when given. */
export interface ThemeTemplates {
  layouts?: Record<string, string>;
  partials?: Record<string, string>;
}

async function writeTemplates(dir: string, files: Record<string, string> = {}): Promise<void> {
  await Promise.all(
    Object.entries(files).map(([name, source]) => writeFile(path.join(dir, name), source, "utf-8")),
  );
}
