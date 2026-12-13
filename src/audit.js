import { chat, parseJsonContent } from "./subq.js";
import { documentToPart } from "./corpus.js";
import { AUDIT_SCHEMA, AUDIT_SYSTEM, buildAuditUserText } from "./prompts.js";

const SEVERITY_ORDER = ["critical", "high", "medium", "low"];

export function prepareAudit({ corpus, focus, goal, effort = "high", maxTokens }) {
  const parts = [
    { type: "text", text: buildAuditUserText({ corpus, focus, goal }) },
    ...corpus.documents.map(documentToPart),
  ];
  return { system: AUDIT_SYSTEM, parts, schema: AUDIT_SCHEMA, effort, maxTokens };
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

export async function runAudit({ corpus, focus, goal, effort, maxTokens, signal }) {
  const request = prepareAudit({ corpus, focus, goal, effort, maxTokens });
  const result = await chat({ ...request, signal });
  const parsed = parseJsonContent(result.content, "audit");

  const findings = (parsed.findings || [])
    .map(normalizeFinding)
    .sort(
      (a, b) =>
        SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
        b.confidence - a.confidence,
    );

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
    usage: result.usage,
    reasoning: result.reasoning,
  };
}
