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

export async function chat({
  system,
  parts,
  schema,
  effort = "high",
  maxTokens,
  model,
  signal,
}) {
  const config = getConfig();
  const apiKey = requireApiKey();

  const body = {
    model: model || config.model,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: parts },
    ],
    reasoning_effort: effort,
    stream: false,
  };
  if (schema) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: schema.name, strict: true, schema: schema.schema },
    };
  }
  if (maxTokens) body.max_tokens = maxTokens;

  const payload = JSON.stringify(body);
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
      if (attempt === 4) throw err;
      await sleep(2000 * attempt);
      continue;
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

    if (!response.ok) {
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

    const choice = json.choices?.[0];
    if (!choice) throw new Error("SubQ API response has no choices.");

    if (choice.finish_reason === "length") {
      throw new Error(
        "The model hit max_tokens before finishing (finish_reason=length). Raise max_tokens or lower --effort.",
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
