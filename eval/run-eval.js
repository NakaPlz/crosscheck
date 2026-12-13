import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorpus } from "../src/corpus.js";
import { loadDotEnv } from "../src/env.js";
import { defaultMaxTokens } from "../src/subq.js";
import { runAudit } from "../src/audit.js";
import { quoteInText } from "../src/verify.js";
import { buildBm25, chunkCorpus, search } from "./rag-baseline.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpusDir = path.join(here, "corpus");
const groundTruthPath = path.join(here, "ground-truth.json");
const resultsMdPath = path.join(here, "results.md");
const resultsJsonPath = path.join(here, "results.json");

const runModel = process.argv.includes("--run");
const effort = process.argv.includes("--effort")
  ? process.argv[process.argv.indexOf("--effort") + 1]
  : "low";

const CHUNK_CONFIGS = [
  { chunkSize: 1000, overlap: 100, ks: [3, 5, 10] },
  { chunkSize: 2000, overlap: 200, ks: [3, 5, 10] },
  { chunkSize: 4000, overlap: 400, ks: [3, 5, 10] },
];

function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\u00ad/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function validateGroundTruth(corpus, groundTruth) {
  const byName = new Map(corpus.documents.map((doc) => [doc.name, doc]));
  const problems = [];
  for (const item of groundTruth.items) {
    for (const side of item.sides) {
      const doc = byName.get(side.doc);
      if (!doc || !doc.text) {
        problems.push(`${item.id}: document not found: ${side.doc}`);
        continue;
      }
      if (!normalize(doc.text).includes(normalize(side.quote))) {
        problems.push(
          `${item.id}: quote not found verbatim in ${side.doc}: "${side.quote.slice(0, 60)}..."`,
        );
      }
    }
  }
  return problems;
}

function retrievalAnalysis(corpus, groundTruth) {
  return CHUNK_CONFIGS.map(({ chunkSize, overlap, ks }) => {
    const chunks = chunkCorpus(corpus, { size: chunkSize, overlap });
    const index = buildBm25(chunks);
    const hits = Object.fromEntries(ks.map((k) => [k, { forward: 0, either: 0 }]));

    for (const item of groundTruth.items) {
      const [sideA, sideB] = item.sides;
      for (const k of ks) {
        const topA = search(index, sideA.quote, k).map((i) => chunks[i]);
        const topB = search(index, sideB.quote, k).map((i) => chunks[i]);
        const forward = topA.some((chunk) => quoteInText(chunk.text, sideB.quote));
        const backward = topB.some((chunk) => quoteInText(chunk.text, sideA.quote));
        if (forward) hits[k].forward++;
        if (forward || backward) hits[k].either++;
      }
    }

    return {
      chunkSize,
      overlap,
      chunks: chunks.length,
      ks: ks.map((k) => ({
        k,
        forward: hits[k].forward,
        either: hits[k].either,
        total: groundTruth.items.length,
      })),
    };
  });
}

function findingMatchesSide(finding, side) {
  return finding.evidence.some(
    (evidence) =>
      quoteInText(side.quote, evidence.quote) || quoteInText(evidence.quote, side.quote),
  );
}

function matchFindings(findings, groundTruth) {
  const perItem = groundTruth.items.map((item) => {
    const [sideA, sideB] = item.sides;
    let full = null;
    const sides = { A: [], B: [] };
    for (const finding of findings) {
      const matchA = findingMatchesSide(finding, sideA);
      const matchB = findingMatchesSide(finding, sideB);
      if (matchA) sides.A.push(finding.id);
      if (matchB) sides.B.push(finding.id);
      if (matchA && matchB && !full) full = finding.id;
    }
    return {
      id: item.id,
      topic: item.topic,
      found: Boolean(full),
      finding: full,
      split: !full && sides.A.length > 0 && sides.B.length > 0,
      sides,
    };
  });

  const matchedIds = new Set();
  for (const entry of perItem) {
    if (entry.finding) matchedIds.add(entry.finding);
    for (const id of [...entry.sides.A, ...entry.sides.B]) matchedIds.add(id);
  }
  const extras = findings
    .filter((finding) => !matchedIds.has(finding.id))
    .map((finding) => ({
      id: finding.id,
      title: finding.title,
      severity: finding.severity,
    }));

  return { perItem, extras };
}

async function main() {
  loadDotEnv();
  const groundTruth = JSON.parse(await readFile(groundTruthPath, "utf8"));
  const corpus = await loadCorpus(corpusDir, { pdfText: false });

  const problems = validateGroundTruth(corpus, groundTruth);
  if (problems.length) {
    console.error("Ground truth validation failed:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }

  const tokens = Math.round(
    corpus.documents.reduce((sum, doc) => sum + (doc.text?.length || 0), 0) / 4,
  );
  const retrieval = retrievalAnalysis(corpus, groundTruth);

  const result = {
    generatedAt: new Date().toISOString(),
    corpus: {
      documents: corpus.documents.length,
      estimatedTokens: tokens,
    },
    retrieval,
    model: null,
  };

  if (runModel) {
    console.log(
      `Running Crosscheck on the eval corpus (effort: ${effort}, no verification pass)...`,
    );
    let lastTick = 0;
    const started = Date.now();
    const audit = await runAudit({
      corpus,
      effort,
      maxTokens: defaultMaxTokens(effort),
      verify: false,
      stream: true,
      onProgress: ({ contentChars, reasoningChars }) => {
        const now = Date.now();
        if (now - lastTick < 2000) return;
        lastTick = now;
        process.stderr.write(
          `\r  ${Math.round((now - started) / 1000)}s · reasoning ${reasoningChars} · answer ${contentChars} chars`,
        );
      },
      signal: AbortSignal.timeout(11 * 60 * 1000),
    });
    process.stderr.write("\n");
    const matching = matchFindings(audit.findings, groundTruth);
    const found = matching.perItem.filter((item) => item.found).length;
    const split = matching.perItem.filter((item) => item.split).length;
    result.model = {
      effort,
      findings: audit.findings.length,
      found,
      split,
      recall: found / groundTruth.items.length,
      usage: audit.usage,
      perItem: matching.perItem,
      extras: matching.extras,
    };
  }

  await writeFile(resultsJsonPath, JSON.stringify(result, null, 2));

  const lines = [];
  lines.push("# Crosscheck evaluation");
  lines.push("");
  lines.push(
    `- Corpus: ${corpus.documents.length} documents, ~${tokens.toLocaleString("en-US")} tokens`,
  );
  lines.push(`- Ground-truth contradictions: ${groundTruth.items.length}`);
  lines.push("- Baseline: BM25 chunk retrieval (the retrieval step of a classic RAG pipeline)");
  lines.push("");
  lines.push("## Retrieval baseline");
  lines.push("");
  lines.push(
    "For each planted contradiction, can a chunk-retrieval pipeline surface the *other side*? `one-side` queries with side A and looks for side B; `either` also tries the reverse query.",
  );
  lines.push("");
  lines.push("| chunk size | chunks | k | one-side | either-direction |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const config of retrieval) {
    for (const entry of config.ks) {
      lines.push(
        `| ${config.chunkSize} chars | ${config.chunks} | ${entry.k} | ${entry.forward}/${entry.total} | ${entry.either}/${entry.total} |`,
      );
    }
  }
  lines.push("");
  if (result.model) {
    lines.push("## Crosscheck (whole corpus in one request)");
    lines.push("");
    lines.push(
      `- Recall: **${result.model.found}/${groundTruth.items.length}** (${(result.model.recall * 100).toFixed(0)}%)${result.model.split ? `, plus ${result.model.split} split across findings` : ""}`,
    );
    lines.push(
      `- Findings returned: ${result.model.findings} (${result.model.extras.length} unmatched extras)`,
    );
    lines.push(`- Effort: ${result.model.effort}`);
    lines.push("");
    lines.push("| id | topic | found | finding |");
    lines.push("| --- | --- | --- | --- |");
    for (const item of result.model.perItem) {
      lines.push(
        `| ${item.id} | ${item.topic} | ${item.found ? "yes" : item.split ? "split" : "no"} | ${item.finding || "-"} |`,
      );
    }
  } else {
    lines.push("_Model run skipped. Use `node eval/run-eval.js --run` to include it._");
  }
  lines.push("");
  await writeFile(resultsMdPath, lines.join("\n"));
  console.log(lines.join("\n"));
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
