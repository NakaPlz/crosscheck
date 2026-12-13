#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { loadDotEnv } from "./env.js";
import { estimateTokens, formatBytes, loadCorpus } from "./corpus.js";
import { prepareAudit, runAudit } from "./audit.js";
import { prepareAsk, runAsk } from "./ask.js";
import { renderHtmlReport } from "./report.js";
import { getConfig, defaultMaxTokens } from "./subq.js";

const HELP = `Crosscheck - cross-document contradiction auditor powered by SubQ Savant.

Usage:
  crosscheck audit <corpus-dir> [options]
  crosscheck ask <corpus-dir> <question...> [options]

Options:
  --out <file>       Where to write the HTML report (audit) or Markdown answer (ask)
  --json <file>      Also write the raw audit result as JSON
  --effort <level>   Reasoning effort: low | high | max (default: high)
  --focus <text>     Extra focus for the audit (e.g. "payment terms and liability caps")
  --goal <text>      Replace the default audit goal
  --lens <name>      Audit lens: contradictions (default) or changes
                     (changes targets silent reversals and unreconciled figures)
  --max-tokens <n>   Cap generated tokens (reasoning included). Default scales with
                     effort: low 32000, high 100000, max 160000
  --model <id>       Model ID (default: subq-savant-1.4)
  --timeout <secs>   Abort the request if it runs longer than this
  --pdf-text         Extract text from PDFs locally instead of sending them natively
                     (far fewer tokens for large PDFs)
  --no-verify        Skip the second verification pass over the findings
  --dry-run          Build the request and show corpus stats without calling the API
  -h, --help         Show this help

Environment:
  SUBQ_API_KEY       Required. Get one at https://console.subq.ai/api-keys
  SUBQ_BASE_URL      Optional. Defaults to https://api.subq.ai/v1
  SUBQ_MODEL         Optional. Defaults to subq-savant-1.4

Examples:
  crosscheck audit ./contracts --out report.html --json report.json
  crosscheck audit ./contracts --effort max --focus "data retention and liability"
  crosscheck ask ./contracts "Which party can terminate for convenience, and with how much notice?"
`;

const VALUE_FLAGS = new Set([
  "out",
  "json",
  "effort",
  "focus",
  "goal",
  "max-tokens",
  "model",
  "name",
  "timeout",
  "lens",
]);

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=", 2);
      if (VALUE_FLAGS.has(name)) {
        const value = inline !== undefined ? inline : argv[++i];
        if (value === undefined) throw new Error(`Missing value for --${name}`);
        flags[name] = value;
      } else {
        flags[name] = true;
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function printCorpusStats(corpus) {
  console.log(
    `Corpus: ${corpus.documents.length} document(s), ${formatBytes(corpus.totalBytes)} (~${estimateTokens(corpus.totalBytes).toLocaleString("en-US")} est. tokens)`,
  );
  for (const doc of corpus.documents) {
    console.log(`  - ${doc.name} (${formatBytes(doc.bytes)})`);
  }
  if (corpus.skipped.length) {
    console.log(`Skipped unsupported files: ${corpus.skipped.join(", ")}`);
  }
}

function printUsage(usage) {
  if (!usage || !usage.prompt_tokens) return;
  const reasoning = usage.completion_tokens_details?.reasoning_tokens;
  console.log(
    `API: ${usage.prompt_tokens.toLocaleString("en-US")} prompt tokens, ${(usage.completion_tokens || 0).toLocaleString("en-US")} completion tokens${reasoning ? ` (${reasoning.toLocaleString("en-US")} reasoning)` : ""}`,
  );
}

function startTicker() {
  const started = Date.now();
  let detail = "";
  const timer = setInterval(() => {
    process.stderr.write(`\r  ${Math.round((Date.now() - started) / 1000)}s${detail}`);
  }, 1000);
  return {
    onProgress: (progress) => {
      detail = ` · reasoning ${progress.reasoningChars} chars · answer ${progress.contentChars} chars`;
    },
    onStage: (stage) => {
      detail = "";
      process.stderr.write(`\r${" ".repeat(72)}\r  ${stage}\n`);
    },
    stop: () => {
      clearInterval(timer);
      process.stderr.write(`\r${" ".repeat(72)}\r`);
    },
  };
}

async function commandAudit(args) {
  const { flags, positional } = parseArgs(args);
  const dir = positional[0];
  if (!dir) throw new Error("Missing corpus directory. Try: crosscheck audit <corpus-dir>");

  const config = getConfig();
  const model = flags.model || config.model;
  const effort = flags.effort || 'high';
  const signal = flags.timeout ? AbortSignal.timeout(Number(flags.timeout) * 1000) : undefined;
  const maxTokens = flags["max-tokens"] ? Number(flags["max-tokens"]) : defaultMaxTokens(effort);

  const corpus = await loadCorpus(dir, { pdfText: Boolean(flags["pdf-text"]) });
  printCorpusStats(corpus);

  if (flags["dry-run"]) {
    const request = prepareAudit({
      corpus,
      focus: flags.focus,
      goal: flags.goal,
      effort,
      maxTokens,
    });
    const size = Buffer.byteLength(JSON.stringify(request));
    console.log(`Dry run: request payload would be ${formatBytes(size)}. No API call made.`);
    return;
  }

  console.log(`Auditing with ${model} (effort: ${effort})...`);
  const started = Date.now();
  const ticker = startTicker();
  let audit;
  try {
    audit = await runAudit({
      corpus,
      focus: flags.focus,
      goal: flags.goal,
      lens: flags.lens,
      effort,
      maxTokens,
      signal,
      stream: true,
      onProgress: ticker.onProgress,
      onStage: ticker.onStage,
      verify: !flags["no-verify"],
    });
  } finally {
    ticker.stop();
  }
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);

  console.log(`Done in ${elapsed}s.`);
  printUsage(audit.usage);
  if (audit.rejected) {
    console.log(`Verification pass rejected ${audit.rejected} finding(s).`);
  }
  console.log("");
  console.log(`Summary: ${audit.summary}`);
  console.log("");

  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const finding of audit.findings) counts[finding.severity]++;
  console.log(
    `Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low`,
  );
  for (const finding of audit.findings) {
    console.log(`  [${finding.severity}] ${finding.id} - ${finding.title} (${finding.confidence}%)`);
  }

  const outFile = flags.out || "crosscheck-report.html";
  const corpusName = flags.name || path.basename(path.resolve(dir));
  const html = renderHtmlReport({
    corpus,
    audit,
    meta: {
      corpusName,
      model,
      effort,
      date: new Date().toISOString().slice(0, 10),
    },
  });
  await writeFile(outFile, html, "utf8");
  console.log(`Report: ${outFile}`);

  if (flags.json) {
    const payload = {
      meta: {
        corpus: corpusName,
        model,
        effort,
        generatedAt: new Date().toISOString(),
        documents: audit.documents,
        usage: audit.usage,
      },
      summary: audit.summary,
      findings: audit.findings,
    };
    await writeFile(flags.json, JSON.stringify(payload, null, 2), "utf8");
    console.log(`JSON: ${flags.json}`);
  }
}

async function commandAsk(args) {
  const { flags, positional } = parseArgs(args);
  const dir = positional[0];
  const question = positional.slice(1).join(" ");
  if (!dir || !question) {
    throw new Error('Usage: crosscheck ask <corpus-dir> "<question>"');
  }

  const config = getConfig();
  const effort = flags.effort || 'high';
  const signal = flags.timeout ? AbortSignal.timeout(Number(flags.timeout) * 1000) : undefined;
  const maxTokens = flags["max-tokens"] ? Number(flags["max-tokens"]) : defaultMaxTokens(effort);

  const corpus = await loadCorpus(dir, { pdfText: Boolean(flags["pdf-text"]) });
  printCorpusStats(corpus);

  if (flags["dry-run"]) {
    const request = prepareAsk({ corpus, question, effort, maxTokens });
    const size = Buffer.byteLength(JSON.stringify(request));
    console.log(`Dry run: request payload would be ${formatBytes(size)}. No API call made.`);
    return;
  }

  console.log(`Asking ${flags.model || config.model} (effort: ${effort})...`);
  const ticker = startTicker();
  let result;
  try {
    result = await runAsk({
      corpus,
      question,
      effort,
      maxTokens,
      signal,
      stream: true,
      onProgress: ticker.onProgress,
    });
  } finally {
    ticker.stop();
  }
  printUsage(result.usage);
  console.log("");
  console.log(result.answer);

  if (flags.out) {
    await writeFile(flags.out, result.answer, "utf8");
    console.log(`\nAnswer written to ${flags.out}`);
  }
}

async function main() {
  loadDotEnv();
  const [, , command, ...args] = process.argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }
  if (command === "audit") return commandAudit(args);
  if (command === "ask") return commandAsk(args);
  throw new Error(`Unknown command "${command}". Run "crosscheck --help".`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
