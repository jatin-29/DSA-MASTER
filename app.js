const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const get = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} };
// done[key] = completion timestamp (>0) or -timestamp when un-ticked (kept so devices can merge).
const isD = k => (done[k] || 0) > 0;
let videoIds = new Set();
let PROBS = {}; const openSol = new Set();
// tiny SQL highlighter: keywords, strings, comments
const SQLK = /\b(SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL|AS|ON|JOIN|INNER|LEFT|RIGHT|FULL|OUTER|CROSS|GROUP|BY|ORDER|HAVING|LIMIT|OFFSET|DISTINCT|UNION|ALL|ANY|INTERSECT|EXISTS|CASE|WHEN|THEN|ELSE|END|WITH|RECURSIVE|OVER|PARTITION|ROWS|BETWEEN|PRECEDING|CURRENT|ROW|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|ADD|DROP|COLUMN|RENAME|TO|LIKE|ASC|DESC|INTERVAL|DAY|MONTH|YEAR|INDEX|FULLTEXT|MATCH|AGAINST|USING)\b/g;
const hl = code => esc(code).split("\n").map(l => { const i = l.indexOf("--"), c = i >= 0 ? l.slice(i) : "", b = i >= 0 ? l.slice(0, i) : l;
  return b.replace(/('[^']*')/g, "\u0001$1\u0002").replace(SQLK, '<b class="k">$1</b>').replace(/\u0001(.*?)\u0002/g, '<i class="s">$1</i>') + (c ? `<i class="c">${c}</i>` : ""); }).join("\n");
// stars[key] = timestamp (>0 starred, <0 un-starred); revised[key] = last revision timestamp
const isS = k => (stars[k] || 0) > 0;
function toggleStar(k) { const now = Date.now(); stars[k] = isS(k) ? -now : now; put("dm_stars", stars); if (self.Sync) Sync.push(); }
function markRevised(k) { revised[k] = Date.now(); put("dm_revised", revised); if (self.Sync) Sync.push(); }
const star = id => `<button class="star ${isS(id) ? "on" : ""}" data-star="${esc(id)}" title="${isS(id) ? "Remove from revision list" : "Star for revision"}">${isS(id) ? "★" : "☆"}</button>`;
function toggleDone(k) { const now = Date.now(); done[k] = isD(k) ? -now : now; put("dm_done", done); if (self.Sync) Sync.push(); if (self.Ach && done[k] > 0) (self.requestIdleCallback || setTimeout)(() => Ach.check(), { timeout: 800 }); }
const dur = s => s ? (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + String(Math.floor(s % 3600 / 60)).padStart(s >= 3600 ? 2 : 1, "0") + ":" + String(s % 60).padStart(2, "0") : "";
const DIFF = { basic: ["Basic", "#8a8a8a"], easy: ["Easy", "#00b8a3"], medium: ["Medium", "#ffc01e"], hard: ["Hard", "#ff375f"] };
let stars = get("dm_stars") || {}, revised = get("dm_revised") || {};
let done = get("dm_done") || {}, openT = get("dm_open") || {}, sheets = [], lists = [], cur = get("dm_tab"), filt = "all", q = "";

function ring(p) {
  const r = 42, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 96 96"><circle cx="48" cy="48" r="${r}" stroke="var(--layer2)"/>
  <circle cx="48" cy="48" r="${r}" stroke="var(--green)" stroke-linecap="round" stroke-dasharray="${c * p / 100} ${c}" transform="rotate(-90 48 48)"/>
  <text x="48" y="54" text-anchor="middle" fill="var(--text)" font-size="18" font-weight="600">${p}%</text></svg>`;
}
const pct = (d, n) => n ? Math.round(d * 100 / n) : 0;
const filters = (ph, nStar) => `<div class="filters"><input id="q" placeholder="${ph}" value="${esc(q)}">
  ${["all", "todo", "done", ...(nStar != null ? ["star"] : [])].map(f => `<button class="chip ${filt === f ? "on" : ""}" data-f="${f}">${{ all: "All", todo: "Pending", done: "Completed", star: `★ Starred (${nStar})` }[f]}</button>`).join("")}</div>`;
const go = id => { cur = id; put("dm_tab", cur); q = ""; filt = "all"; render(); scrollTo(0, 0); };
const keep = (id, title) => (filt === "all" || (filt === "star" ? isS(id) : (filt === "done") === isD(id))) && (!q || String(title).toLowerCase().includes(q));
const tick = (id, t) => `<td class="st"><button class="tick ${isD(id) ? "on" : ""}" data-v="${esc(id)}" title="${t}">✓</button></td>`;
const A = (u, inner, cls = "") => `<a ${cls ? `class="${cls}"` : ""} href="${esc(u)}" target="_blank" rel="noopener">${inner}</a>`;

// ---------- rendering ----------
// Pages: sidebar (#tabs) + #view. List pages (sheet / course / revise / my-course) are split into
// #head (stats), filters and #list so a tick, star or search only repaints the part that changed.
const LIST_PAGES = () => cur === "rev" || cur.startsWith("mc:") || sheets.some(x => x.id === cur) || lists.some(x => x.id === cur);
const curSheet = () => sheets.find(x => x.id === cur), curList = () => lists.find(x => x.id === cur);

function paintNav() {
  const all = [{ id: "viz" }, ...sheets, ...lists, { id: "home" }, { id: "ach" }, { id: "rev" }], mcs = MC.all();
  if (!all.find(x => x.id === cur) && !(cur || "").startsWith("mc:")) cur = "home";
  const prog = items => { const n = items.length; if (!n) return ""; let d = 0; for (const x of items) if (isD(x.id)) d++; return `<small>${pct(d, n)}%</small>`; };
  let ns = 0; for (const S of sheets) for (const t of S.topics) for (const sb of t.subs) for (const x of sb.qs) if (isS(x.id)) ns++;
  const link = (l, icon, items) => `<a data-id="${esc(l.id)}" class="${l.id === cur ? "on" : ""}"><span class="ico">${icon}</span><span class="lbl">${esc(l.title)}</span>${items ? prog(items) : l.id === "rev" && ns ? `<small>${ns}</small>` : ""}</a>`;
  $("#tabs").innerHTML = `<div id="sync-box"></div><div class="grp">Home</div>${link({ id: "home", title: "Dashboard" }, "🏠")}${link({ id: "ach", title: "Achievements" }, "🏆")}${link({ id: "rev", title: "Revise" }, "★", null)}<div class="grp">Tools</div>${link({ id: "viz", title: "Visualizer" }, "⚡")}
    ${sheets.length ? `<div class="grp">DSA Sheets</div>` + sheets.map(x => link(x, "📋", allQs(x))).join("") : ""}
    ${lists.length ? `<div class="grp">Video Courses</div>` + lists.map(l => link(l, "▶", l.videos)).join("") : ""}
    <div class="grp">My Courses 🔒</div>${mcs.map(c => link({ id: "mc:" + c.id, title: c.title }, "🔒", c.items.map(it => ({ id: MC.key(c, it) })))).join("")}<a id="mc-add"><span class="ico">＋</span><span class="lbl">Add course</span></a>`;
  if (self.Sync) Sync.paint();
}
const qsCache = new WeakMap();
const allQs = S => { let a = qsCache.get(S); if (!a) { a = S.topics.flatMap(t => t.subs.flatMap(sb => sb.qs)); qsCache.set(S, a); } return a; };

function render() {
  paintNav();
  V.stop(); if (cur === "viz") return V.render();
  if (cur === "home") return Dash.render();
  if (cur === "ach") return Ach.render();
  if (cur === "rev") return renderRevise();
  if (cur.startsWith("mc:")) return MC.render(cur.slice(3));
  const S = curSheet();
  S ? renderSheet(S) : renderPlaylist(curList());
}
// repaint only the list (search / filter / solution toggle)
function renderList() {
  if (cur === "rev" || cur.startsWith("mc:")) { // small pages: rebuild, but keep the search box focused
    const a = document.activeElement, keepQ = a && a.id === "q", pos = keepQ ? a.selectionStart : 0;
    cur === "rev" ? renderRevise() : MC.render(cur.slice(3));
    if (keepQ) { const n = $("#q"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
    return;
  }
  const S = curSheet(), el = $("#list"); if (!el) return render();
  el.innerHTML = S ? sheetList(S) : playlistRows(curList());
}
// after a tick / star: update counters without rebuilding rows
let metaQueued = false;
function refreshMeta() {
  if (metaQueued) return; metaQueued = true;
  requestAnimationFrame(() => { metaQueued = false;
    paintNav();
    const S = curSheet(), L = curList(), h = $("#head");
    if (S && h) { h.innerHTML = sheetHead(S); const st = $(".chip[data-f=star]"); if (st) st.textContent = `★ Starred (${allQs(S).filter(x => isS(x.id)).length})`;
      document.querySelectorAll("details.topic[data-ti]").forEach(d => { const tq = S.topics[+d.dataset.ti].subs.flatMap(sb => sb.qs); let n = 0; for (const x of tq) if (isD(x.id)) n++;
        d.querySelector(".tp").innerHTML = topicCount(n, tq.length); }); }
    else if (L && h) h.innerHTML = playlistHead(L);
    else if (cur === "rev" || cur.startsWith("mc:")) renderList();
  });
}
const topicCount = (d, n) => `<span class="bar sm"><i style="width:${pct(d, n)}%"></i></span>${d}/${n}`;

// one delegated listener for every list page (replaces hundreds of per-row handlers)
function wireView() {
  const v = $("#view");
  v.addEventListener("click", e => {
    if (!LIST_PAGES()) return;
    const t = e.target.closest("[data-v],[data-star],[data-sol],[data-copy],[data-rev],.chip[data-f],[data-q],[data-p]"); if (!t) return;
    if (t.dataset.v != null && t.classList.contains("tick")) {
      toggleDone(t.dataset.v); const on = isD(t.dataset.v);
      v.querySelectorAll(`.tick[data-v="${CSS.escape(t.dataset.v)}"]`).forEach(b => b.classList.toggle("on", on));
      if (filt === "todo" || filt === "done") renderList();
      return refreshMeta();
    }
    if (t.dataset.star != null) {
      toggleStar(t.dataset.star); const on = isS(t.dataset.star);
      v.querySelectorAll(`[data-star="${CSS.escape(t.dataset.star)}"]`).forEach(b => { b.classList.toggle("on", on); b.textContent = on ? "★" : "☆"; b.title = on ? "Remove from revision list" : "Star for revision"; });
      if (filt === "star") renderList();
      return refreshMeta();
    }
    if (t.dataset.sol != null) { const k = t.dataset.sol; openSol.has(k) ? openSol.delete(k) : openSol.add(k); return renderList(); }
    if (t.dataset.copy != null) { const x = sheets.flatMap(allQs).find(y => y.id === t.dataset.copy);
      return navigator.clipboard.writeText(x.solution).then(() => t.textContent = "✓ Copied", () => {}); }
    if (t.dataset.rev != null) { markRevised(t.dataset.rev); return renderRevise(); }
    if (t.dataset.f != null) { filt = t.dataset.f; v.querySelectorAll(".chip[data-f]").forEach(c => c.classList.toggle("on", c.dataset.f === filt)); return renderList(); }
    if (t.dataset.q != null) { const S = curSheet(); const qs = S.topics.flatMap(tp => tp.subs.flatMap(sb => sb.qs.map(x => ({ ...x, section: tp.name })))).filter(x => Player.ytId(x.video));
      return Player.open(qs.map(x => ({ key: x.id, vid: Player.ytId(x.video), start: Player.ytStart(x.video), title: x.title, section: x.section })), qs.findIndex(x => x.id === t.dataset.q), S.title); }
    if (t.dataset.p != null) { const L = curList();
      return Player.open(L.videos.map(x => ({ key: x.id, vid: x.id, title: x.title, section: x.section, dur: dur(x.duration) })), +t.dataset.p, L.title); }
  });
  let qt = null;
  v.addEventListener("input", e => { if (e.target.id !== "q") return; clearTimeout(qt);
    qt = setTimeout(() => { q = e.target.value.toLowerCase(); renderList(); }, 140); });
  // topics are rendered closed-and-empty; fill a topic's rows the first time it is opened
  v.addEventListener("toggle", e => { const d = e.target; if (!d.matches || !d.matches("details.topic[data-ti]")) return;
    if (!(q || filt !== "all")) { openT[d.dataset.k] = d.open; put("dm_open", openT); }
    if (d.open && !d.dataset.filled && !d.dataset.pending) { const S = curSheet(); if (S) { d.insertAdjacentHTML("beforeend", topicBody(S, S.topics[+d.dataset.ti])); d.dataset.filled = 1; } } }, true);
  $("#tabs").addEventListener("click", e => { const a = e.target.closest("a[data-id], #mc-add"); if (!a) return;
    if (a.id === "mc-add") return MC.add();
    cur = a.dataset.id; put("dm_tab", cur); q = ""; filt = "all"; document.body.classList.remove("open"); render(); scrollTo(0, 0); });
}
function renderRevise() {
  const ago = t => { if (!t) return "never revised"; const d = Math.floor((Date.now() - t) / 864e5); return d === 0 ? "revised today" : d === 1 ? "revised yesterday" : `revised ${d} days ago`; };
  const groups = sheets.map(S => ({ S, qs: S.topics.flatMap(t => t.subs.flatMap(s => s.qs.map(x => ({ ...x, step: t.name })))).filter(x => isS(x.id)) })).filter(g => g.qs.length);
  const all = groups.flatMap(g => g.qs), due = all.filter(x => !revised[x.id] || Date.now() - revised[x.id] > 7 * 864e5).length;
  let h = `<div class="top"><div class="panel" style="flex:1"><div class="big">★ Revise</div>
    <div class="mute">${all.length} starred question${all.length === 1 ? "" : "s"} · <b style="color:var(--yellow)">${due}</b> not revised in the last 7 days. Oldest first.</div></div></div>`;
  if (!all.length) h += `<div class="panel empty">No starred questions yet. Tap <b class="staric">☆</b> next to any question in a sheet to add it here.</div>`;
  else h += filters("Search starred questions") + groups.map(({ S, qs }) => {
    const rows = qs.filter(x => keep(x.id, x.title)).sort((a, b) => (revised[a.id] || 0) - (revised[b.id] || 0)); if (!rows.length) return "";
    return `<div class="topic mc"><div class="mch"><span>📋 ${esc(S.title)}</span><span class="tp">${qs.length} starred</span></div><table><tbody>${rows.map(x => {
      const [l, c] = DIFF[(x.difficulty || "").toLowerCase()] || ["—", "var(--mute)"], old = !revised[x.id] || Date.now() - revised[x.id] > 7 * 864e5;
      return `<tr>${tick(x.id, "Mark solved")}<td class="sc">${star(x.id)}</td><td class="vt">${x.url ? A(x.url, esc(x.title)) : esc(x.title)}<div class="mute sm">${esc(x.step)} · <span style="color:${old ? "var(--yellow)" : "var(--green)"}">${ago(revised[x.id])}</span></div></td>
        <td class="df" style="color:${c}">${l}</td><td class="ic lk">${x.url ? A(x.url, esc(x.platform === "tuf" ? "TUF" : x.platform || "Solve"), "lnk") : ""}${x.links && x.links.gfg ? A(x.links.gfg, "GFG", "lnk gfg") : ""}${x.links && x.links.lc ? A(x.links.lc, "LeetCode", "lnk lc") : ""}</td>
        <td class="ic"><button class="solbtn" data-rev="${esc(x.id)}" title="Mark as revised today">↻ Revised</button></td></tr>
        ${x.solution ? `<tr class="solrow"><td></td><td></td><td colspan="4"><button class="solbtn ${openSol.has(x.id) ? "on" : ""}" data-sol="${esc(x.id)}">💡 Solution</button>${openSol.has(x.id) ? `<div class="sol"><button class="chip copy" data-copy="${esc(x.id)}">📋 Copy</button><pre><code>${hl(x.solution)}</code></pre></div>` : ""}</td></tr>` : ""}`; }).join("")}</tbody></table></div>`; }).join("");
  $("#view").innerHTML = h;
}

function sheetHead(S) {
  const qs = allQs(S), n = qs.length; let d = 0; for (const x of qs) if (isD(x.id)) d++; const p = pct(d, n);
  const by = k => { let a = 0, b = 0; for (const x of qs) if ((x.difficulty || "").toLowerCase() === k) { b++; if (isD(x.id)) a++; } return [a, b]; };
  return `<div class="panel stat">${ring(p)}<div><div class="big">${esc(S.title)}</div>
    <div class="mute">${n} problems · ${S.topics.length} steps${S.link ? " · " + A(S.link, "Original ↗", "lnk") : ""}</div>
    <div class="bar"><i style="width:${p}%"></i></div><div class="mute" style="margin-top:6px"><b style="color:var(--green)">${d}</b> solved · <b style="color:var(--yellow)">${n - d}</b> remaining</div></div></div>
    <div class="panel diffs">${Object.entries(DIFF).map(([k, [l, c]]) => { const [a, b] = by(k); return !b ? "" : `<div class="dpill"><span style="color:${c}">${l}</span><b>${a}<span class="mute">/${b}</span></b></div>`; }).join("")}</div>`;
}
function qRow(x) {
  const [l, c] = DIFF[(x.difficulty || "").toLowerCase()] || ["—", "var(--mute)"];
  return `<tr>${tick(x.id, "Mark solved")}<td class="sc">${star(x.id)}</td><td class="vt">${x.url ? A(x.url, esc(x.title)) : esc(x.title)}${x.tags && x.tags.length ? `<div class="tags">${x.tags.map(t => `<span>${esc(t)}</span>`).join("")}</div>` : ""}</td>
    <td class="df" style="color:${c}">${l}</td><td class="ic lk">${x.url ? A(x.url, esc(x.platform === "tuf" ? "TUF" : x.platform || "Solve"), "lnk") : ""}${x.links ? [["gfg", "GFG"], ["lc", "LeetCode"], ["cs", "Ninjas"]].filter(([k]) => x.links[k] && !(x.url || "").includes(x.links[k].split("/")[2])).map(([k, l]) => A(x.links[k], l, "lnk " + k)).join("") : ""}</td>
    <td class="ic">${x.solution ? `<button class="solbtn ${openSol.has(x.id) ? "on" : ""}" data-sol="${esc(x.id)}">💡 Solution</button>` : x.video && Player.ytId(x.video) ? `<a class="yt play" data-q="${esc(x.id)}" title="Watch here">▶</a>` : x.video ? A(x.video, "▶", "yt") : ""}</td></tr>
    ${x.solution && openSol.has(x.id) ? `<tr class="solrow"><td></td><td></td><td colspan="4"><div class="sol"><button class="chip copy" data-copy="${esc(x.id)}">📋 Copy</button><pre><code>${hl(x.solution)}</code></pre></div></td></tr>` : ""}`;
}
const topicBody = (S, t) => t.subs.map(sb => { const rows = sb.qs.filter(x => keep(x.id, x.title)); if (!rows.length) return "";
  return `${sb.name ? `<div class="sub">${esc(sb.name)}</div>` : ""}<table><tbody>${rows.map(qRow).join("")}</tbody></table>`; }).join("");
// Open topics beyond the first ~120 rows are filled a few frames later, so big lists paint at once.
let fillJob = 0;
function sheetList(S) {
  const filtering = q || filt !== "all"; let budget = 120;
  const html = S.topics.map((t, ti) => {
    const tq = t.subs.flatMap(sb => sb.qs); let td = 0; for (const x of tq) if (isD(x.id)) td++;
    const key = S.id + ":" + ti, open = filtering || openT[key];
    let body = "", rows = 0;
    if (open) { for (const sb of t.subs) for (const x of sb.qs) if (keep(x.id, x.title)) rows++; }
    if (filtering && !rows) return "";
    const now = open && budget > 0; if (now) { body = topicBody(S, t); budget -= rows; }
    return `<details class="topic" data-k="${esc(key)}" data-ti="${ti}" ${open ? "open" : ""} ${now ? `data-filled="1"` : open ? `data-pending="1"` : ""}><summary><span>${esc(t.name)}</span>
      <span class="tp">${topicCount(td, tq.length)}</span></summary>${body}</details>`;
  }).join("");
  const job = ++fillJob;
  const step = () => { if (job !== fillJob) return; const d = document.querySelector("details.topic[data-pending]"); if (!d) return;
    d.removeAttribute("data-pending"); d.insertAdjacentHTML("beforeend", topicBody(S, S.topics[+d.dataset.ti])); d.dataset.filled = 1; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  return html || `<div class="panel empty">Nothing matches.</div>`;
}
function renderSheet(S) {
  $("#view").innerHTML = `<div class="top" id="head">${sheetHead(S)}</div>
    ${S.schema ? `<details class="panel schema"><summary>🗂️ Sample tables used in the solutions (MySQL 8)</summary><pre><code>${esc(S.schema)}</code></pre></details>` : ""}
    ${filters("Search problems", allQs(S).filter(x => isS(x.id)).length)}<div id="list">${sheetList(S)}</div>`;
}

function playlistHead(L) {
  const n = L.videos.length; let d = 0, left = 0; for (const v of L.videos) isD(v.id) ? d++ : left += v.duration || 0; const p = pct(d, n);
  return `<div class="panel stat">${ring(p)}<div><div class="big">${esc(L.title)}</div>
    <div class="mute">${esc(L.channel)} · ${n} videos</div><div class="bar"><i style="width:${p}%"></i></div>
    <div class="mute" style="margin-top:6px"><b style="color:var(--green)">${d}</b> completed · <b style="color:var(--yellow)">${n - d}</b> remaining${left ? " · " + dur(left) + " left" : ""}</div></div></div>`;
}
const playlistRows = L => L.videos.map((v, i) => ({ ...v, i })).filter(v => keep(v.id, v.title)).map(v => `<tr>${tick(v.id, "Mark complete")}
    <td style="width:136px"><a class="play" data-p="${v.i}"><img class="thumb" loading="lazy" decoding="async" width="120" height="68" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt=""><span class="pbtn">▶</span></a></td>
    <td class="vt"><span class="idx">${v.i + 1}.</span><a class="play" data-p="${v.i}">${esc(v.title)}</a>${v.section ? `<div class="mute" style="font-size:12px">${esc(v.section)}</div>` : ""}</td><td class="dur">${PROBS[v.id] ? `<span class="pchip" title="Practice problems in this video">📝 ${PROBS[v.id].length}</span>` : ""}${dur(v.duration)}</td></tr>`).join("") || `<tr><td colspan="4" class="mute">No videos</td></tr>`;
function renderPlaylist(L) {
  $("#view").innerHTML = `<div class="top" id="head">${playlistHead(L)}</div>${filters("Search videos")}
    <table class="vids"><thead><tr><th>Status</th><th></th><th>Title</th><th>Duration</th></tr></thead><tbody id="list">${playlistRows(L)}</tbody></table>`;
}

const load = f => fetch(f).then(r => r.ok ? r.json() : []).catch(() => []);
Promise.all([load("sheets.json"), load("videos.json"), load("data/extra.json"), load("problems.json")]).then(([s, v, x, pr]) => {
  PROBS = Array.isArray(pr) ? {} : pr;
  sheets = [...s, ...(x.sheets || [])]; lists = [...v, ...(x.lists || [])];
  videoIds = new Set(lists.flatMap(l => l.videos.map(v => v.id))); MC.refreshIds();
  wireView(); render();
});

$("#menu").onclick = () => document.body.classList.toggle("open");
