import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadDotEnv } from "./env.js";
import { formatBytes, loadCorpus } from "./corpus.js";
import { runAudit } from "./audit.js";
import { renderHtmlReport } from "./report.js";
import { defaultMaxTokens, getConfig } from "./subq.js";

const PORT = Number(process.env.PORT || 3210);
const REPORTS_DIR = path.resolve("reports");

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crosscheck</title>
<style>
:root{--bg:#0b0e14;--panel:#11151f;--line:#232a3b;--text:#e6e9f2;--muted:#8b93a7;--accent:#7c5cff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:48px 24px 80px}
.brand{display:flex;align-items:center;gap:10px;color:var(--muted);font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:12px}
.mark{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,var(--accent),#3dd6d0);display:grid;place-items:center;color:#fff;font-weight:800;font-size:12px}
h1{font-size:32px;margin:16px 0 6px;letter-spacing:-.02em}
p.lede{color:var(--muted);margin:0 0 28px}
form{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}
label{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:14px 0 6px;font-weight:700}
label:first-child{margin-top:0}
input[type=text],select{width:100%;background:#0d1119;border:1px solid var(--line);border-radius:9px;color:var(--text);padding:10px 12px;font-size:14px}
.row{display:flex;gap:14px}
.row>div{flex:1}
.check{display:flex;align-items:center;gap:8px;color:var(--muted);margin-top:14px;font-size:14px}
button{margin-top:18px;width:100%;background:var(--accent);border:0;border-radius:9px;color:#fff;padding:12px 16px;font-size:15px;font-weight:700;cursor:pointer}
button:disabled{opacity:.5;cursor:wait}
pre{background:#0d1119;border:1px solid var(--line);border-radius:10px;padding:14px;min-height:120px;max-height:280px;overflow:auto;font-size:12.5px;white-space:pre-wrap;color:#c4cad8;margin-top:22px}
#report{margin-top:22px}
#report a{color:#3dd6d0}
iframe{width:100%;height:560px;border:1px solid var(--line);border-radius:12px;margin-top:14px;background:#fff}
</style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="mark">X</span> Crosscheck</div>
  <h1>Cross-document audit</h1>
  <p class="lede">Point Crosscheck at a folder of documents. SubQ Savant reads the whole corpus in one request and reports contradictions with verbatim evidence.</p>
  <form id="form">
    <label for="dir">Corpus folder (on this machine)</label>
    <input id="dir" type="text" value="examples/corpus-regulatory" required>
    <div class="row">
      <div>
        <label for="effort">Reasoning effort</label>
        <select id="effort"><option>low</option><option selected>high</option><option>max</option></select>
      </div>
      <div>
        <label for="focus">Focus (optional)</label>
        <input id="focus" type="text" placeholder="e.g. liability caps and data retention">
      </div>
    </div>
    <div class="check"><input id="pdfText" type="checkbox" checked><span>Extract PDF text locally (--pdf-text)</span></div>
    <button id="run" type="submit">Run audit</button>
  </form>
  <pre id="log">Ready. Reports are saved under ./reports.</pre>
  <div id="report"></div>
</div>
<script>
const form = document.getElementById("form");
const log = document.getElementById("log");
const report = document.getElementById("report");
const runBtn = document.getElementById("run");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  runBtn.disabled = true;
  log.textContent = "";
  report.innerHTML = "";
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dir: document.getElementById("dir").value,
        effort: document.getElementById("effort").value,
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
    const focus = body.focus;

    write(`Loading corpus from ${dir}...`);
    const corpus = await loadCorpus(dir, { pdfText: Boolean(body.pdfText) });
    write(
      `Corpus: ${corpus.documents.length} document(s), ${formatBytes(corpus.totalBytes)}`,
    );
    for (const doc of corpus.documents) write(`  - ${doc.name} (${formatBytes(doc.bytes)})`);

    write(`Auditing with ${getConfig().model} (effort: ${effort})...`);
    const started = Date.now();
    let lastTick = 0;
    const audit = await runAudit({
      corpus,
      focus,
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
      write(`API: ${audit.usage.prompt_tokens} prompt tokens, ${audit.usage.completion_tokens} completion tokens`);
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
        corpusName: path.basename(path.resolve(dir)),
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
