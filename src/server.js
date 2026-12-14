import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadDotEnv } from "./env.js";
import {
  SUPPORTED_EXTENSIONS,
  formatBytes,
  listCorpusFiles,
  loadCorpus,
} from "./corpus.js";
import { runAudit } from "./audit.js";
import { renderHtmlReport } from "./report.js";
import { defaultMaxTokens, getConfig } from "./subq.js";

const PORT = Number(process.env.PORT || 3210);
const REPORTS_DIR = path.resolve("reports");
const UPLOADS_DIR = path.resolve(".cache/uploads");
const MAX_UPLOAD_BYTES = 18 * 1024 * 1024;

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crosscheck</title>
<style>
:root{--bg:#0b0e14;--panel:#11151f;--panel2:#161b28;--line:#232a3b;--text:#e6e9f2;--muted:#8b93a7;--accent:#7c5cff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:48px 24px 80px}
.brand{display:flex;align-items:center;gap:10px;color:var(--muted);font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:12px}
.mark{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,var(--accent),#3dd6d0);display:grid;place-items:center;color:#fff;font-weight:800;font-size:12px}
h1{font-size:32px;margin:16px 0 6px;letter-spacing:-.02em}
p.lede{color:var(--muted);margin:0 0 28px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px;margin-bottom:18px}
h2{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:0 0 14px}
label{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:14px 0 6px;font-weight:700}
input[type=text],select{width:100%;background:#0d1119;border:1px solid var(--line);border-radius:9px;color:var(--text);padding:10px 12px;font-size:14px}
.row{display:flex;gap:14px}
.row>div{flex:1}
.dropzone{border:1.5px dashed var(--line);border-radius:12px;padding:26px 18px;text-align:center;color:var(--muted);cursor:pointer;transition:border-color .15s,background .15s}
.dropzone.drag,.dropzone:hover{border-color:var(--accent);background:#12142a}
.dropzone b{color:var(--text)}
.inline{display:flex;gap:10px;align-items:center}
.inline input{flex:1}
button{background:var(--accent);border:0;border-radius:9px;color:#fff;padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer}
button.ghost{background:transparent;border:1px solid var(--line);color:var(--muted)}
button:disabled{opacity:.5;cursor:wait}
button#run{width:100%;padding:12px;font-size:15px;margin-top:18px}
.filelist{margin-top:14px;display:grid;gap:6px}
.filelist .head{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.filerow{display:flex;gap:10px;align-items:baseline;background:var(--panel2);border:1px solid var(--line);border-radius:9px;padding:7px 12px;font-size:13px}
.filerow .name{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.filerow .size{margin-left:auto;color:var(--muted);font-size:12px;white-space:nowrap}
.warn{color:#f7d154;font-size:12.5px;margin-top:8px}
.check{display:flex;align-items:center;gap:8px;color:var(--muted);margin-top:14px;font-size:14px}
pre{background:#0d1119;border:1px solid var(--line);border-radius:10px;padding:14px;min-height:120px;max-height:280px;overflow:auto;font-size:12.5px;white-space:pre-wrap;color:#c4cad8;margin-top:18px}
#report a{color:#3dd6d0}
iframe{width:100%;height:560px;border:1px solid var(--line);border-radius:12px;margin-top:14px;background:#fff}
</style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="mark">X</span> Crosscheck</div>
  <h1>Cross-document audit</h1>
  <p class="lede">Load a corpus - upload files or point at a folder - and SubQ Savant reads all of it in one request and reports contradictions with verbatim evidence.</p>

  <div class="panel">
    <h2>Corpus</h2>
    <div id="dropzone" class="dropzone"><b>Drop files here</b> or click to choose (PDF, DOCX, MD, TXT, CSV, TSV, JSON, XML)</div>
    <input id="fileInput" type="file" multiple hidden>
    <label style="margin-top:18px">Or load a folder on this machine</label>
    <div class="inline">
      <input id="dir" type="text" value="examples/corpus-regulatory">
      <button id="loadDir" type="button" class="ghost">Load</button>
    </div>
    <div id="filelist" class="filelist"></div>
    <div id="uploadWarn" class="warn"></div>
  </div>

  <div class="panel">
    <h2>Audit options</h2>
    <div class="row">
      <div>
        <label for="effort">Reasoning effort</label>
        <select id="effort"><option>low</option><option selected>high</option><option>max</option></select>
      </div>
      <div>
        <label for="lens">Lens</label>
        <select id="lens"><option value="contradictions" selected>contradictions</option><option value="changes">changes</option></select>
      </div>
    </div>
    <label for="focus">Focus (optional)</label>
    <input id="focus" type="text" placeholder="e.g. liability caps and data retention">
    <div class="check"><input id="pdfText" type="checkbox" checked><span>Extract PDF text locally (--pdf-text)</span></div>
    <button id="run" disabled>Run audit</button>
  </div>

  <pre id="log">Load a corpus to get started.</pre>
  <div id="report"></div>
</div>
<script>
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const filelist = document.getElementById("filelist");
const uploadWarn = document.getElementById("uploadWarn");
const runBtn = document.getElementById("run");
const log = document.getElementById("log");
const report = document.getElementById("report");

let currentCorpus = null;

function fmt(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KiB";
  return (bytes / 1048576).toFixed(1) + " MiB";
}

function renderFiles(label, files, skipped) {
  filelist.innerHTML = "";
  const head = document.createElement("div");
  head.className = "head";
  head.innerHTML = "<span>" + label + " - " + files.length + " file(s)</span><button class='ghost' type='button' id='clearFiles'>Clear</button>";
  filelist.appendChild(head);
  for (const file of files) {
    const row = document.createElement("div");
    row.className = "filerow";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = file.name;
    const size = document.createElement("span");
    size.className = "size";
    size.textContent = fmt(file.bytes);
    row.append(name, size);
    filelist.appendChild(row);
  }
  document.getElementById("clearFiles").addEventListener("click", () => {
    currentCorpus = null;
    filelist.innerHTML = "";
    uploadWarn.textContent = "";
    runBtn.disabled = true;
    log.textContent = "Load a corpus to get started.";
  });
  uploadWarn.textContent = skipped && skipped.length ? "Skipped unsupported files: " + skipped.join(", ") : "";
  runBtn.disabled = files.length === 0;
}

async function upload(fileObjects) {
  if (!fileObjects.length) return;
  log.textContent = "Uploading " + fileObjects.length + " file(s)...";
  const files = [];
  for (const file of fileObjects) {
    const dataBase64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    files.push({ name: file.name, dataBase64 });
  }
  const response = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files }),
  });
  if (!response.ok) {
    log.textContent = "Upload failed: " + (await response.text());
    return;
  }
  const result = await response.json();
  currentCorpus = { dir: result.dir, label: "Uploaded files" };
  renderFiles("Uploaded", result.files, result.skipped);
  log.textContent = "Corpus ready: " + result.files.length + " uploaded file(s).";
}

dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => upload([...fileInput.files]));
dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("drag");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag"));
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("drag");
  upload([...event.dataTransfer.files]);
});

document.getElementById("loadDir").addEventListener("click", async () => {
  const dir = document.getElementById("dir").value.trim();
  if (!dir) return;
  log.textContent = "Reading folder " + dir + "...";
  const response = await fetch("/api/list", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir }),
  });
  if (!response.ok) {
    log.textContent = "Error: " + (await response.text());
    return;
  }
  const result = await response.json();
  currentCorpus = { dir, label: dir.split(/[\\\\/]/).filter(Boolean).pop() || dir };
  renderFiles("Folder " + dir, result.files, result.skipped);
  log.textContent = "Folder loaded: " + result.files.length + " supported file(s).";
});

runBtn.addEventListener("click", async () => {
  if (!currentCorpus) return;
  runBtn.disabled = true;
  log.textContent = "";
  report.innerHTML = "";
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dir: currentCorpus.dir,
        name: currentCorpus.label,
        effort: document.getElementById("effort").value,
        lens: document.getElementById("lens").value,
        focus: document.getElementById("focus").value || undefined,
        pdfText: document.getElementById("pdfText").checked,
      }),
    });
    if (!response.ok) throw new Error(await response.text());
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\\n")) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (line.startsWith("REPORT ")) {
          const url = line.slice(7);
          report.innerHTML = '<a href="' + url + '" target="_blank">Open full report</a><iframe src="' + url + '"></iframe>';
        } else if (line) {
          log.textContent += line + "\\n";
          log.scrollTop = log.scrollHeight;
        }
      }
    }
  } catch (error) {
    log.textContent += "Error: " + error.message + "\\n";
  } finally {
    runBtn.disabled = false;
  }
});
</script>
</body>
</html>`;

let busy = false;

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function handleUpload(request, response) {
  const body = JSON.parse(await readBody(request));
  const files = Array.isArray(body.files) ? body.files : [];
  if (files.length === 0) return sendJson(response, 400, { error: "No files provided." });

  const dir = path.join(
    UPLOADS_DIR,
    `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  await mkdir(dir, { recursive: true });

  const saved = [];
  const skipped = [];
  let total = 0;
  for (const file of files) {
    const name = path.basename(String(file.name || "file"));
    const ext = path.extname(name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      skipped.push(name);
      continue;
    }
    const buffer = Buffer.from(String(file.dataBase64 || ""), "base64");
    total += buffer.length;
    if (total > MAX_UPLOAD_BYTES) {
      return sendJson(response, 413, {
        error: `Uploads exceed ${formatBytes(MAX_UPLOAD_BYTES)} in total.`,
      });
    }
    await writeFile(path.join(dir, name), buffer);
    saved.push({ name, bytes: buffer.length });
  }

  if (saved.length === 0) {
    return sendJson(response, 400, {
      error: "No supported files (PDF, DOCX, MD, TXT, CSV, TSV, JSON, XML).",
    });
  }
  return sendJson(response, 200, { dir, files: saved, skipped });
}

async function handleList(request, response) {
  const body = JSON.parse(await readBody(request));
  const result = await listCorpusFiles(body.dir);
  return sendJson(response, 200, result);
}

async function handleRun(request, response) {
  if (busy) return sendJson(response, 409, { error: "An audit is already running." });
  busy = true;
  response.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-cache",
  });
  const write = (line) => response.write(`${line}\n`);

  try {
    const body = JSON.parse(await readBody(request));
    const dir = body.dir;
    const effort = body.effort || "high";
    const lens = body.lens || "contradictions";
    const focus = body.focus;

    write(`Loading corpus from ${dir}...`);
    const corpus = await loadCorpus(dir, { pdfText: Boolean(body.pdfText) });
    write(
      `Corpus: ${corpus.documents.length} document(s), ${formatBytes(corpus.totalBytes)}`,
    );
    for (const doc of corpus.documents) write(`  - ${doc.name} (${formatBytes(doc.bytes)})`);

    write(`Auditing with ${getConfig().model} (effort: ${effort}, lens: ${lens})...`);
    const started = Date.now();
    let lastTick = 0;
    const audit = await runAudit({
      corpus,
      focus,
      lens,
      effort,
      maxTokens: defaultMaxTokens(effort),
      stream: true,
      onStage: (stage) => write(stage),
      onProgress: ({ contentChars, reasoningChars }) => {
        const now = Date.now();
        if (now - lastTick < 3000) return;
        lastTick = now;
        write(
          `${Math.round((now - started) / 1000)}s - reasoning ${reasoningChars} chars, answer ${contentChars} chars`,
        );
      },
    });
    write(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
    if (audit.usage?.prompt_tokens) {
      write(
        `API: ${audit.usage.prompt_tokens} prompt tokens, ${audit.usage.completion_tokens} completion tokens`,
      );
    }
    if (audit.rejected) write(`Verification pass rejected ${audit.rejected} finding(s).`);
    write("");
    write(`Summary: ${audit.summary}`);
    for (const finding of audit.findings) {
      write(`  [${finding.severity}] ${finding.id} - ${finding.title} (${finding.confidence}%)`);
    }

    await mkdir(REPORTS_DIR, { recursive: true });
    const name = `report-${new Date().toISOString().replace(/[:.]/g, "-")}.html`;
    const html = renderHtmlReport({
      corpus,
      audit,
      meta: {
        corpusName: body.name || path.basename(path.resolve(dir)),
        model: getConfig().model,
        effort,
        date: new Date().toISOString().slice(0, 10),
      },
    });
    await writeFile(path.join(REPORTS_DIR, name), html, "utf8");
    write(`REPORT /reports/${name}`);
  } catch (error) {
    write(`Error: ${error.message}`);
  } finally {
    busy = false;
    response.end();
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (request.method === "GET" && url.pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(PAGE);
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/upload") {
    return handleUpload(request, response);
  }
  if (request.method === "POST" && url.pathname === "/api/list") {
    return handleList(request, response);
  }
  if (request.method === "POST" && url.pathname === "/api/run") {
    return handleRun(request, response);
  }
  if (request.method === "GET" && url.pathname.startsWith("/reports/")) {
    const name = path.basename(url.pathname);
    try {
      const content = await readFile(path.join(REPORTS_DIR, name), "utf8");
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
    return;
  }
  response.writeHead(404);
  response.end("Not found");
}

loadDotEnv();
createServer(handleRequest).listen(PORT, "127.0.0.1", () => {
  console.log(`Crosscheck UI running at http://127.0.0.1:${PORT}`);
});
