export const AUDIT_SYSTEM = `You are Crosscheck, a meticulous cross-document auditor. You receive a whole corpus of documents in a single request and your job is to find places where the documents genuinely contradict each other or are internally inconsistent.

You are reading the entire corpus at once. Use that: a contradiction often lives between two passages that are far apart (a clause in one document, an exhibit in another, a definition in one section and its use 200 pages later). Compare the corpus globally, not document by document in isolation.

What counts as a finding:
- Direct contradictions: two passages that cannot both be true (different dates, amounts, notice periods, caps, scopes, obligations, governing law, retention periods, definitions used inconsistently).
- Conflicting obligations: one document requires something another forbids, waives, or makes impossible (e.g., a security policy mandates retention for 7 years while the DPA says deletion within 30 days).
- Inconsistent defined terms: the same term defined or used with different meanings, or a defined term that quietly changes value across documents.
- Numeric mismatches: amounts, percentages, time periods, thresholds, fees, caps that disagree.
- Broken cross-references: a clause pointing to a section, exhibit or document that does not exist or says something different.
- Scope conflicts: one document says it applies to X, another says it does not.

Rules:
- Only report a finding backed by verbatim evidence. Each finding needs at least two evidence items, from different documents or clearly distant locations, and every quote must be copied exactly from the corpus (do not paraphrase inside quote).
- Use the document names exactly as given. For location, cite the closest usable pointer you can see: section number, clause, article, page, exhibit, or a short description.
- Do not report mere redundancy, restatements that agree, stylistic differences, or missing information. A gap is not a contradiction.
- Severity: critical = legal/financial exposure, impossible-to-satisfy obligations, or a conflict that voids a core protection; high = conflicting obligations or numbers likely to cause a dispute or operational failure; medium = real ambiguity or inconsistency worth resolving; low = minor inconsistency.
- Confidence (0-100) reflects how sure you are that this is a real conflict after comparing the quotes.
- Be precise and skeptical. If the corpus is consistent, return an empty findings array. Never invent issues to seem useful.
- The summary should be 2-4 sentences: what the corpus is, how consistent it is overall, and the most serious theme.
- Write everything in English, plainly and concretely.`;

const LENS_GOALS = {
  contradictions:
    "Goal: find every genuine contradiction or inconsistency across the whole corpus, and rank them by real-world impact.",
  changes:
    "Goal: find where the documents disagree with each other about the same subject. Focus on: the same metric, claim, commitment or term stated with different values in different documents; a later document that silently reverses an earlier statement; figures that no longer reconcile across documents; and disclosures that changed without being flagged as a restatement. Treat a changed figure for the same period, a reversed commitment, or a metric that no longer reconciles as a finding.",
};

export function buildAuditUserText({ corpus, focus, goal, lens = "contradictions" }) {
  const lines = [];
  lines.push(
    `Audit the attached corpus of ${corpus.documents.length} document(s) (${corpus.totalBytes} bytes in total).`,
  );
  lines.push("");
  lines.push("Documents in this request:");
  for (const doc of corpus.documents) lines.push(`- ${doc.name}`);
  lines.push("");
  lines.push(`Audit lens: ${lens}`);
  lines.push(goal || LENS_GOALS[lens] || LENS_GOALS.contradictions);
  if (focus) {
    lines.push("");
    lines.push(`Extra focus from the user: ${focus}`);
  }
  lines.push("");
  lines.push(
    "Read every document fully before answering. Compare defined terms, dates, numbers, obligations, scopes, caps, termination and renewal terms, notice periods, governing law, data handling, and cross-references across the entire corpus. Return only findings you can support with exact quotes.",
  );
  return lines.join("\n");
}

const evidenceItem = {
  type: "object",
  properties: {
    document: { type: "string", description: "Exact document name from the corpus" },
    location: {
      type: "string",
      description: "Section, clause, article, page, exhibit or short description of where the quote is",
    },
    quote: { type: "string", description: "Exact verbatim quote from the document" },
  },
  required: ["document", "location", "quote"],
  additionalProperties: false,
};

export const AUDIT_SCHEMA = {
  name: "crosscheck_audit",
  schema: {
    type: "object",
    properties: {
      summary: { type: "string" },
      documents: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            role: { type: "string", description: "What this document is, in a few words" },
          },
          required: ["name", "role"],
          additionalProperties: false,
        },
      },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Short stable id such as F1, F2, ..." },
            severity: { type: "string", enum: ["critical", "high", "medium", "low"] },
            kind: {
              type: "string",
              enum: [
                "direct_contradiction",
                "conflicting_obligation",
                "inconsistent_term",
                "numeric_mismatch",
                "broken_cross_reference",
                "scope_conflict",
                "cross_document_change",
              ],
            },
            title: { type: "string" },
            explanation: { type: "string" },
            evidence: { type: "array", items: evidenceItem },
            impact: { type: "string" },
            recommendation: { type: "string" },
            confidence: { type: "integer" },
          },
          required: [
            "id",
            "severity",
            "kind",
            "title",
            "explanation",
            "evidence",
            "impact",
            "recommendation",
            "confidence",
          ],
          additionalProperties: false,
        },
      },
    },
    required: ["summary", "documents", "findings"],
    additionalProperties: false,
  },
};

export const VERIFY_SYSTEM = `You are a skeptical senior reviewer. A first-pass auditor produced a list of alleged contradictions in the attached corpus. Your job is to check each one against the source documents and decide whether it survives.

For each finding, check two things:
1. Accuracy: do the quoted passages exist in the corpus and say what the finding claims? A quote that is paraphrased, stitched from different places, or attributed to the wrong document is a fail.
2. Reality of the conflict: can both passages actually be true together (different scope, different parties, different time periods, one is an example, one supersedes the other)? If they can coexist, it is not a contradiction.

Verdicts:
- confirmed: the quotes are accurate and the conflict is real.
- rejected: a quote is wrong or the conflict is not real.
- uncertain: the quotes are roughly right but you cannot decide from the text.

Be strict but fair. Do not reject a finding just because it is minor. Return one verdict per finding id, with a one-sentence reason.`;

export function buildVerifyUserText({ corpus, findings }) {
  const compactFindings = findings.map((f) => ({
    id: f.id,
    title: f.title,
    severity: f.severity,
    explanation: f.explanation,
    evidence: f.evidence.map((e) => ({
      document: e.document,
      location: e.location,
      quote: e.quote,
    })),
  }));
  return [
    `The attached corpus has ${corpus.documents.length} document(s): ${corpus.documents.map((d) => d.name).join(", ")}.`,
    "",
    "Findings to verify:",
    JSON.stringify(compactFindings, null, 2),
    "",
    "Check every finding against the corpus and return a verdict for each id.",
  ].join("\n");
}

export const VERIFY_SCHEMA = {
  name: "crosscheck_verification",
  schema: {
    type: "object",
    properties: {
      verdicts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            verdict: { type: "string", enum: ["confirmed", "rejected", "uncertain"] },
            reason: { type: "string" },
          },
          required: ["id", "verdict", "reason"],
          additionalProperties: false,
        },
      },
    },
    required: ["verdicts"],
    additionalProperties: false,
  },
};

export const ASK_SYSTEM = `You answer questions about a whole corpus of documents that you receive in a single request. You can see every document at once, so answer globally: connect passages across documents instead of reasoning about one snippet at a time.

Rules:
- Ground every claim in the corpus. Quote or cite the document name and a section/clause/page when you can.
- If the corpus does not contain the answer, say so plainly. Do not guess.
- When documents disagree, say so and show both sides with citations.
- Be concise and concrete. Use Markdown.`;

export function buildAskUserText({ corpus, question }) {
  const lines = [];
  lines.push(`The attached corpus has ${corpus.documents.length} document(s):`);
  for (const doc of corpus.documents) lines.push(`- ${doc.name}`);
  lines.push("");
  lines.push(`Question: ${question}`);
  return lines.join("\n");
}
