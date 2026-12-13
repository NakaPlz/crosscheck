const STOPWORDS = new Set(
  "the a an and or of to in for on with by as at is are be this that shall will may not any all such from under its it each party parties".split(
    " ",
  ),
);

function tokenize(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (token) => token.length > 2 && !STOPWORDS.has(token),
  );
}

export function chunkCorpus(corpus, { size = 1500, overlap = 200 } = {}) {
  const chunks = [];
  for (const doc of corpus.documents) {
    const text = doc.text || "";
    if (!text) continue;
    for (let start = 0; start < text.length; start += size - overlap) {
      const end = Math.min(text.length, start + size);
      chunks.push({ doc: doc.name, start, end, text: text.slice(start, end) });
      if (end === text.length) break;
    }
  }
  return chunks;
}

export function buildBm25(chunks) {
  const docs = chunks.map((chunk) => tokenize(chunk.text));
  const df = new Map();
  for (const tokens of docs) {
    for (const token of new Set(tokens)) df.set(token, (df.get(token) || 0) + 1);
  }
  const avgdl = docs.reduce((sum, tokens) => sum + tokens.length, 0) / docs.length;
  return { docs, df, avgdl, n: docs.length };
}

export function search(index, query, k = 10) {
  const k1 = 1.2;
  const b = 0.75;
  const queryTokens = [...new Set(tokenize(query))];
  const scored = index.docs.map((tokens, i) => {
    const tf = new Map();
    for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
    let score = 0;
    for (const queryToken of queryTokens) {
      const freq = tf.get(queryToken) || 0;
      if (!freq) continue;
      const docFreq = index.df.get(queryToken) || 0;
      const idf = Math.log(1 + (index.n - docFreq + 0.5) / (docFreq + 0.5));
      score += (idf * (freq * (k1 + 1))) / (freq + k1 * (1 - b + (b * tokens.length) / index.avgdl));
    }
    return { i, score };
  });
  return scored
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k)
    .map((entry) => entry.i);
}
