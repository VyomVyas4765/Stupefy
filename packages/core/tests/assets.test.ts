import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { copyStaticAssets } from "../src/index.js";

const starterAssetsDir = fileURLToPath(
  new URL("../../../templates/starter/assets", import.meta.url),
);

describe("copyStaticAssets", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function createWorkspace(): Promise<{
    rootDir: string;
    assetsDir: string;
    outputDir: string;
  }> {
    const rootDir = await mkdtemp(path.join(tmpdir(), "stupefy-assets-test-"));
    tempDirs.push(rootDir);
    const assetsDir = path.join(rootDir, "assets");
    const outputDir = path.join(rootDir, "dist");
    await mkdir(assetsDir, { recursive: true });
    return { rootDir, assetsDir, outputDir };
  }

  it("copies CSS, JS, and binary images while preserving nested directories", async () => {
    const { assetsDir, outputDir } = await createWorkspace();
    const cssContent = "body { color: #111; }\n";
    const jsContent = "console.log('ready');\n";
    // Minimal 1x1 PNG binary payload.
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);

    await mkdir(path.join(assetsDir, "scripts"), { recursive: true });
    await mkdir(path.join(assetsDir, "images", "blog"), { recursive: true });
    await writeFile(path.join(assetsDir, "style.css"), cssContent, "utf-8");
    await writeFile(path.join(assetsDir, "scripts", "app.js"), jsContent, "utf-8");
    await writeFile(path.join(assetsDir, "images", "blog", "hero.png"), pngBytes);

    const result = await copyStaticAssets({ assetsDir, outputDir });

    expect(result).toEqual({
      assetsCopied: 3,
      copiedFiles: ["assets/images/blog/hero.png", "assets/scripts/app.js", "assets/style.css"],
    });
    expect(await readFile(path.join(outputDir, "assets", "style.css"), "utf-8")).toBe(cssContent);
    expect(await readFile(path.join(outputDir, "assets", "scripts", "app.js"), "utf-8")).toBe(
      jsContent,
    );
    expect(await readFile(path.join(outputDir, "assets", "images", "blog", "hero.png"))).toEqual(
      pngBytes,
    );
  });

  it("ignores hidden dotfiles, dotdirs, Thumbs.db, node_modules, and custom exclude patterns", async () => {
    const { assetsDir, outputDir } = await createWorkspace();

    await mkdir(path.join(assetsDir, ".git"), { recursive: true });
    await mkdir(path.join(assetsDir, ".hidden"), { recursive: true });
    await mkdir(path.join(assetsDir, "images", ".thumbnails"), { recursive: true });
    await mkdir(path.join(assetsDir, "node_modules", "pkg"), { recursive: true });
    await mkdir(path.join(assetsDir, "vendor"), { recursive: true });
    await mkdir(path.join(assetsDir, "extra"), { recursive: true });
    await mkdir(path.join(assetsDir, "styles"), { recursive: true });

    await writeFile(path.join(assetsDir, ".DS_Store"), "mac");
    await writeFile(path.join(assetsDir, ".gitkeep"), "");
    await writeFile(path.join(assetsDir, ".git", "config"), "git");
    await writeFile(path.join(assetsDir, ".hidden", "secret.txt"), "secret");
    await writeFile(path.join(assetsDir, "images", ".thumbnails", "thumb.png"), "thumb");
    await writeFile(path.join(assetsDir, "Thumbs.db"), "win");
    await writeFile(path.join(assetsDir, "styles", "thumbs.db"), "win-lower");
    await writeFile(path.join(assetsDir, "node_modules", "pkg", "index.js"), "pkg");
    await writeFile(path.join(assetsDir, "vendor", "debug.js"), "excluded");
    await writeFile(path.join(assetsDir, "extra", "notes.txt"), "excluded-leading-slash");
    await writeFile(path.join(assetsDir, "skip.txt"), "excluded-dot-slash");
    await writeFile(path.join(assetsDir, "styles", "main.css.map"), "sourcemap");
    await writeFile(path.join(assetsDir, "styles", "main.css"), "body {}");

    const result = await copyStaticAssets({
      assetsDir,
      outputDir,
      exclude: ["vendor\\", "/extra/**", "./skip.txt", "**/*.map", "/", "./"],
    });

    expect(result).toEqual({
      assetsCopied: 1,
      copiedFiles: ["assets/styles/main.css"],
    });
    await expect(stat(path.join(outputDir, "assets", ".DS_Store"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "images", ".thumbnails"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "Thumbs.db"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "node_modules"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "vendor"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "extra"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "skip.txt"))).rejects.toThrow();
    await expect(stat(path.join(outputDir, "assets", "styles", "main.css.map"))).rejects.toThrow();
  });

  it("supports custom targetSubdir and direct outputDir copying", async () => {
    const { assetsDir, outputDir } = await createWorkspace();
    await writeFile(path.join(assetsDir, "site.css"), "h1 {}", "utf-8");

    const customResult = await copyStaticAssets({
      assetsDir,
      outputDir,
      targetSubdir: "static/media",
    });
    expect(customResult).toEqual({
      assetsCopied: 1,
      copiedFiles: ["static/media/site.css"],
    });
    expect(await readFile(path.join(outputDir, "static", "media", "site.css"), "utf-8")).toBe(
      "h1 {}",
    );

    const rootResult = await copyStaticAssets({
      assetsDir,
      outputDir,
      targetSubdir: "",
    });
    expect(rootResult).toEqual({
      assetsCopied: 1,
      copiedFiles: ["site.css"],
    });
    expect(await readFile(path.join(outputDir, "site.css"), "utf-8")).toBe("h1 {}");
  });

  it("overwrites existing destination files cleanly without removing unrelated output files", async () => {
    const { assetsDir, outputDir } = await createWorkspace();
    await mkdir(path.join(outputDir, "assets"), { recursive: true });
    await writeFile(path.join(outputDir, "index.html"), "<html></html>", "utf-8");
    await writeFile(path.join(outputDir, "assets", "style.css"), "old", "utf-8");
    await writeFile(path.join(assetsDir, "style.css"), "new", "utf-8");

    const result = await copyStaticAssets({ assetsDir, outputDir });

    expect(result).toEqual({
      assetsCopied: 1,
      copiedFiles: ["assets/style.css"],
    });
    expect(await readFile(path.join(outputDir, "assets", "style.css"), "utf-8")).toBe("new");
    expect(await readFile(path.join(outputDir, "index.html"), "utf-8")).toBe("<html></html>");
  });

  it("returns zero copied when assetsDir does not exist or has no copyable files", async () => {
    const { rootDir, assetsDir, outputDir } = await createWorkspace();
    const missingAssetsDir = path.join(rootDir, "missing-assets");

    await expect(copyStaticAssets({ assetsDir: missingAssetsDir, outputDir })).resolves.toEqual({
      assetsCopied: 0,
      copiedFiles: [],
    });
    await expect(stat(outputDir)).rejects.toThrow();

    await writeFile(path.join(assetsDir, ".gitkeep"), "");
    await expect(copyStaticAssets({ assetsDir, outputDir })).resolves.toEqual({
      assetsCopied: 0,
      copiedFiles: [],
    });
    await expect(stat(path.join(outputDir, "assets"))).rejects.toThrow();
  });

  it("throws a clear error containing the failing path when assetsDir is invalid or not a directory", async () => {
    const { rootDir, outputDir } = await createWorkspace();
    const fileAsAssetsDir = path.join(rootDir, "not-a-dir.txt");
    await writeFile(fileAsAssetsDir, "plain text", "utf-8");

    await expect(copyStaticAssets({ assetsDir: fileAsAssetsDir, outputDir })).rejects.toThrow(
      fileAsAssetsDir,
    );

    const underFileAssetsDir = path.join(fileAsAssetsDir, "assets");
    await expect(copyStaticAssets({ assetsDir: underFileAssetsDir, outputDir })).resolves.toEqual({
      assetsCopied: 0,
      copiedFiles: [],
    });

    await expect(copyStaticAssets({ assetsDir: "   ", outputDir })).rejects.toThrow(/assetsDir/);
    await expect(
      copyStaticAssets({ assetsDir: path.join(rootDir, "assets"), outputDir: "" }),
    ).rejects.toThrow(/outputDir/);
    await expect(copyStaticAssets({ assetsDir: "bad\0path", outputDir })).rejects.toThrow(
      /null bytes/i,
    );
    await expect(
      copyStaticAssets({
        assetsDir: path.join(rootDir, "assets"),
        outputDir,
        targetSubdir: "bad\0sub",
      }),
    ).rejects.toThrow(/null bytes/i);
  });

  it("handles special characters and dot-prefixed parent paths cleanly", async () => {
    const { rootDir, outputDir } = await createWorkspace();
    const dottedParentAssets = path.join(rootDir, ".site-root", "assets (v2) [1]");
    const nestedDir = path.join(dottedParentAssets, "media (1) [hd]");
    const doubleDotNamedDir = path.join(dottedParentAssets, "..keep");
    await mkdir(nestedDir, { recursive: true });
    await mkdir(doubleDotNamedDir, { recursive: true });
    await writeFile(path.join(nestedDir, "hero (1).css"), "body {}", "utf-8");

    const result = await copyStaticAssets({
      assetsDir: dottedParentAssets,
      outputDir,
    });

    expect(result).toEqual({
      assetsCopied: 1,
      copiedFiles: ["assets/media (1) [hd]/hero (1).css"],
    });
    expect(
      await readFile(path.join(outputDir, "assets", "media (1) [hd]", "hero (1).css"), "utf-8"),
    ).toBe("body {}");

    // Ensure a folder named "..keep" inside assetsDir still triggers overlap detection when outputDir is inside it.
    await expect(
      copyStaticAssets({
        assetsDir: dottedParentAssets,
        outputDir: path.join(doubleDotNamedDir, "dist"),
      }),
    ).rejects.toThrow(/outputDir.*assetsDir/i);
  });

  it("guards against invalid or self-referential copy paths", async () => {
    const { rootDir, assetsDir } = await createWorkspace();
    const nestedOutput = path.join(assetsDir, "dist");

    await expect(copyStaticAssets({ assetsDir, outputDir: nestedOutput })).rejects.toThrow(
      /outputDir.*assetsDir/i,
    );
    await expect(copyStaticAssets({ assetsDir, outputDir: assetsDir })).rejects.toThrow(
      /outputDir.*assetsDir/i,
    );
    await expect(
      copyStaticAssets({ assetsDir, outputDir: rootDir, targetSubdir: "assets" }),
    ).rejects.toThrow(/destination.*assetsDir/i);

    const distAssetsNestedSrc = path.join(rootDir, "dist", "assets", "raw");
    await mkdir(distAssetsNestedSrc, { recursive: true });
    await expect(
      copyStaticAssets({ assetsDir: distAssetsNestedSrc, outputDir: path.join(rootDir, "dist") }),
    ).rejects.toThrow(/assetsDir.*destination/i);

    await expect(
      copyStaticAssets({
        assetsDir,
        outputDir: path.join(rootDir, "dist"),
        targetSubdir: "../escape",
      }),
    ).rejects.toThrow(/\.\./);

    await expect(
      copyStaticAssets({
        assetsDir,
        outputDir: path.join(rootDir, "dist"),
        targetSubdir: "/abs",
      }),
    ).rejects.toThrow(/relative/i);

    await expect(
      copyStaticAssets({
        assetsDir,
        outputDir: path.join(rootDir, "dist"),
        targetSubdir: "   ",
      }),
    ).rejects.toThrow(/whitespace/i);
  });

  it("throws a clear error containing the failing paths when copying fails", async () => {
    const { rootDir, assetsDir, outputDir } = await createWorkspace();
    const srcFile = path.join(assetsDir, "style.css");
    const blockingDir = path.join(outputDir, "assets", "style.css");
    await writeFile(srcFile, "body {}", "utf-8");
    await mkdir(blockingDir, { recursive: true });

    await expect(copyStaticAssets({ assetsDir, outputDir })).rejects.toThrow(srcFile);
    await expect(copyStaticAssets({ assetsDir, outputDir })).rejects.toThrow(blockingDir);

    const fileAsOutputDir = path.join(rootDir, "output-file");
    await writeFile(fileAsOutputDir, "not a directory", "utf-8");
    await expect(copyStaticAssets({ assetsDir, outputDir: fileAsOutputDir })).rejects.toThrow(
      fileAsOutputDir,
    );
  });

  it("copies templates/starter/assets/ cleanly", async () => {
    const { outputDir } = await createWorkspace();

    const result = await copyStaticAssets({
      assetsDir: starterAssetsDir,
      outputDir,
    });

    expect(result).toEqual({
      assetsCopied: 1,
      copiedFiles: ["assets/style.css"],
    });
    expect(await readFile(path.join(outputDir, "assets", "style.css"))).toEqual(
      await readFile(path.join(starterAssetsDir, "style.css")),
    );
  });
});
