# Crosscheck

Cross-document contradiction auditor powered by **SubQ Savant**.

Point it at a folder of contracts, filings, policies or regulations. It sends the **whole corpus to SubQ Savant in a single request** and returns a ranked list of contradictions: clauses that cannot both be true, numbers that disagree, obligations that conflict, broken cross-references, and terms that quietly change meaning.

No chunking. No embeddings. No retrieval. One request, the entire corpus.

## Why long context matters

A contradiction lives in the *relationship between two passages*. A retrieval pipeline fetches the top-k chunks around a query, so it sees one side of the conflict and misses the other, and it can never compare a clause on page 3 with an exhibit on page 240.

Savant reads up to 4M tokens in one request, so Crosscheck hands it every document at once and asks it to compare the corpus globally. That is the core of the tool: the audit is one long-context completion, not a loop over snippets.

Scale demo: ten SEC 10-K filings were audited in a single request of **1,437,287 prompt tokens** - more than the entire context window of any other frontier model - and the audit still returned precise cross-filing inconsistencies (see below).

## Features

- **One-request audit** over a whole folder (PDF, Word, Markdown, text, CSV, TSV, JSON, XML).
- **Structured findings** with verbatim evidence quotes, severity, impact and recommendation.
- **Local quote verification**: every evidence quote is checked against the corpus text and labeled `verified`, `relaxed`, `partial` or `unverified`.
- **Second-pass verification**: a skeptical reviewer pass re-checks each finding against the sources and drops the ones that do not survive (`--no-verify` to skip).
- **Streaming progress** while the model reasons.
- **Self-contained HTML report** plus JSON output.
- **Global Q&A**: `ask` answers questions over the same corpus with citations.
- **Local web UI**: drag a corpus path in, watch the audit, open the report.
- **Evaluation harness** with a planted-contradiction corpus and a chunk-retrieval baseline.

## How Crosscheck uses SubQ Savant

- Documents are sent as inline `file` content parts in a single `POST https://api.subq.ai/v1/chat/completions` request to `subq-savant-1.4`.
- The model returns **structured output** (`response_format: json_schema`) with a fixed schema: summary, document inventory, and findings (severity, kind, explanation, verbatim evidence, impact, recommendation, confidence).
- When verification is enabled, a **second request** carries the same corpus plus the findings: the model acts as a skeptical reviewer and returns a verdict (`confirmed`, `rejected`, `uncertain`) per finding.
- Responses are consumed as a stream so long runs show live progress, and reasoning effort is configurable (`low`, `high`, `max`).

## Quickstart

Requirements: Node.js 20+ and a SubQ API key from [console.subq.ai](https://console.subq.ai/api-keys).

```bash
git clone https://github.com/NakaPlz/crosscheck crosscheck
cd crosscheck
npm install

export SUBQ_API_KEY="sk-..."        # PowerShell: $env:SUBQ_API_KEY = "sk-..."

# Audit a folder of documents
node src/cli.js audit ./my-documents --out report.html --json report.json

# Ask a global question over the same corpus
node src/cli.js ask ./my-documents "Which party can terminate for convenience, and with how much notice?"
```

You can also put `SUBQ_API_KEY=...` in a `.env` file at the project root (it is gitignored).

`pdf-parse` is only loaded when needed; everything else is dependency-free Node.

## Usage

```
crosscheck audit <corpus-dir> [options]
crosscheck ask <corpus-dir> <question...> [options]
```

| Option | Description |
| --- | --- |
| `--out <file>` | HTML report (audit) or Markdown answer (ask) |
| `--json <file>` | Raw audit result as JSON |
| `--effort <level>` | `low`, `high` (default) or `max` reasoning effort |
| `--focus <text>` | Extra focus, e.g. `"data retention and liability caps"` |
| `--goal <text>` | Replace the default audit goal |
| `--lens <name>` | `contradictions` (default) or `changes` (silent reversals, unreconciled figures across documents) |
| `--max-tokens <n>` | Cap generated tokens (reasoning included). Default scales with effort: `low` 32000, `high` 100000, `max` 160000 |
| `--model <id>` | Model ID (default `subq-savant-1.4`) |
| `--timeout <secs>` | Abort the request if it runs longer than this |
| `--pdf-text` | Extract PDF text locally instead of sending PDFs natively (far fewer tokens for large PDFs) |
| `--no-verify` | Skip the second verification pass |
| `--name <text>` | Corpus name shown in the report |
| `--dry-run` | Build the request and print stats without calling the API |

Environment variables: `SUBQ_API_KEY` (required), `SUBQ_BASE_URL` (default `https://api.subq.ai/v1`), `SUBQ_MODEL` (default `subq-savant-1.4`).

Example output (the demo corpus, `--pdf-text --effort low`):

```
Corpus: 4 document(s), 725.2 KiB (~185,656 est. tokens)
Auditing with subq-savant-1.4 (effort: low)...
  Verifying findings with a second pass...
Done in 195.7s.
API: 151,459 prompt tokens, 13,326 completion tokens (12,185 reasoning)
Findings: 0 critical, 0 high, 1 medium, 1 low
  [medium] F1 - "Residual risk" defined two different ways in the AI RMF (90%)
  [low] F2 - Recital 171's two-year transition period is a day short of the 25 May 2018 application date (60%)
Report: examples/demo-report.html
```

## Web UI

```bash
npm run ui
```

Then open http://127.0.0.1:3210. You can drag & drop files (or pick them), or load a folder from disk and inspect the files it contains, then choose effort/lens and run. Uploaded files are kept under `.cache/uploads/`, reports under `./reports/`.

## Evaluation

`eval/` contains a synthetic enterprise deal room (10 documents: MSA, Order Form, DPA, SLA, Security Overview, NDA, SOW, exhibits, pricing schedule, support policy) with **15 planted contradictions** and a ground truth file. Ground-truth quotes are validated verbatim against the corpus on every run.

```bash
npm run eval               # retrieval baseline only (no API calls)
npm run eval -- --run      # adds the Crosscheck audit run
```

Results (`eval/results.md`):

| Method | Both sides surfaced |
| --- | --- |
| Crosscheck, whole corpus in one request | **13/15 (87%)** recall, 15 findings, 0 unmatched extras |
| BM25 chunk retrieval, k=5, one-sided query | 10/15 |
| BM25 chunk retrieval, k=3, one-sided query | 9/15 |
| BM25 chunk retrieval, k=5, queries from both sides | 15/15* |

\* The both-sides variant assumes you already know one side of each conflict to build the query - which is exactly what you do not know when looking for unknown contradictions. The one-sided column is the fair retrieval comparison.

Caveats: one run, effort `low`, small corpus (~9k tokens). Recall was measured on first-pass findings (no verification pass) so it is not inflated by the reviewer stage.

## Demo corpora

**Scale demo - `examples/corpus-sec/`** (10 documents, ~1.57M estimated tokens). Ten 10-K annual reports from JPMorgan Chase, Microsoft, Pfizer and Walmart, fetched from SEC EDGAR by `scripts/build-sec-corpus.mjs` and converted to text. Real run:

```
Corpus: 10 document(s), 6.0 MiB (~1,574,884 est. tokens)
Auditing with subq-savant-1.4 (effort: low)...
Done in 420.4s.
API: 1,437,287 prompt tokens, 26,915 completion tokens (24,645 reasoning)
Verification pass rejected 2 finding(s).
Findings: 0 critical, 1 high, 2 medium, 0 low
  [high] F-001 - Pfizer's Eliquis U.S. patent-expiry row conflicts with its own footnote and prior filing (95%)
  [medium] F-002 - Seagen's 2023 stub-period revenue is $120 million in one Pfizer 10-K and $132 million in the next (85%)
  [medium] F-005 - Walmart's equity statement 'Consolidated net income' line does not equal consolidated net income (80%)
Report: examples/sec-report.html
```

SEC filings are US government records and are public.

**Regulatory demo - `examples/corpus-regulatory/`** contains four public documents (4.7 MiB of PDFs, about 186k tokens once text is extracted) that impose overlapping obligations:

- [GDPR, Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj)
- [NIST AI Risk Management Framework 1.0](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf)
- [NIST AI 600-1, Generative AI Profile](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf)
- [NIST Privacy Framework 1.0](https://nvlpubs.nist.gov/nistpubs/CSWP/NIST.CSWP.01162020.pdf)

GDPR is EU legislation; NIST publications are US government works in the public domain.

## How it works

```
src/corpus.js   walk a folder, read files, optionally extract PDF text, keep text for verification
src/prompts.js  audit, verification and ask prompts + JSON schemas
src/subq.js     SubQ client: chat completions, file parts, structured output, streaming, retries
src/audit.js    audit request, second-pass verification, normalize + rank findings
src/verify.js   local quote verification against the corpus text
src/ask.js      global Q&A over the corpus
src/report.js   self-contained HTML report
src/cli.js      argument parsing and commands
src/server.js   local web UI (no framework)
eval/           planted-contradiction corpus, ground truth, BM25 baseline, runner
```

Flow for `audit`:

1. Load the corpus, base64-encode files, keep extracted text for verification.
2. One chat completion: corpus + audit instructions + JSON schema.
3. Normalize findings, verify every quote locally against the corpus.
4. Unless `--no-verify`: a second chat completion re-checks each finding; rejected ones are dropped.
5. Render the HTML report and optionally the JSON payload.

## Limitations

- Inline requests are limited to ~18 MiB of file bytes; larger corpora need the Files API.
- Very large PDFs sent natively can exhaust the context budget; prefer `--pdf-text` for big corpora.
- The audit reports conflicts *within the corpus you provide*; it is not legal advice.
- Findings are model output: the report labels verified quotes, but severity and interpretation still deserve human review.
- Scanned PDFs without a text layer will not be readable.
- Long audits at `high`/`max` effort can take several minutes; Savant reasons before answering.

## License

MIT. See [LICENSE](LICENSE).
