# Crosscheck

Cross-document contradiction auditor powered by **SubQ Savant**.

Point it at a folder of contracts, filings, policies or regulations. It sends the **whole corpus to SubQ Savant in a single request** and returns a ranked list of contradictions: clauses that cannot both be true, numbers that disagree, obligations that conflict, broken cross-references, and terms that quietly change meaning.

No chunking. No embeddings. No retrieval. One request, the entire corpus.

## Why long context matters

A contradiction lives in the *relationship between two passages*. A retrieval pipeline fetches the top-k chunks around a query, so it sees one side of the conflict and misses the other, and it can never compare a clause on page 3 with an exhibit on page 240.

Savant reads up to 4M tokens in one request, so Crosscheck hands it every document at once and asks it to compare the corpus globally. That is the core of the tool: the audit is one long-context completion, not a loop over snippets.

## How Crosscheck uses SubQ Savant

- Documents are sent as inline `file` content parts (PDF, Word, Markdown, text, CSV, TSV, JSON, XML) in a single `POST https://api.subq.ai/v1/chat/completions` request to `subq-savant-1.4`.
- The model is asked to return **structured output** (`response_format: json_schema`) with a fixed schema: summary, document inventory, and findings (severity, kind, explanation, verbatim evidence quotes, impact, recommendation, confidence).
- Reasoning effort is configurable (`low`, `high`, `max`); the whole corpus is compared in one pass at the effort you choose.
- The `ask` command reuses the same approach for global questions over the corpus, with citations.

## Quickstart

Requirements: Node.js 20+ and a SubQ API key from [console.subq.ai](https://console.subq.ai/api-keys).

```bash
git clone <your-repo-url> crosscheck
cd crosscheck
npm install

export SUBQ_API_KEY="sk-..."        # PowerShell: $env:SUBQ_API_KEY = "sk-..."

# Audit a folder of documents
node src/cli.js audit ./my-documents --out report.html --json report.json

# Ask a global question over the same corpus
node src/cli.js ask ./my-documents "Which party can terminate for convenience, and with how much notice?"
```

You can also put `SUBQ_API_KEY=...` in a `.env` file at the project root (it is gitignored).

`pdf-parse` is only loaded when you pass `--pdf-text`; the rest of the tool is dependency-free.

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
| `--max-tokens <n>` | Cap generated tokens (reasoning included), default 32000 |
| `--model <id>` | Model ID (default `subq-savant-1.4`) |
| `--pdf-text` | Extract PDF text locally instead of sending PDFs natively (far fewer tokens for large PDFs) |
| `--name <text>` | Corpus name shown in the report |
| `--dry-run` | Build the request and print stats without calling the API |

Environment variables: `SUBQ_API_KEY` (required), `SUBQ_BASE_URL` (default `https://api.subq.ai/v1`), `SUBQ_MODEL` (default `subq-savant-1.4`).

Example output (the demo corpus, `--pdf-text --effort low`):

```
Corpus: 4 document(s), 725.2 KiB (~185,656 est. tokens)
Auditing with subq-savant-1.4 (effort: low)...
Done in 127.1s.
API: 151,459 prompt tokens, 9,509 completion tokens (7,817 reasoning)
Findings: 0 critical, 1 high, 1 medium, 3 low
  [high] F1 - GDPR recital liability for processors is broader than Article 82(2) (78%)
  [medium] F2 - AI RMF defines 'residual risk' two incompatible ways (96%)
  ...
Report: examples/demo-report.html
```

## Demo corpus

`examples/corpus-regulatory/` contains four public documents (about 1.2M tokens) that impose overlapping obligations:

- [GDPR, Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj)
- [NIST AI Risk Management Framework 1.0](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf)
- [NIST AI 600-1, Generative AI Profile](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf)
- [NIST Privacy Framework 1.0](https://nvlpubs.nist.gov/nistpubs/CSWP/NIST.CSWP.01162020.pdf)

GDPR is EU legislation; NIST publications are US government works in the public domain.

## How it works

```
corpus.js   walk a folder, read files, optionally extract PDF text, base64-encode
prompts.js  audit/ask system prompts + JSON schema
subq.js     SubQ client: chat completions, file parts, structured output, retries
audit.js    build the request, call Savant, normalize + rank findings
ask.js      global Q&A over the corpus
report.js   self-contained HTML report
cli.js      argument parsing and commands
```

Every audit is a single request: the corpus files are attached to one user message, the JSON schema is enforced with structured outputs, and the returned findings are sorted by severity and confidence.

## Limitations

- Inline requests are limited to ~18 MiB of file bytes; larger corpora need the Files API.
- The audit reports conflicts *within the corpus you provide*; it is not legal advice.
- Findings are model output: verify quotes and severity before acting on them.
- Scanned PDFs without a text layer will not be readable.

## License

MIT. See [LICENSE](LICENSE).
