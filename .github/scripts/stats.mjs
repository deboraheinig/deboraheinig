// Builds assets/stats-{light,dark}.svg from public GitHub data.
// Runs daily in .github/workflows/stats.yml; also runs locally with `node .github/scripts/stats.mjs`.
import { writeFileSync } from "node:fs";

const USER = "deboraheinig";
const headers = { "User-Agent": "profile-stats", Accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const get = async (path) => {
  const r = await fetch(`https://api.github.com${path}`, { headers });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
};

const user = await get(`/users/${USER}`);
const repos = (await get(`/users/${USER}/repos?type=owner&per_page=100`)).filter((r) => !r.fork);

const since = new Date(user.created_at);
const years = Math.floor((Date.now() - since) / (365.25 * 24 * 3600 * 1000));
const month = since.toLocaleString("en-US", { month: "short", timeZone: "UTC" });

const counts = {};
for (const r of repos) if (r.language) counts[r.language] = (counts[r.language] || 0) + 1;
const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const total = sorted.reduce((s, [, n]) => s + n, 0);
const top = sorted.slice(0, 5);
const rest = sorted.slice(5).reduce((s, [, n]) => s + n, 0);
if (rest) top.push(["Other", rest]);

const themes = {
  light: { bg: "#ffffff", line: "#ddd3fb", ink: "#2f3747", muted: "#5e6574", accent: "#6650d6",
    ramp: ["#6650d6", "#8f74ec", "#b3a1f5", "#cfc3f8", "#e4dcfc"], other: "#cdd1d9" },
  dark: { bg: "#15131d", line: "#2d2840", ink: "#ece9f6", muted: "#a9a4bd", accent: "#b3a1f5",
    ramp: ["#d4c9fb", "#b3a1f5", "#9a83ee", "#7f66e0", "#6650d6"], other: "#5a5670" },
};
const font = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const W = 880, H = 146, PAD = 24;

const stats = [
  [String(years), years === 1 ? "year on GitHub" : "years on GitHub", `since ${month} ${since.getUTCFullYear()}`],
  [String(repos.length), "public repositories", "my own, no forks"],
  [String(sorted.length), "languages", "across those repositories"],
];

const card = (t) => {
  const p = [];
  p.push(`<text x="${PAD}" y="${PAD + 14}" ${font} font-size="15" font-weight="700" fill="${t.accent}">On GitHub</text>`);
  stats.forEach(([n, label, note], i) => {
    const x = PAD + i * 152;
    p.push(`<text x="${x}" y="80" ${font} font-size="30" font-weight="700" fill="${t.ink}">${n}</text>`);
    p.push(`<text x="${x}" y="104" ${font} font-size="14" font-weight="600" fill="${t.ink}">${label}</text>`);
    p.push(`<text x="${x}" y="122" ${font} font-size="13" fill="${t.muted}">${note}</text>`);
  });
  const bx = 482, bw = W - PAD - bx;
  p.push(`<text x="${bx}" y="${PAD + 14}" ${font} font-size="15" font-weight="700" fill="${t.accent}">Languages in my public repos</text>`);
  p.push(`<clipPath id="bar"><rect x="${bx}" y="58" width="${bw}" height="10" rx="5"/></clipPath><g clip-path="url(#bar)">`);
  let x = bx;
  top.forEach(([, n], i) => {
    const w = (n / total) * bw;
    const fill = top[i][0] === "Other" ? t.other : t.ramp[i];
    p.push(`<rect x="${x.toFixed(1)}" y="58" width="${Math.max(0, w - (i < top.length - 1 ? 2 : 0)).toFixed(1)}" height="10" fill="${fill}"/>`);
    x += w;
  });
  p.push(`</g>`);
  const label = ([name, n]) => `${name} ${Math.round((n / total) * 100)}%`;
  const colW = [0, 1, 2].map((c) => Math.max(0, ...top.filter((_, i) => i % 3 === c).map((e) => label(e).length * 7.6 + 16)) + 22);
  top.forEach(([name, n], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const lx = bx + colW.slice(0, col).reduce((a, b) => a + b, 0), ly = 100 + row * 24;
    const fill = name === "Other" ? t.other : t.ramp[i];
    p.push(`<circle cx="${lx + 5}" cy="${ly - 5}" r="5" fill="${fill}"/>`);
    p.push(`<text x="${lx + 16}" y="${ly}" ${font} font-size="14" fill="${t.ink}">${name} <tspan fill="${t.muted}">${Math.round((n / total) * 100)}%</tspan></text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<title>On GitHub: ${stats.map((s) => `${s[0]} ${s[1]}`).join(", ")}. Languages: ${top.map(([n, c]) => `${n} ${Math.round((c / total) * 100)}%`).join(", ")}.</title>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="18" fill="${t.bg}" stroke="${t.line}"/>
${p.join("\n")}
</svg>
`;
};

for (const [name, t] of Object.entries(themes)) writeFileSync(`assets/stats-${name}.svg`, card(t));
console.log(stats.map((s) => s.slice(0, 2).join(" ")).join(" | "), "|", top.map((x) => x.join(":")).join(" "));
