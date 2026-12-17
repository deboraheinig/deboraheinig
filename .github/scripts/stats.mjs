// Builds assets/stats-{light,dark}.svg from PUBLIC GitHub data only.
// Runs daily in .github/workflows/stats.yml; locally: GITHUB_TOKEN=... node .github/scripts/stats.mjs
import { writeFileSync } from "node:fs";

const USER = "deboraheinig";
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required for the GraphQL API");
const gql = async (query, variables = {}) => {
  const r = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "User-Agent": "profile-stats" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data.user;
};

const base = await gql(`query($u:String!){user(login:$u){
  createdAt followers{totalCount} following{totalCount}
  repositories(ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false,first:100){
    totalCount totalDiskUsage
    nodes{stargazerCount forkCount primaryLanguage{name}}}}}`, { u: USER });

// Commits, pull requests and issues per year, public repositories only.
const since = new Date(base.createdAt);
let commits = 0, prs = 0, issues = 0;
const touched = new Set();
for (let y = since.getUTCFullYear(); y <= new Date().getUTCFullYear(); y++) {
  const c = (await gql(`query($u:String!,$f:DateTime!,$t:DateTime!){user(login:$u){contributionsCollection(from:$f,to:$t){
    commitContributionsByRepository(maxRepositories:100){repository{nameWithOwner isPrivate} contributions{totalCount}}
    pullRequestContributionsByRepository(maxRepositories:100){repository{isPrivate} contributions{totalCount}}
    issueContributionsByRepository(maxRepositories:100){repository{isPrivate} contributions{totalCount}}}}}`,
    { u: USER, f: `${y}-01-01T00:00:00Z`, t: `${y}-12-31T23:59:59Z` })).contributionsCollection;
  for (const r of c.commitContributionsByRepository) if (!r.repository.isPrivate) { commits += r.contributions.totalCount; touched.add(r.repository.nameWithOwner); }
  for (const r of c.pullRequestContributionsByRepository) if (!r.repository.isPrivate) prs += r.contributions.totalCount;
  for (const r of c.issueContributionsByRepository) if (!r.repository.isPrivate) issues += r.contributions.totalCount;
}

const repos = base.repositories;
const stars = repos.nodes.reduce((s, r) => s + r.stargazerCount, 0);
const forks = repos.nodes.reduce((s, r) => s + r.forkCount, 0);
// Each repository counts once, under its main language, so one large project cannot take over the bar.
const counts = {};
for (const r of repos.nodes) if (r.primaryLanguage) counts[r.primaryLanguage.name] = (counts[r.primaryLanguage.name] || 0) + 1;
const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const total = sorted.reduce((s, [, n]) => s + n, 0);
const top = sorted.slice(0, 5);
const rest = sorted.slice(5).reduce((s, [, n]) => s + n, 0);
if (rest) top.push(["Other", rest]);

const years = Math.floor((Date.now() - since) / (365.25 * 24 * 3600 * 1000));
const month = since.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`);
const plural = (n, one, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const sections = [
  ["pulse", "Activity", [
    plural(commits, "commit"),
    plural(prs, "pull request") + " opened",
    plural(issues, "issue") + " opened",
    `Committed to ${plural(touched.size, "repository", "repositories")}`,
  ]],
  ["people", "Community", [
    `Followed by ${plural(base.followers.totalCount, "person", "people")}`,
    `Following ${plural(base.following.totalCount, "person", "people")}`,
    `${plural(years, "year")} on GitHub`,
    `Joined in ${month} ${since.getUTCFullYear()}`,
  ]],
  ["book", "Repositories", [
    plural(repos.totalCount, "public repository", "public repositories"),
    plural(stars, "star"),
    plural(forks, "fork"),
    `${size(repos.totalDiskUsage * 1024)} stored`,
  ]],
];

const themes = {
  light: { bg: "#ffffff", line: "#ddd3fb", ink: "#2f3747", muted: "#5e6574", accent: "#6650d6",
    ramp: ["#6650d6", "#8f74ec", "#b3a1f5", "#cfc3f8", "#e4dcfc"], other: "#cdd1d9" },
  dark: { bg: "#15131d", line: "#2d2840", ink: "#ece9f6", muted: "#a9a4bd", accent: "#b3a1f5",
    ramp: ["#6650d6", "#7f66e0", "#9a83ee", "#b3a1f5", "#d4c9fb"], other: "#5a5670" },
};
const icons = {
  pulse: '<path d="M1 6h2.5l1.5-3.5 2 7 1.5-3.5H11"/>',
  people: '<circle cx="4.5" cy="4" r="2"/><path d="M1 10.5c0-2 1.6-3.3 3.5-3.3S8 8.5 8 10.5"/><path d="M8 2.2a2 2 0 0 1 0 3.6M9.3 7.4c1 .4 1.7 1.5 1.7 3.1"/>',
  book: '<path d="M2 2.5A1.5 1.5 0 0 1 3.5 1H10v8.5H3.5A1.5 1.5 0 0 0 2 11z"/><path d="M2 11a1.5 1.5 0 0 0 1.5-1.5"/>',
  code: '<path d="M4 3L1 6l3 3M8 3l3 3-3 3"/>',
  spark: '<path d="M6 1v10M1 6h10M2.5 2.5l7 7M9.5 2.5l-7 7"/>',
};
const font = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const W = 880, PAD = 28, COL = (W - PAD * 2) / 3;
const ic = (t, name, x, y, color, w = 1.4) => `<g transform="translate(${x} ${y - 11})" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</g>`;
const label = ([name, n]) => `${name} ${plural(n, "repo")}`;

const card = (t) => {
  const p = [];
  sections.forEach(([icon, title, rows], i) => {
    const x = PAD + i * COL;
    p.push(ic(t, icon, x, 44, t.accent, 1.6));
    p.push(`<text x="${x + 20}" y="44" ${font} font-size="15" font-weight="700" fill="${t.accent}">${title}</text>`);
    rows.forEach((r, k) => {
      const y = 74 + k * 24;
      p.push(ic(t, "spark", x + 1, y, t.muted, 1.1));
      p.push(`<text x="${x + 20}" y="${y}" ${font} font-size="14" fill="${t.ink}">${r}</text>`);
    });
  });
  p.push(`<line x1="${PAD}" y1="166" x2="${W - PAD}" y2="166" stroke="${t.line}"/>`);
  p.push(ic(t, "code", PAD, 198, t.accent, 1.6));
  p.push(`<text x="${PAD + 20}" y="198" ${font} font-size="15" font-weight="700" fill="${t.accent}">Main language of each public repo</text>`);
  const bw = W - PAD * 2;
  p.push(`<clipPath id="bar"><rect x="${PAD}" y="214" width="${bw}" height="10" rx="5"/></clipPath><g clip-path="url(#bar)">`);
  let x = PAD;
  top.forEach(([name, n], i) => {
    const w = (n / total) * bw;
    p.push(`<rect x="${x.toFixed(1)}" y="214" width="${Math.max(0, w - (i < top.length - 1 ? 2 : 0)).toFixed(1)}" height="10" fill="${name === "Other" ? t.other : t.ramp[i]}"/>`);
    x += w;
  });
  p.push(`</g>`);
  top.forEach(([name, n], i) => {
    const lx = PAD + (i % 3) * COL, ly = 252 + Math.floor(i / 3) * 24;
    p.push(`<circle cx="${lx + 5}" cy="${ly - 5}" r="5" fill="${name === "Other" ? t.other : t.ramp[i]}"/>`);
    p.push(`<text x="${lx + 18}" y="${ly}" ${font} font-size="14" fill="${t.ink}">${name} <tspan fill="${t.muted}">${plural(n, "repo")}, ${Math.round((n / total) * 100)}%</tspan></text>`);
  });
  const H = 252 + Math.ceil(top.length / 3) * 24 + 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<title>${sections.map(([, title, rows]) => `${title}: ${rows.join(", ")}`).join(". ")}. Languages: ${top.map(label).join(", ")}.</title>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${t.bg}" stroke="${t.line}"/>
${p.join("\n")}
</svg>
`;
};

for (const [name, t] of Object.entries(themes)) writeFileSync(`assets/github-${name}.svg`, card(t));
console.log(sections.map(([, title, rows]) => `${title}: ${rows.join(" / ")}`).join("\n"), "\n", top.map(label).join(" | "));
