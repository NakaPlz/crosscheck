import { chat } from "./subq.js";
import { documentToPart } from "./corpus.js";
import { ASK_SYSTEM, buildAskUserText } from "./prompts.js";

export function prepareAsk({ corpus, question, effort = "high", maxTokens }) {
  const parts = [
    { type: "text", text: buildAskUserText({ corpus, question }) },
    ...corpus.documents.map(documentToPart),
  ];
  return { system: ASK_SYSTEM, parts, effort, maxTokens };
}

export async function runAsk({
  corpus,
  question,
  effort,
  maxTokens,
  signal,
  stream = false,
  onProgress,
}) {
  const request = prepareAsk({ corpus, question, effort, maxTokens });
  const result = await chat({ ...request, signal, stream, onProgress });
  return { answer: result.content, usage: result.usage, reasoning: result.reasoning };
}
