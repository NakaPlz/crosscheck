import { chat, parseJsonContent } from "./subq.js";
import { documentToPart } from "./corpus.js";
import {
  AUDIT_SCHEMA,
  AUDIT_SYSTEM,
  VERIFY_SCHEMA,
  VERIFY_SYSTEM,
  buildAuditUserText,
  buildVerifyUserText,
} from "./prompts.js";
import { verifyFindings } from "./verify.js";

const SEVERITY_ORDER = ["critical", "high", "medium", "low"];

export function prepareAudit({ corpus, focus, goal, effort = "high", maxTokens, lens }) {
  const parts = [
    { type: "text", text: buildAuditUserText({ corpus, focus, goal, lens }) },
    ...corpus.documents.map(documentToPart),
  ];
  return { system: AUDIT_SYSTEM, parts, schema: AUDIT_SCHEMA, effort, maxTokens };
}

export function prepareVerification({ corpus, findings, effort = "high", maxTokens }) {
  const parts = [
    { type: "text", text: buildVerifyUserText({ corpus, findings }) },
    ...corpus.documents.map(documentToPart),
  ];
  return { system: VERIFY_SYSTEM, parts, schema: VERIFY_SCHEMA, effort, maxTokens };
}

function normalizeFinding(finding, index) {
  const severity = SEVERITY_ORDER.includes(finding.severity) ? finding.severity : "medium";
  return {
    id: finding.id || `F${index + 1}`,
    severity,
    kind: finding.kind || "direct_contradiction",
    title: finding.title || "Untitled finding",
    explanation: finding.explanation || "",
    evidence: Array.isArray(finding.evidence) ? finding.evidence : [],
    impact: finding.impact || "",
    recommendation: finding.recommendation || "",
    confidence: Math.max(0, Math.min(100, Number(finding.confidence) || 0)),
  };
}

function sortFindings(findings) {
  return findings.sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      b.confidence - a.confidence,
  );
}

export async function runAudit({
  corpus,
  focus,
  goal,
  effort,
  maxTokens,
  lens,
  signal,
  stream = false,
  onProgress,
  onStage,
  verify = true,
}) {
  const request = prepareAudit({ corpus, focus, goal, effort, maxTokens, lens });
  const result = await chat({ ...request, signal, stream, onProgress });
  const parsed = parseJsonContent(result.content, "audit");

  let findings = sortFindings((parsed.findings || []).map(normalizeFinding));
  findings = verifyFindings(corpus, findings);

  let verificationUsage = null;
  let rejected = 0;
  if (verify && findings.length > 0) {
    if (onStage) onStage("Verifying findings with a second pass...");
    const verifyRequest = prepareVerification({ corpus, findings, effort, maxTokens });
    const verifyResult = await chat({
      ...verifyRequest,
      signal,
      stream,
      onProgress,
    });
    verificationUsage = verifyResult.usage;
    const verdicts = parseJsonContent(verifyResult.content, "verification").verdicts || [];
    const verdictById = new Map(verdicts.map((v) => [v.id, v]));
    const kept = [];
    for (const finding of findings) {
      const verdict = verdictById.get(finding.id) || {
        verdict: "uncertain",
        reason: "No verdict returned by the verification pass.",
      };
      if (verdict.verdict === "rejected") {
        rejected++;
        continue;
      }
      kept.push({ ...finding, check: verdict });
    }
    findings = kept;
  }

  const modelDocuments = Array.isArray(parsed.documents) ? parsed.documents : [];
  const documents = corpus.documents.map((doc) => {
    const match = modelDocuments.find((d) => d.name === doc.name);
    return {
      name: doc.name,
      role: match?.role || "",
      bytes: doc.bytes,
    };
  });

  return {
    summary: parsed.summary || "",
    documents,
    findings,
    rejected,
    usage: result.usage,
    verificationUsage,
    reasoning: result.reasoning,
  };
}
