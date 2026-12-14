import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export const SUPPORTED_EXTENSIONS = new Set([
  ".pdf",
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".xml",
  ".doc",
  ".docx",
]);

const MIME_TYPES = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".xml": "application/xml",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const MAX_INLINE_BYTES = 18 * 1024 * 1024;

async function walk(dir, root, files, skipped) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, root, files, skipped);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      skipped.push(path.relative(root, full));
      continue;
    }
    files.push(full);
  }
}

export async function loadCorpus(dir, { pdfText = false } = {}) {
  const info = await stat(dir).catch(() => null);
  if (!info || !info.isDirectory()) {
    throw new Error(`Corpus directory not found: ${dir}`);
  }

  const files = [];
  const skipped = [];
  await walk(dir, dir, files, skipped);
  files.sort();

  if (files.length === 0) {
    throw new Error(`No supported documents found in ${dir}.`);
  }

  const documents = [];
  let totalBytes = 0;
  for (const file of files) {
    let buffer = await readFile(file);
    let name = path.relative(dir, file).split(path.sep).join("/");
    let ext = path.extname(file).toLowerCase();
    let text = null;

    if (ext === ".pdf") {
      try {
        const { PDFParse } = await import("pdf-parse");
        const parser = new PDFParse({ data: buffer });
        const result = await parser.getText();
        await parser.destroy();
        text = result.text;
      } catch {
        text = null;
      }
      if (pdfText && text !== null) {
        buffer = Buffer.from(text, "utf8");
        name = `${name}.txt`;
        ext = ".txt";
      }
    } else if (!buffer.includes(0)) {
      text = buffer.toString("utf8");
    }

    totalBytes += buffer.length;
    documents.push({
      name,
      ext,
      mimeType: MIME_TYPES[ext],
      bytes: buffer.length,
      base64: buffer.toString("base64"),
      text,
    });
  }

  if (totalBytes > MAX_INLINE_BYTES) {
    throw new Error(
      `Corpus is ${(totalBytes / 1024 / 1024).toFixed(1)} MiB; inline requests are limited to about 18 MiB of file bytes. Split the corpus or upload files with the Files API.`,
    );
  }

  return { documents, skipped, totalBytes };
}

export async function listCorpusFiles(dir) {
  const info = await stat(dir).catch(() => null);
  if (!info || !info.isDirectory()) {
    throw new Error(`Corpus directory not found: ${dir}`);
  }
  const files = [];
  const skipped = [];
  await walk(dir, dir, files, skipped);
  const entries = [];
  for (const file of files.sort()) {
    const fileInfo = await stat(file);
    entries.push({
      name: path.relative(dir, file).split(path.sep).join("/"),
      bytes: fileInfo.size,
    });
  }
  return { files: entries, skipped };
}

export function documentToPart(doc) {
  return {
    type: "file",
    filename: doc.name,
    file_data: doc.base64,
  };
}

export function estimateTokens(bytes) {
  return Math.round(bytes / 4);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}
