// Pulls recently updated bills from Congress.gov and writes site/data.json
import { writeFileSync } from "node:fs";
const KEY = process.env.CONGRESS_API_KEY;
if (!KEY) throw new Error("Add the CONGRESS_API_KEY secret in GitHub.");
const now = new Date();
let y = now.getUTCFullYear();
if (y % 2 === 1 && now.getUTCMonth() === 0 && now.getUTCDate() < 3) y--;
const congress = Math.floor((y - 1789) / 2) + 1;

async function get(path, query = "") {
  const r = await fetch(`https://api.congress.gov/v3${path}?format=json&limit=250${query}&api_key=${KEY}`);
  if (!r.ok) throw new Error(`${r.status} on ${path}`);
  return r.json();
}
const clean = (h = "") => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const list = (await get(`/bill/${congress}`, "&sort=updateDate+desc")).bills.slice(0, 150);
const bills = [];
for (const item of list) {
  const type = item.type.toLowerCase();
  const path = `/bill/${congress}/${type}/${item.number}`;
  try {
    const { bill } = await get(path);
    const actions = (await get(`${path}/actions`)).actions ?? [];
    const summaries = (await get(`${path}/summaries`)).summaries ?? [];
    const texts = (await get(`${path}/text`)).textVersions ?? [];
    bills.push({
      id: `${item.type} ${item.number}`,
      title: bill.title,
      topic: bill.policyArea?.name ?? "Other",
      introduced: bill.introducedDate,
      sponsor: bill.sponsors?.[0]?.fullName ?? "Not listed",
      cosponsors: bill.cosponsors?.count ?? 0,
      law: bill.laws?.[0]?.number ?? null,
      latest: bill.latestAction,
      summary: clean(summaries.at(-1)?.text),
      text: texts.flatMap(t => t.formats ?? []).at(0)?.url ?? null,
      actions: actions.map(a => ({
        date: a.actionDate,
        text: a.text,
        votes: (a.recordedVotes ?? []).map(v => ({ chamber: v.chamber, url: v.url }))
      })),
      page: `https://www.congress.gov/bill/${congress}th-congress/${
        { hr: "house-bill", s: "senate-bill", hjres: "house-joint-resolution", sjres: "senate-joint-resolution",
          hres: "house-resolution", sres: "senate-resolution", hconres: "house-concurrent-resolution",
          sconres: "senate-concurrent-resolution" }[type]}/${item.number}`
    });
  } catch (e) {
    console.warn(`Skipped ${path}: ${e.message}`);
  }
}
if (!bills.length && list.length) throw new Error("No bills loaded, keeping the old site.");
writeFileSync("site/data.json", JSON.stringify({ congress, updated: now.toISOString(), bills }));
console.log(`Saved ${bills.length} bills`);
