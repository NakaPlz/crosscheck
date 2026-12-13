import { setTimeout as sleep } from "node:timers/promises";

const DEFAULT_BASE_URL = "https://api.subq.ai/v1";
const DEFAULT_MODEL = "subq-savant-1.4";

export function getConfig() {
  return {
    apiKey: process.env.SUBQ_API_KEY,
    baseUrl: process.env.SUBQ_BASE_URL || DEFAULT_BASE_URL,
    model: process.env.SUBQ_MODEL || DEFAULT_MODEL,
  };
}

export function requireApiKey() {
  const { apiKey } = getConfig();
  if (!apiKey) {
    throw new Error(
      "SUBQ_API_KEY is not set. Get a key at https://console.subq.ai/api-keys and export it first.",
    );
  }
  return apiKey;
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529]);

const DEFAULT_MAX_TOKENS = { low: 32000, high: 100000, max: 160000 };

export function defaultMaxTokens(effort = "high") {
  return DEFAULT_MAX_TOKENS[effort] || DEFAULT_MAX_TOKENS.high;
}

function buildBody({ system, parts, schema, effort, maxTokens, model, stream }) {
  const body = {
    model: model || getConfig().model,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: parts },
    ],
    reasoning_effort: effort,
    stream: Boolean(stream),
  };
  if (schema) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: schema.name, strict: true, schema: schema.schema },
    };
  }
  if (maxTokens) body.max_tokens = maxTokens;
  return body;
}

async function consumeStream(response, onProgress) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let reasoning = "";
  let usage = null;
  let finishReason = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      let chunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta || {};
      if (delta.reasoning) reasoning += delta.reasoning;
      if (delta.content) content += delta.content;
      if (onProgress) {
        onProgress({
          contentChars: content.length,
          reasoningChars: reasoning.length,
        });
      }
    }
  }

  if (finishReason === "length") {
    throw new Error(
      "The model hit max_tokens before finishing (finish_reason=length). Reasoning counts toward max_tokens: raise --max-tokens or lower --effort.",
    );
  }

  return { content, reasoning: reasoning || null, usage: usage || {} };
}

export async function chat({
  system,
  parts,
  schema,
  effort = "high",
  maxTokens,
  model,
  signal,
  stream = false,
  onProgress,
}) {
  const config = getConfig();
  const apiKey = requireApiKey();
  const payload = JSON.stringify(
    buildBody({ system, parts, schema, effort, maxTokens, model, stream }),
  );

  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    let response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: payload,
        signal,
      });
    } catch (err) {
      lastError = err;
      if (err.name === "AbortError" || err.name === "TimeoutError") throw err;
      if (attempt === 4) throw err;
      await sleep(2000 * attempt);
      continue;
    }

    if (!response.ok) {
      const text = await response.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {
        // keep raw text for the message below
      }
      const apiError = json.error || {};
      let hint = "";
      if (response.status === 413) {
        hint =
          " Hint: the corpus is too large for one request. Try --pdf-text to shrink PDFs, fewer documents, or the Files API.";
      }
      const error = new Error(
        `SubQ API error ${response.status}${apiError.code ? ` ${apiError.code}` : ""}: ${apiError.message || text.slice(0, 300)}${hint}`,
      );
      if (RETRYABLE_STATUS.has(response.status) && attempt < 4) {
        lastError = error;
        await sleep(2000 * attempt);
        continue;
      }
      throw error;
    }

    if (stream) {
      return await consumeStream(response, onProgress);
    }

    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(
        `SubQ API returned non-JSON (HTTP ${response.status}): ${text.slice(0, 400)}`,
      );
    }

    const choice = json.choices?.[0];
    if (!choice) throw new Error("SubQ API response has no choices.");

    if (choice.finish_reason === "length") {
      throw new Error(
        "The model hit max_tokens before finishing (finish_reason=length). Reasoning counts toward max_tokens: raise --max-tokens or lower --effort.",
      );
    }

    return {
      content: choice.message?.content ?? "",
      reasoning: choice.message?.reasoning ?? null,
      usage: json.usage || {},
      raw: json,
    };
  }

  throw lastError || new Error("SubQ request failed after retries.");
}

export function parseJsonContent(content, what = "response") {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error(`Could not parse JSON from the model ${what}.`);
  }
}
