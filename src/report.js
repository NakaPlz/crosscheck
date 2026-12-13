import { formatBytes, estimateTokens } from "./corpus.js";

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const KIND_LABELS = {
  direct_contradiction: "Direct contradiction",
  conflicting_obligation: "Conflicting obligation",
  inconsistent_term: "Inconsistent term",
  numeric_mismatch: "Numeric mismatch",
  broken_cross_reference: "Broken cross-reference",
  scope_conflict: "Scope conflict",
  cross_document_change: "Cross-document change",
};

const CSS = `
:root{--bg:#0b0e14;--panel:#11151f;--panel2:#161b28;--line:#232a3b;--text:#e6e9f2;--muted:#8b93a7;--accent:#7c5cff;--critical:#ff5c6c;--high:#ff9f43;--medium:#f7d154;--low:#57d9a3}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:48px 28px 80px}
.brand{display:flex;align-items:center;gap:10px;color:var(--muted);font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:12px}
.brand .mark{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,var(--accent),#3dd6d0);display:grid;place-items:center;color:#fff;font-weight:800;font-size:12px}
h1{font-size:34px;line-height:1.15;margin:18px 0 10px;letter-spacing:-.02em}
.lede{color:var(--muted);max-width:760px;margin:0 0 28px}
.meta{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 36px}
.chip{background:var(--panel);border:1px solid var(--line);color:var(--muted);padding:6px 10px;border-radius:999px;font-size:12.5px}
.chip b{color:var(--text);font-weight:600}
section{margin-top:44px}
h2{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:0 0 16px;font-weight:700}
.summary{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:14px;padding:22px 24px;font-size:16px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-top:18px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.stat .n{font-size:24px;font-weight:700;letter-spacing:-.02em}
.stat .l{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.stat.critical .n{color:var(--critical)}.stat.high .n{color:var(--high)}.stat.medium .n{color:var(--medium)}.stat.low .n{color:var(--low)}
.finding{background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--muted);border-radius:14px;padding:22px 24px;margin-bottom:18px}
.finding.sev-critical{border-left-color:var(--critical)}
.finding.sev-high{border-left-color:var(--high)}
.finding.sev-medium{border-left-color:var(--medium)}
.finding.sev-low{border-left-color:var(--low)}
.fhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.badge{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;padding:3px 9px;border-radius:999px;background:#2a1620;color:var(--critical)}
.sev-high .badge{background:#2c2114;color:var(--high)}
.sev-medium .badge{background:#2c2814;color:var(--medium)}
.sev-low .badge{background:#142a22;color:var(--low)}
.kind{color:var(--muted);font-size:12.5px}
.conf{margin-left:auto;color:var(--muted);font-size:12.5px}
.finding h3{margin:2px 0 10px;font-size:19px;letter-spacing:-.01em}
.finding p{margin:0 0 12px}
.evidence{display:grid;gap:10px;margin:16px 0}
blockquote{margin:0;background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:12px 16px}
blockquote .doc{color:var(--accent);font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px}
blockquote .loc{color:var(--muted);font-weight:500;text-transform:none;letter-spacing:0}
.vbadge{font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;border-radius:999px;margin-left:8px}
.v-verified,.v-relaxed{background:#142a22;color:#57d9a3}
.v-partial{background:#2c2814;color:#f7d154}
.v-unverified{background:#2a1620;color:#ff5c6c}
.chk{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:3px 9px;border-radius:999px;margin-left:8px}
.chk-confirmed{background:#142a22;color:#57d9a3}
.chk-uncertain{background:#2c2814;color:#f7d154}
blockquote .q{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13.5px;color:#cdd3e2;white-space:pre-wrap}
.split{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px}
.split h4{margin:0 0 6px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.split p{margin:0;color:#c4cad8;font-size:14px}
.docs{display:grid;gap:8px}
.docrow{display:flex;gap:12px;align-items:baseline;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px}
.docrow .name{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13.5px}
.docrow .role{color:var(--muted);font-size:13px}
.docrow .size{margin-left:auto;color:var(--muted);font-size:12px;white-space:nowrap}
footer{margin-top:56px;color:var(--muted);font-size:12.5px;border-top:1px solid var(--line);padding-top:20px}
@media(max-width:720px){.split{grid-template-columns:1fr}h1{font-size:27px}}
`;

export function renderHtmlReport({ corpus, audit, meta }) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of audit.findings) counts[f.severity]++;

  const findingsHtml = audit.findings
    .map(
      (f) => `
    <article class="finding sev-${esc(f.severity)}">
      <div class="fhead">
        <span class="badge">${esc(f.severity)}</span>
        <span class="kind">${esc(KIND_LABELS[f.kind] || f.kind)}</span>
        <span class="conf">${esc(f.id)} · confidence ${esc(f.confidence)}%</span>
        ${f.check ? `<span class="chk chk-${esc(f.check.verdict)}">${esc(f.check.verdict)}</span>` : ""}
      </div>
      <h3>${esc(f.title)}</h3>
      <p>${esc(f.explanation)}</p>
      <div class="evidence">
        ${f.evidence
          .map(
            (e) => `<blockquote>
          <div class="doc">${esc(e.document)} <span class="loc">${e.location ? `· ${esc(e.location)}` : ""}</span>${e.verification ? `<span class="vbadge v-${esc(e.verification.status)}">${esc(e.verification.status)}</span>` : ""}</div>
          <p class="q">${esc(e.quote)}</p>
        </blockquote>`,
          )
          .join("\n")}
      </div>
      <div class="split">
        <div><h4>Impact</h4><p>${esc(f.impact)}</p></div>
        <div><h4>Recommendation</h4><p>${esc(f.recommendation)}</p></div>
      </div>
    </article>`,
    )
    .join("\n");

  const docsHtml = audit.documents
    .map(
      (d) => `<div class="docrow"><span class="name">${esc(d.name)}</span>${
        d.role ? `<span class="role">${esc(d.role)}</span>` : ""
      }<span class="size">${formatBytes(d.bytes)}</span></div>`,
    )
    .join("\n");

  const usage = audit.usage || {};
  const promptTokens = usage.prompt_tokens ?? estimateTokens(corpus.totalBytes);
  const reasoningTokens = usage.completion_tokens_details?.reasoning_tokens;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crosscheck report · ${esc(meta.corpusName)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="mark">X</span> Crosscheck</div>
  <h1>Cross-document audit report</h1>
  <p class="lede">Every document below was read together, in one request, by SubQ Savant. The findings are contradictions and inconsistencies that only make sense when the whole corpus is compared at once.</p>

  <div class="meta">
    <span class="chip"><b>${esc(meta.corpusName)}</b></span>
    <span class="chip">${corpus.documents.length} documents</span>
    <span class="chip">${formatBytes(corpus.totalBytes)} · ~${promptTokens.toLocaleString("en-US")} prompt tokens</span>
    <span class="chip">model <b>${esc(meta.model)}</b></span>
    <span class="chip">effort <b>${esc(meta.effort)}</b></span>
    ${audit.findings.some((f) => f.check) ? `<span class="chip">second-pass verified</span>` : ""}
    ${audit.rejected ? `<span class="chip"><b>${audit.rejected}</b> rejected by verification</span>` : ""}
    ${reasoningTokens ? `<span class="chip">${reasoningTokens.toLocaleString("en-US")} reasoning tokens</span>` : ""}
    <span class="chip">${esc(meta.date)}</span>
  </div>

  <section>
    <h2>Summary</h2>
    <div class="summary">${esc(audit.summary)}</div>
    <div class="stats">
      <div class="stat critical"><div class="n">${counts.critical}</div><div class="l">Critical</div></div>
      <div class="stat high"><div class="n">${counts.high}</div><div class="l">High</div></div>
      <div class="stat medium"><div class="n">${counts.medium}</div><div class="l">Medium</div></div>
      <div class="stat low"><div class="n">${counts.low}</div><div class="l">Low</div></div>
    </div>
  </section>

  <section>
    <h2>Findings</h2>
    ${findingsHtml || '<p class="lede">No contradictions found. The corpus looks consistent on this pass.</p>'}
  </section>

  <section>
    <h2>Corpus</h2>
    <div class="docs">${docsHtml}</div>
  </section>

  <footer>Generated by Crosscheck · powered by SubQ Savant (subq-savant-1.4) · one request, whole corpus, no retrieval.</footer>
</div>
</body>
</html>
`;
}
