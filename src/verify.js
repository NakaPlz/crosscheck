function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\u00ad/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function compact(value) {
  return normalize(value).replace(/[^a-z0-9]+/g, "");
}

export function buildSearchIndex(corpus) {
  const documents = new Map();
  for (const doc of corpus.documents) {
    if (!doc.text) continue;
    documents.set(doc.name, {
      normalized: normalize(doc.text),
      compact: compact(doc.text),
    });
  }
  const all = [...documents.values()];
  return {
    documents,
    normalized: all.map((d) => d.normalized).join(" "),
    compact: all.map((d) => d.compact).join(" "),
  };
}

function coverage(index, quote) {
  const words = normalize(quote).split(" ").filter(Boolean);
  if (words.length < 6) return 0;
  const shingles = [];
  for (let i = 0; i + 5 < words.length; i += 3) {
    shingles.push(words.slice(i, i + 6).join(" "));
  }
  if (shingles.length === 0) shingles.push(words.join(" "));
  let hits = 0;
  for (const shingle of shingles) {
    const probe = compact(shingle);
    if (probe.length >= 12 && index.compact.includes(probe.slice(0, 24))) hits++;
  }
  return hits / shingles.length;
}

export function verifyQuote(index, quote) {
  const normalizedQuote = normalize(quote);
  if (!normalizedQuote) return { status: "unverified", coverage: 0 };

  if (index.normalized.includes(normalizedQuote)) {
    return { status: "verified", coverage: 1 };
  }

  const compactQuote = compact(quote);
  if (compactQuote.length >= 30 && index.compact.includes(compactQuote)) {
    return { status: "relaxed", coverage: 1 };
  }

  const ratio = coverage(index, quote);
  if (ratio >= 0.6) {
    return { status: "partial", coverage: Math.round(ratio * 100) / 100 };
  }
  return { status: "unverified", coverage: Math.round(ratio * 100) / 100 };
}

export function quoteInText(text, quote) {
  const index = { normalized: normalize(text), compact: compact(text) };
  const result = verifyQuote(index, quote);
  return (
    result.status === "verified" ||
    result.status === "relaxed" ||
    (result.status === "partial" && result.coverage >= 0.8)
  );
}

export function verifyFindings(corpus, findings) {
  const index = buildSearchIndex(corpus);
  return findings.map((finding) => {
    const evidence = finding.evidence.map((item) => ({
      ...item,
      verification: verifyQuote(index, item.quote),
    }));
    const counts = { verified: 0, relaxed: 0, partial: 0, unverified: 0 };
    for (const item of evidence) counts[item.verification.status]++;
    return {
      ...finding,
      evidence,
      quoteCheck: { ...counts, total: evidence.length },
    };
  });
}
