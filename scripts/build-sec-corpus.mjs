import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT_DIR = path.resolve("examples/corpus-sec");
const CACHE = path.resolve(".cache");
const UA = "crosscheck-demo juan@risut-crm.com";
const COMPANIES = [
  { ticker: "JPM", years: 3 },
  { ticker: "WMT", years: 3 },
  { ticker: "MSFT", years: 3 },
  { ticker: "PFE", years: 3 },
  { ticker: "XOM", years: 2 },
];

async function fetchJson(url) {
  const response = await fetch(url, { headers: { "User-Agent": UA } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { "User-Agent": UA } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|tr|table|section|h[1-6]|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(CACHE, { recursive: true });

  const tickersPath = path.join(CACHE, "company_tickers.json");
  let tickers;
  try {
    tickers = JSON.parse(await readFile(tickersPath, "utf8"));
  } catch {
    tickers = await fetchJson("https://www.sec.gov/files/company_tickers.json");
    await writeFile(tickersPath, JSON.stringify(tickers));
  }
  const byTicker = new Map(
    Object.values(tickers).map((entry) => [entry.ticker, String(entry.cik_str).padStart(10, "0")]),
  );

  for (const { ticker, years } of COMPANIES) {
    const cik = byTicker.get(ticker);
    if (!cik) throw new Error(`CIK not found for ${ticker}`);
    const submissions = await fetchJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
    const recent = submissions.filings.recent;
    const filings = [];
    for (let i = 0; i < recent.form.length && filings.length < years; i++) {
      if (recent.form[i] !== "10-K") continue;
      filings.push({
        accession: recent.accessionNumber[i],
        document: recent.primaryDocument[i],
        date: recent.filingDate[i],
      });
    }
    for (const filing of filings) {
      const accessionPath = filing.accession.replaceAll("-", "");
      const url = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionPath}/${filing.document}`;
      const name = `${ticker}-10-K-${filing.date}.txt`;
      const target = path.join(OUT_DIR, name);
      try {
        await readFile(target);
        console.log(`skip   ${name}`);
        continue;
      } catch {
        // not cached yet
      }
      const html = await fetchText(url);
      const text = htmlToText(html);
      await writeFile(target, text);
      console.log(`saved  ${name} (${(text.length / 1024).toFixed(0)} KiB of text)`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
