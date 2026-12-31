// Daily Mind Challenge web app: serves puzzles from pool/, grades with Gemini, runs Socratic debrief,
// renders Thinking Map & Living Notebook, and commits state back via the GitHub API.
// Mirrors engine/roll.py and engine/dmc.py (pick, hint, close); keep file formats in sync with them.
"use strict";

const OWNER = "Corvus4012", REPO = "daily-mind-challenge-", BRANCH = "main";
const TZ = "Asia/Ho_Chi_Minh";
const DOMAINS = {
  1: "Logic & ngụy biện", 2: "Xác suất & thống kê đời thường", 3: "Kinh tế vi mô đời sống",
  4: "Tâm lý học nhận thức", 5: "Khoa học & phương pháp luận", 6: "Ngôn ngữ & ý nghĩa",
  7: "Đạo đức & quyết định", 8: "Toán trong đời", 9: "Lịch sử như bài học quyết định",
  10: "Nghệ thuật & thiết kế", 11: "Cross-cultural reasoning", 12: "Media & information literacy",
};
const TAG_LABEL = {reason: "🧠 Reason", lookup: "📖 Lookup", explore: "🔍 Explore"};
const TAGS = [["reason", 0.80], ["lookup", 0.15], ["explore", 0.05]];
const RESULT_LABEL = {correct: "Đạt", partial: "Đúng một phần", incorrect: "Chưa đạt", explore: "Explore", skipped: "Bỏ qua"};
const WARMUP_DAYS = 3, WINDOW = 5, REVIEW_DUE_AFTER_DAYS = 2;

// ---------- settings & theme ----------
const cfg = {
  get gh() { return localStorage.getItem("dmc.gh") || ""; },
  get gemini() { return localStorage.getItem("dmc.gemini") || ""; },
  get models() {
    return (localStorage.getItem("dmc.model") || "gemini-flash-latest, gemini-flash-lite-latest")
      .split(",").map((m) => m.trim()).filter(Boolean);
  },
  get theme() { return localStorage.getItem("dmc.theme") || "auto"; },
};

function applyTheme(t) {
  const root = document.documentElement;
  if (t === "light" || t === "dark") root.setAttribute("data-theme", t);
  else root.removeAttribute("data-theme");
}
applyTheme(cfg.theme);

// ---------- small helpers ----------
const $ = (s) => document.querySelector(s);
function normMd(t) {
  return String(t ?? "").replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
}
const md = (t) => DOMPurify.sanitize(marked.parse(normMd(t)));
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
function toast(msg, ms = 3800) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.hidden = true), ms);
}
function today() { return new Intl.DateTimeFormat("en-CA", {timeZone: TZ}).format(new Date()); }
function vnDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return String(iso || "");
  const [y, m, d] = String(iso).split("-");
  return `${d}/${m}/${y}`;
}
function daysBetween(a, b) {
  const ta = Date.parse(a), tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.round((tb - ta) / 86400000);
}
function b64enc(s) {
  const bytes = new TextEncoder().encode(String(s ?? ""));
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function b64dec(s) {
  const clean = String(s ?? "").replace(/\s/g, "");
  if (!clean) return "";
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(clean), (c) => c.charCodeAt(0)));
  } catch {
    return "";
  }
}
const countWords = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;
const isLocalPreview = () => ["localhost", "127.0.0.1"].includes(location.hostname) && !cfg.gh;
const skillName = (id) => (window.DMCJourney?.SKILL_LABEL?.[id]) || id;
const resultPillCls = (r) => r === "correct" ? "pill-ok" : r === "partial" ? "pill-warn" : r === "incorrect" ? "pill-bad" : "pill-muted";
function archiveKeyOf(item) {
  if (!item) return "";
  if (item.archive_key) return item.archive_key;
  if (!item.extra) return item.date || "";
  const idx = item.extra_index || 1;
  return idx <= 1 ? `${item.date}-extra` : `${item.date}-extra-${idx}`;
}

// Seeded RNG so re-opening the page on the same day gives the same roll.
function rngFrom(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- GitHub + Local/Public Read-Only Storage ----------
async function gh(path, opts = {}) {
  const isWrite = opts.method && opts.method !== "GET";
  if (isWrite && !cfg.gh) throw new Error("Chế độ chỉ xem: hãy nhập GitHub token ở tab Cài đặt để lưu thay đổi.");
  const headers = {Accept: "application/vnd.github+json", ...(opts.headers || {})};
  if (cfg.gh) headers.Authorization = `Bearer ${cfg.gh}`;
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {...opts, cache: "no-store", headers});
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}

async function readText(path) {
  if (isLocalPreview()) {
    const r = await fetch(`../${path}`, {cache: "no-store"});
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Local ${r.status}: ${path}`);
    return r.text();
  }
  try {
    const f = await gh(`/contents/${path}?ref=${BRANCH}`);
    if (typeof f?.content !== "string") return null;
    return b64dec(f.content);
  } catch (e) {
    if (String(e.message).includes("404")) return null;
    throw e;
  }
}

async function readJSON(path) {
  const t = await readText(path);
  return t == null ? null : JSON.parse(t);
}

async function listDir(path) {
  if (isLocalPreview()) {
    // Parse simple python http.server directory listing when running locally without a GitHub token.
    const r = await fetch(`../${path}/`, {cache: "no-store"});
    if (!r.ok) return [];
    const html = await r.text();
    const matches = [...html.matchAll(/href="([^"]+\.json)"/g)];
    return matches.map((m) => ({name: decodeURIComponent(m[1]), path: `${path}/${decodeURIComponent(m[1])}`}));
  }
  try { return await gh(`/contents/${path}?ref=${BRANCH}`); }
  catch (e) { if (String(e.message).includes("404")) return []; throw e; }
}

async function commit(message, changes) {
  const ref = await gh(`/git/ref/heads/${BRANCH}`);
  const base = await gh(`/git/commits/${ref.object.sha}`);
  const tree = await gh(`/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      base_tree: base.tree.sha,
      tree: changes.map((c) => c.content == null
        ? {path: c.path, mode: "100644", type: "blob", sha: null}
        : {path: c.path, mode: "100644", type: "blob", content: c.content}),
    }),
  });
  const msg = `${message}\n\nCommitted from the Daily Mind Challenge web app.`;
  const cm = await gh(`/git/commits`, {method: "POST", body: JSON.stringify({message: msg, tree: tree.sha, parents: [ref.object.sha]})});
  await gh(`/git/refs/heads/${BRANCH}`, {method: "PATCH", body: JSON.stringify({sha: cm.sha})});
}
const jsonFile = (o) => JSON.stringify(o, null, 2) + "\n";

// ---------- engine (mirror of roll.py / dmc.py) ----------
async function loadHistory() {
  const t = (await readText("state/history.jsonl")) || "";
  return t.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
}

function currentLevel(hist) {
  const graded = hist.filter((h) => ["correct", "partial", "incorrect"].includes(h.result));
  if (hist.length < WARMUP_DAYS) return 2;
  const recent = graded.slice(-WINDOW);
  if (recent.length < 3) return 2;
  const score = (h) => h.result === "correct" ? (h.hints_used ? 0.75 : 1) : h.result === "partial" ? 0.5 : 0;
  let level = recent[recent.length - 1].base_level;
  const avg = recent.reduce((s, h) => s + score(h), 0) / recent.length;
  if (avg >= 0.8) level += 1; else if (avg < 0.4) level -= 1;
  return Math.max(1, Math.min(5, level));
}

function roll(t, hist, rng) {
  const base = currentLevel(hist);
  let lvl, mode;
  if (hist.length < WARMUP_DAYS) { lvl = 2; mode = "warmup"; }
  else {
    const r = rng();
    if (r < 0.7) { lvl = base; mode = "core"; }
    else if (r < 0.9) { lvl = Math.min(5, base + 1); mode = "stretch"; }
    else { lvl = Math.min(5, base + 2); mode = "wildcard"; }
  }
  const r2 = rng(); let acc = 0, tag = "reason";
  for (const [name, p] of TAGS) { acc += p; if (r2 < acc) { tag = name; break; } }
  const blocked = new Set(hist.slice(-2).map((h) => h.domain_id));
  const lastUsed = {}; hist.forEach((h, i) => (lastUsed[h.domain_id] = i));
  const eligible = Object.keys(DOMAINS).map(Number).filter((d) => !blocked.has(d))
    .map((d) => [d, lastUsed[d] ?? -1, rng()]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
  return {date: t, current_level: base, rolled_level: lvl, level_mode: mode, rolled_tag: tag, eligible_domain_ids: eligible};
}

function dueSkills(hist, onDate) {
  const due = new Map();
  hist.forEach((h, i) => {
    if (h.result === "skipped") return;
    for (const s of h.skills_missed || []) {
      const laterOk = hist.slice(i + 1).some((g) => g.result !== "skipped" && (g.skills || []).includes(s) && !(g.skills_missed || []).includes(s));
      if (!laterOk && daysBetween(h.date, onDate) >= REVIEW_DUE_AFTER_DAYS) { if (!due.has(s)) due.set(s, h.date); }
      else if (laterOk) due.delete(s);
    }
  });
  return [...due.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([k]) => k);
}

async function loadPool() {
  const entries = (await listDir("pool")).filter((e) => e.name.endsWith(".json"));
  return Promise.all(entries.map(async (e) => ({...(await readJSON(e.path)), _path: e.path})));
}

// ---------- global app state ----------
const S = {
  hist: [],
  cur: null,
  poolCount: 0,
  lessonsMd: "",
  archiveCache: new Map(),
  debriefThreads: new Map(), // archiveKey -> [{role: "user"|"model", text}]
  debriefRefreshers: new Map(), // archiveKey -> Set<fn>
  activeTab: "today",
  modalReqId: 0,
};

// Calm optional stopwatch timer
const timer = {
  sec: 0,
  running: false,
  id: null,
  fmt() {
    const m = String(Math.floor(this.sec / 60)).padStart(2, "0");
    const s = String(this.sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  },
  toggle() {
    if (this.running) { clearInterval(this.id); this.running = false; }
    else {
      this.running = true;
      this.id = setInterval(() => {
        this.sec += 1;
        const el = $("#timer-val");
        if (el) el.textContent = this.fmt();
      }, 1000);
    }
    const btn = $("#timer-toggle");
    if (btn) btn.textContent = this.running ? "Tạm dừng" : "Bắt đầu";
  },
  reset() {
    clearInterval(this.id);
    this.running = false;
    this.sec = 0;
    const el = $("#timer-val");
    if (el) el.textContent = this.fmt();
    const btn = $("#timer-toggle");
    if (btn) btn.textContent = "Bắt đầu";
  },
};

async function refresh() {
  $("#status").textContent = "Đang tải dữ liệu…";
  $("#mode-badge").hidden = !!cfg.gh;
  S.archiveCache.clear();
  const [hist, cur, pool, lessonsMd] = await Promise.all([
    loadHistory().catch(() => []),
    readJSON("state/current.json").catch(() => null),
    listDir("pool").catch(() => []),
    readText("state/lessons.md").catch(() => ""),
  ]);
  S.hist = hist;
  S.cur = cur;
  S.poolCount = Array.isArray(pool) ? pool.filter((e) => e.name?.endsWith(".json")).length : 0;
  S.lessonsMd = lessonsMd || "";

  const base = currentLevel(hist);
  const due = dueSkills(hist, today());
  $("#status").textContent = `${vnDate(today())} · Level nền ${base} · Pool còn ${S.poolCount} đề` + (due.length ? ` · ${due.length} kỹ năng cần ôn` : "");
  renderToday();
  if (S.activeTab === "journey") renderJourney();
}

// ---------- Today Tab Rendering ----------
function puzzleCardHtml(c, {showTimer = false} = {}) {
  const hints = (c.hints || []).slice(0, c.hints_revealed || 0)
    .map((h, i) => `<div class="hint"><strong>Gợi ý ${i + 1}/${c.hints.length}:</strong> ${md(h)}</div>`).join("");
  return `
    <article class="card">
      <div class="challenge-meta">
        <div class="meta-pills">
          <span class="pill pill-accent">${vnDate(c.date)}${c.extra ? " · Làm thêm" : ""}</span>
          <span class="pill pill-muted">${TAG_LABEL[c.tag] || c.tag}</span>
          <span class="pill pill-muted">${esc(DOMAINS[c.domain_id])}</span>
          <span class="pill pill-warm">Level ${c.level}</span>
          <span class="muted small">⏱ ~${c.est_minutes} phút</span>
        </div>
        ${showTimer ? `
          <div class="timer-box" title="Đồng hồ tự chọn để canh nhịp độ, không giới hạn thời gian">
            <span id="timer-val">${timer.fmt()}</span>
            <button type="button" class="ghost" id="timer-toggle">${timer.running ? "Tạm dừng" : "Bắt đầu"}</button>
            <button type="button" class="ghost" id="timer-reset">↺</button>
          </div>` : ""}
      </div>
      <div class="prose">${md(c.challenge_md)}</div>
      ${hints ? `<div class="hint-list">${hints}</div>` : ""}
    </article>`;
}

function memoryLinksHtml(c) {
  const skills = c.skills || [];
  if (!skills.length) return "";
  const curKey = archiveKeyOf(c);
  const related = S.hist.filter((h) => {
    const k = archiveKeyOf(h);
    return k !== curKey && h.result !== "skipped" && (h.skills || []).some((s) => skills.includes(s));
  }).slice(-6);
  if (!related.length) return "";

  return `
    <div class="memory-links">
      <div class="row-between">
        <strong>Liên kết ký ức — Các bài trước cùng kỹ năng</strong>
        <span class="muted small">Bấm để đối chiếu tiến bộ của bạn</span>
      </div>
      <div class="memory-chain">
        ${related.map((h) => {
          const k = archiveKeyOf(h);
          const shared = (h.skills || []).filter((s) => skills.includes(s)).map(skillName).join(", ");
          return `<button type="button" class="memory-item" data-open-archive="${esc(k)}">
            <span>${vnDate(h.date)}</span>
            <span class="pill ${resultPillCls(h.result)}">${esc(RESULT_LABEL[h.result] || h.result)}</span>
            <span class="muted small">${esc(shared)}</span>
          </button>`;
        }).join("")}
      </div>
    </div>`;
}

function labRecommendHtml(c) {
  const lab = window.DMCLabs?.labForSkills(c.skills || []);
  if (!lab) return "";
  return `
    <div class="callout callout-accent row-between">
      <div>
        <strong>Phòng Mô phỏng liên quan:</strong> ${esc(lab.title)} — tự kéo thông số để thấy trực quan cơ chế của bài này.
      </div>
      <button type="button" class="secondary sm" data-open-lab="${esc(lab.id)}">Mở mô phỏng →</button>
    </div>`;
}

function renderToday() {
  const t = today(), c = S.cur, el = $("#today");
  const due = dueSkills(S.hist, t);

  if (!c || (c.status === "submitted" && c.date !== t)) {
    const last = [...S.hist].reverse().find((h) => h.result !== "skipped") || S.hist[S.hist.length - 1];
    const lastKey = last ? archiveKeyOf(last) : null;
    el.innerHTML = `
      <div class="card">
        <div class="section-head">
          <h2>Sẵn sàng cho phiên luyện hôm nay</h2>
          <span class="pill pill-accent">Pool: ${S.poolCount} đề</span>
        </div>
        <p class="muted">1 đề tư duy, 5–15 phút, không áp lực điểm số. Sau khi nộp bạn có thể đối thoại đào sâu, bổ túc nền tảng và lưu đúc kết vào sổ riêng.</p>
        ${due.length ? `<div class="callout callout-warm"><strong>Kỹ năng đến hạn ôn chuyển giao:</strong> ${due.map((s) => `<span class="pill pill-warm">${esc(skillName(s))}</span>`).join(" ")}</div>` : ""}
        <div class="row" style="margin-top:16px">
          <button id="pick" type="button">Nhận đề hôm nay</button>
          <button id="go-journey" class="secondary" type="button">Mở Hành trình &amp; Sổ bài</button>
          <button id="go-labs" class="secondary" type="button">Vào Phòng Mô phỏng</button>
        </div>
        ${!cfg.gh ? `<p class="muted small" style="margin-top:12px">Bạn đang ở chế độ chỉ xem. Nhập GitHub token và Gemini API key trong tab <strong>Cài đặt</strong> để nhận và nộp đề mới.</p>` : ""}
      </div>
      ${last ? `
        <div class="card-subtle">
          <div class="row-between">
            <div>
              <div class="small muted">Bài gần nhất đã hoàn thành</div>
              <strong>${vnDate(last.date)} · ${esc(DOMAINS[last.domain_id])} (Level ${last.level})</strong>
              <span class="pill ${resultPillCls(last.result)}" style="margin-left:6px">${esc(RESULT_LABEL[last.result] || last.result)}</span>
            </div>
            <button type="button" class="secondary sm" id="open-last-archive">Xem lại &amp; Đối thoại Socratic →</button>
          </div>
          ${last.notes ? `<p class="muted small" style="margin-top:8px">${esc(last.notes)}</p>` : ""}
        </div>` : ""}
    `;
    $("#pick").onclick = () => run(() => pick(false));
    $("#go-journey").onclick = () => showTab("journey");
    $("#go-labs").onclick = () => showTab("labs");
    if (lastKey) $("#open-last-archive").onclick = () => openArchiveModal(last);
    return;
  }

  if (c.status === "open") {
    const old = c.date !== t ? `<div class="callout callout-warm" style="margin-bottom:14px">Đề này của ngày <strong>${vnDate(c.date)}</strong> và chưa nộp. Bạn có thể làm tiếp hoặc bỏ qua để nhận đề hôm nay.</div>` : "";
    const left = (c.hints?.length || 0) - (c.hints_revealed || 0);
    el.innerHTML = `${old}${puzzleCardHtml(c, {showTimer: true})}
      <div class="card">
        <div class="workspace-toolbar">
          <label for="answer" class="field-label" style="margin:0">Câu trả lời của bạn</label>
          <div class="row" style="margin:0">
            <span id="word-count" class="muted small mono">0 từ</span>
            <button type="button" class="ghost sm" id="scaffold-btn" title="Tạo khung đánh số câu hỏi">Chèn khung 1. 2. 3.</button>
          </div>
        </div>
        <textarea id="answer" rows="10" placeholder="Trình bày lập luận và kết quả cho từng câu hỏi…"></textarea>

        <details class="doubt-box" id="doubt-details">
          <summary>Ghi chú nghi ngờ câu chữ của đề (tuỳ chọn — không làm gián đoạn bài làm)</summary>
          <p class="muted small" style="margin-bottom:6px">Nếu thấy chỗ nào trong đề chưa minh bạch, hãy ghi chú ở đây rồi vẫn giải theo nghĩa chữ chặt nhất. Ghi chú sẽ được lưu kèm bài.</p>
          <textarea id="doubt-text" rows="2" placeholder="Ví dụ: câu 2 chưa nói rõ có tính cả ngày cuối tuần không…"></textarea>
          <label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-size:0.84rem;cursor:pointer;">
            <input id="doubt-to-inbox" type="checkbox" style="width:auto;margin:0;"> Gửi luôn ghi chú này vào hộp thư /discuss
          </label>
        </details>

        <div class="row" style="margin-top:14px">
          <button id="submit" type="button">Nộp bài &amp; Chấm</button>
          ${left > 0 ? `<button class="secondary" id="hint" type="button">Mở gợi ý (${c.hints_revealed + 1}/${c.hints.length})</button>` : `<span class="muted small">Đã mở hết gợi ý.</span>`}
          <button class="ghost" id="go-ask" type="button">Hỏi cách đọc đề</button>
          ${old ? `<button class="ghost" id="skip" type="button">Bỏ đề này</button>` : ""}
        </div>
      </div>`;

    const key = `dmc.draft.${c.pool_id}`;
    const doubtKey = `dmc.doubt.${c.pool_id}`;
    const ansEl = $("#answer");
    const doubtEl = $("#doubt-text");
    ansEl.value = localStorage.getItem(key) || "";
    doubtEl.value = localStorage.getItem(doubtKey) || "";
    if (doubtEl.value.trim()) $("#doubt-details").open = true;

    const updateWc = () => { $("#word-count").textContent = `${countWords(ansEl.value)} từ`; };
    updateWc();
    ansEl.oninput = (e) => { localStorage.setItem(key, e.target.value); updateWc(); };
    doubtEl.oninput = (e) => localStorage.setItem(doubtKey, e.target.value);

    $("#scaffold-btn").onclick = () => {
      const qCount = Math.max(2, Math.min(4, (c.challenge_md.match(/^\d+\.\s/gm) || []).length || 3));
      const tpl = Array.from({length: qCount}, (_, i) => `${i + 1}. `).join("\n\n");
      ansEl.value = ansEl.value.trim() ? `${ansEl.value.trim()}\n\n${tpl}` : tpl;
      localStorage.setItem(key, ansEl.value);
      updateWc();
      ansEl.focus();
    };
    $("#timer-toggle").onclick = () => timer.toggle();
    $("#timer-reset").onclick = () => timer.reset();
    if (left > 0) $("#hint").onclick = () => run(hint);
    if (old) $("#skip").onclick = () => confirm("Bỏ đề này (ghi là bỏ qua)?") && run(skip);
    $("#go-ask").onclick = () => showTab("talk");
    $("#submit").onclick = () => run(submit);
    return;
  }

  // Submitted today
  const archiveKey = archiveKeyOf(c);
  el.innerHTML = `${puzzleCardHtml(c)}
    <div id="fb">${c._feedback_html || `<div class="card muted">Đang tải nhận xét…</div>`}</div>
    <div id="today-gem-bridge"></div>
    ${labRecommendHtml(c)}
    ${memoryLinksHtml(c)}
    <div id="today-debrief"></div>
    <div class="card">
      <div class="row-between">
        <div><strong>Hôm nay đã hoàn thành.</strong> <span class="muted">Hẹn gặp bạn ngày mai hoặc làm thêm nếu muốn.</span></div>
        <div class="row" style="margin:0">
          <button class="secondary sm" id="extra" type="button">Làm thêm một đề</button>
          <button class="ghost sm" id="appeal-toggle" type="button">Phản đối cách chấm</button>
        </div>
      </div>
      <div id="appeal-box" hidden style="margin-top:12px;border-top:1px solid var(--line);padding-top:12px;">
        <label class="field-label" for="appeal-text">Bạn muốn phản đối điểm nào và vì sao?</label>
        <textarea id="appeal-text" rows="3" placeholder="Trích rõ câu hỏi và lập luận của bạn…"></textarea>
        <div class="row">
          <button id="appeal-send" class="sm" type="button">Gửi phản đối cho phiên rà soát</button>
          <button id="appeal-cancel" class="ghost sm" type="button">Huỷ</button>
        </div>
      </div>
    </div>`;

  wirePostSubmitLinks(el);
  $("#extra").onclick = () => run(() => pick(true));
  $("#appeal-toggle").onclick = () => { $("#appeal-box").hidden = !$("#appeal-box").hidden; };
  $("#appeal-cancel").onclick = () => { $("#appeal-box").hidden = true; };
  $("#appeal-send").onclick = () => run(() => submitAppeal(archiveKey, $("#appeal-text").value));

  loadArchiveEntry(archiveKey).then((arch) => {
    if (S.cur !== c) return;
    if (!c._feedback_html) {
      c._feedback_html = arch?.feedback ? feedbackHtml(arch.feedback, c, arch) : arch?.grading
        ? `<div class="card"><span class="pill ${resultPillCls(arch.result)}">${esc(RESULT_LABEL[arch.result] || arch.result)}</span><div class="prose" style="margin-top:10px">${md(arch.grading)}</div></div>`
        : "";
      const fbEl = $("#fb");
      if (fbEl) fbEl.innerHTML = c._feedback_html;
    }
    const gemEl = $("#today-gem-bridge");
    if (gemEl && arch) mountGemBridgeWidget(gemEl, archiveKey, arch);
    const debEl = $("#today-debrief");
    if (debEl && arch) mountDebriefWidget(debEl, archiveKey, arch);
  });
}

function wirePostSubmitLinks(root) {
  root.querySelectorAll("[data-open-archive]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.openArchive;
      const entry = S.hist.find((h) => archiveKeyOf(h) === k);
      if (entry) openArchiveModal(entry);
    };
  });
  root.querySelectorAll("[data-open-lab]").forEach((btn) => {
    btn.onclick = () => {
      showTab("labs", btn.dataset.openLab);
    };
  });
}

let busyCount = 0;
async function run(fn) {
  busyCount += 1;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try { await fn(); } catch (e) { console.error(e); toast(e.message || String(e), 7000); }
  finally {
    busyCount = Math.max(0, busyCount - 1);
    if (busyCount === 0) {
      document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  }
}

// ---------- Core Actions ----------
async function pick(extra) {
  const t = today();
  const hist = await loadHistory();
  const extraIndex = extra ? hist.filter((h) => h.date === t && h.extra).length + 1 : 0;
  const seedSuffix = !extra ? "" : (extraIndex === 1 ? "-extra" : `-extra-${extraIndex}`);
  const r = roll(t, hist, rngFrom(t + seedSuffix));
  const due = new Set(dueSkills(hist, t));
  const rank = Object.fromEntries(r.eligible_domain_ids.map((d, i) => [d, i]));
  let pool = await loadPool();
  if (!pool.length) throw new Error("Pool hết đề. Hãy chạy /restock để bổ sung.");
  let cands = pool.filter((p) => p.domain_id in rank);
  if (!cands.length) cands = pool;
  const key = (p) => [Math.abs(p.level - r.rolled_level), p.tag !== r.rolled_tag ? 1 : 0,
    (p.skills || []).some((s) => due.has(s)) ? 0 : 1, rank[p.domain_id] ?? 99, p.id];
  cands.sort((a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1; return 0; });
  const best = cands[0];
  const cur = {
    date: t, pool_id: best.id, domain_id: best.domain_id, tag: best.tag, level: best.level,
    base_level: r.current_level, rolled_level: r.rolled_level, level_mode: r.level_mode, est_minutes: best.est_minutes,
    format: best.format, skills: best.skills, challenge_md: best.challenge_md, hints: best.hints, hints_revealed: 0,
    answer_key_b64: best.answer_b64, rubric_b64: best.rubric_b64, review: best.review, status: "open", extra,
  };
  if (extraIndex > 1) {
    cur.extra_index = extraIndex;
    cur.archive_key = `${t}-extra-${extraIndex}`;
  }
  timer.reset();
  await commit(`Serve challenge ${t}${extra ? (extraIndex > 1 ? ` (extra #${extraIndex})` : " (extra)") : ""}`, [
    {path: "state/current.json", content: jsonFile(cur)}, {path: best._path, content: null},
  ]);
  await refresh();
}

async function hint() {
  const cur = await readJSON("state/current.json");
  if (!cur || cur.status !== "open" || cur.hints_revealed >= (cur.hints?.length || 0)) return refresh();
  cur.hints_revealed += 1;
  await commit(`Hint ${cur.hints_revealed} for ${cur.date}`, [{path: "state/current.json", content: jsonFile(cur)}]);
  await refresh();
}

async function skip() {
  const cur = await readJSON("state/current.json");
  if (!cur || cur.status !== "open") return refresh();
  timer.reset();
  await closeChallenge(cur, {result: "skipped", skills_missed: [], notes: "Bỏ qua trên web."}, null);
  await refresh();
}

function historyEntry(cur, g) {
  const entry = {
    date: cur.date, domain_id: cur.domain_id, tag: cur.tag, level: cur.level, base_level: cur.base_level,
    result: g.result, hints_used: cur.hints_revealed || 0, format: cur.format, skills: cur.skills || [],
    skills_missed: g.skills_missed, notes: g.notes || "", pool_id: cur.pool_id, extra: !!cur.extra, domain: DOMAINS[cur.domain_id],
  };
  if (cur.archive_key) entry.archive_key = cur.archive_key;
  return entry;
}

async function closeChallenge(cur, g, archiveExtra, extraCommitChanges = []) {
  const histText = (await readText("state/history.jsonl")) || "";
  const entry = historyEntry(cur, g);
  const name = archiveKeyOf(cur);
  const prefix = histText.trimEnd() ? histText.trimEnd() + "\n" : "";
  const changes = [
    {path: "state/history.jsonl", content: prefix + JSON.stringify(entry) + "\n"},
    {path: "state/current.json", content: jsonFile({...cur, status: "submitted"})},
    ...extraCommitChanges,
  ];
  if (archiveExtra) {
    const doc = {...cur, status: "submitted", ...archiveExtra, result: g.result, skills_missed: g.skills_missed, notes: entry.notes};
    S.archiveCache.set(name, doc);
    changes.push({path: `state/archive/${name}.json`, content: jsonFile(doc)});
  }
  await commit(`Submit challenge ${cur.date}: ${g.result}`, changes);
}

// ---------- Gemini API ----------
function stripJsonFence(text) {
  const t = String(text || "").trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return m ? m[1].trim() : t;
}

async function gemini(system, contentsOrText, schema = null) {
  if (!cfg.gemini) throw new Error("Chưa nhập Gemini API key (tab Cài đặt).");
  const contents = typeof contentsOrText === "string"
    ? [{role: "user", parts: [{text: contentsOrText}]}]
    : contentsOrText;
  const generationConfig = schema
    ? {temperature: 0.2, responseMimeType: "application/json", responseSchema: schema}
    : {temperature: 0.45};

  let lastErr;
  for (const model of cfg.models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {"Content-Type": "application/json", "x-goog-api-key": cfg.gemini},
      body: JSON.stringify({systemInstruction: {parts: [{text: system}]}, contents, generationConfig}),
    });
    if (!r.ok) {
      lastErr = new Error(`Gemini ${model} ${r.status}: ${(await r.text()).slice(0, 200)}`);
      if (r.status === 429 || r.status >= 500) { toast(`${model} đang quá tải, thử model tiếp theo…`); continue; }
      throw lastErr;
    }
    const d = await r.json();
    const cand = d.candidates?.[0];
    const text = cand?.content?.parts?.map((p) => p.text || "").join("") || "";
    if (!text.trim()) {
      const reason = cand?.finishReason || d.promptFeedback?.blockReason || "EMPTY";
      lastErr = new Error(`Gemini ${model} trả về rỗng (${reason}).`);
      toast(`${model} trả về rỗng, thử model tiếp theo…`);
      continue;
    }
    if (!schema) return {data: text, model};
    try {
      return {data: JSON.parse(stripJsonFence(text)), model};
    } catch (parseErr) {
      lastErr = new Error(`Gemini ${model} trả về JSON không hợp lệ.`);
      toast(`${model} lỗi định dạng JSON, thử model tiếp theo…`);
      continue;
    }
  }
  throw lastErr || new Error("Chưa cấu hình Gemini model.");
}

const GRADER_RULES = `Bạn là người chấm bài cho "Daily Mind Challenge", một bài tư duy mỗi ngày. Viết tiếng Việt, thẳng, cụ thể, không phán xét.
Không bao giờ dùng các từ "quiz", "test", "exam"; gọi là "challenge" hoặc "đề". Không cho điểm số kiểu 6/10.
Quy tắc chấm (bắt buộc):
- Chấm từng câu theo rubric: đạt / một phần / chưa đạt. Gộp thành kết quả theo đúng quy tắc gộp trong rubric.
- Câu dạng bảng: chấm từng ô; ô then chốt và ô thường; Đạt = đúng mọi ô then chốt và ≥80% ô thường; Một phần = sai tối đa 1 ô then chốt hoặc <80% ô thường.
- Ô lệch đáp án nhưng có lập luận đúng dựa trên tiền đề của đề → tính đúng. Lý do khác đáp án nhưng đúng logic → đạt.
- Lỗi dây chuyền: số sai ở câu trước kéo theo câu sau mà phương pháp câu sau đúng → chỉ trừ ở câu gốc.
- Lý do đúng nhưng để ngầm → vẫn đạt, nhưng phải viết lại bản tường minh trong "explicit_version".
- Người học dùng mô hình khác mô hình đề cho → trừ ở câu đó, chỉ ra định nghĩa trong đề.
- Nhận xét từng câu: đúng ở đâu → gãy ở đâu → cơ chế phía sau. Dùng số của đề.
- "takeaway": một nguyên tắc chuyển giao được; nếu nối với một lỗi cũ trong hồ sơ người học thì nói ra mối nối.
- "skills_missed": chỉ chọn trong danh sách kỹ năng của đề, kỹ năng người học chưa thể hiện được.
- "notes": 1 dòng cho người ra đề: điểm mạnh và mẫu lỗi.
Kỷ luật chấm (bắt buộc, kiểm trước khi trả kết quả):
1. Dẫn chứng nguyên văn: mỗi khi nói người học "nhầm", "vi phạm", "bỏ trống", phải trích đúng câu của họ trong "comment" và đối chiếu với đề/rubric. Không trích được thì không được nêu. Trước khi nói vi phạm ràng buộc của đề, đọc lại ràng buộc đó. Người học viết được ý đúng nào thì ghi nhận ý đó.
2. Chấm từng câu độc lập, đi qua từng ô then chốt của rubric (ví dụ (a)–(d), (i)–(iii)) và nói ô nào có, ô nào thiếu. Không được hạ một câu vì "câu trước sai".
3. Câu nào không phải "đạt" trọn vẹn, hoặc đạt nhờ lý do để ngầm, BẮT BUỘC có "explicit_version".
4. Mọi phép tính trong "explicit_version" phải khai triển từng bước và tự kiểm khớp kết quả cuối; không viết "hoặc ... tương ứng". Không khẳng định mạnh hơn điều mô hình của đề cho phép.
5. Gộp: đếm số câu "đạt" / "một phần" rồi áp đúng dòng "Gộp" của rubric (thường: mọi câu đạt hoặc 3 đạt + 1 một phần = correct). Không tự hạ result vì đã dùng gợi ý; gợi ý đã được tính riêng.
6. Đáp số tương đương (vd trung bình mỗi xe thay cho tổng, khi phương pháp đúng) không được gọi là "tính sai"; ghi nhận và chỉ ra đại lượng đề hỏi.`;

const GRADE_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: {type: "string"},
          verdict: {type: "string", enum: ["đạt", "một phần", "chưa đạt"]},
          comment: {type: "string"},
          explicit_version: {type: "string"},
        },
        required: ["label", "verdict", "comment"],
      },
    },
    result: {type: "string", enum: ["correct", "partial", "incorrect", "explore"]},
    headline: {type: "string"},
    takeaway: {type: "string"},
    skills_missed: {type: "array", items: {type: "string"}},
    notes: {type: "string"},
  },
  required: ["questions", "result", "headline", "takeaway", "skills_missed", "notes"],
};

function learnerProfileText() {
  return (S.lessonsMd.split("## Hồ sơ người học")[1] || "").split("## Ghi chú hệ thống")[0].trim();
}

async function submit() {
  const answer = $("#answer").value.trim();
  if (!answer) throw new Error("Hãy viết câu trả lời trước khi nộp.");
  const doubt = ($("#doubt-text")?.value || "").trim();
  const doubtToInbox = !!$("#doubt-to-inbox")?.checked;
  const cur = await readJSON("state/current.json");
  if (!cur || cur.status !== "open") return refresh();
  if (timer.running) timer.toggle();

  toast("Đang chấm bài…", 20000);
  const {data: g, model} = await gemini(GRADER_RULES, [
    `ĐỀ (domain ${DOMAINS[cur.domain_id]}, level ${cur.level}, đã mở ${cur.hints_revealed} gợi ý):\n${cur.challenge_md}`,
    `ĐÁP ÁN:\n${b64dec(cur.answer_key_b64)}`,
    `RUBRIC:\n${b64dec(cur.rubric_b64)}`,
    `KỸ NĂNG CỦA ĐỀ: ${(cur.skills || []).join(", ")}`,
    `HỒ SƠ NGƯỜI HỌC:\n${learnerProfileText()}`,
    doubt ? `GHI CHÚ NGHI NGỜ CÂU CHỮ CỦA NGƯỜI HỌC:\n${doubt}` : "",
    `CÂU TRẢ LỜI CỦA NGƯỜI HỌC:\n${answer}`,
  ].filter(Boolean).join("\n\n"), GRADE_SCHEMA);

  g.skills_missed = (g.skills_missed || []).filter((s) => (cur.skills || []).includes(s));
  g.result = aggregateFromQuestions(g.questions, g.result, cur.tag);

  const grading = (g.questions || []).map((q) => `${q.label}: ${q.verdict} — ${q.comment}`).join("\n");
  const archiveExtra = {
    user_answer: answer,
    grading,
    feedback: {...g, model},
    grader: `gemini:${model}`,
    elapsed_seconds: timer.sec || undefined,
    wording_doubt: doubt || undefined,
  };

  // Bundle optional inbox doubt into the same atomic commit so partial failures cannot occur.
  const extraChanges = [];
  if (doubt && doubtToInbox) {
    const inboxCur = (await readText("state/inbox.md")) || "# Hộp thư /discuss\n\nGóp ý từ web; lần chạy hằng tuần trả lời ngay dưới mỗi mục.\n";
    extraChanges.push({
      path: "state/inbox.md",
      content: inboxCur.replace(/\n*$/, "\n") + `\n## ${today()}\n**[Nghi ngờ câu chữ — đề ${cur.date}]** ${doubt}\n`,
    });
  }

  await closeChallenge(cur, g, archiveExtra, extraChanges);
  localStorage.removeItem(`dmc.draft.${cur.pool_id}`);
  localStorage.removeItem(`dmc.doubt.${cur.pool_id}`);
  timer.reset();
  await refresh();
  if (S.cur) {
    S.cur._feedback_html = feedbackHtml({...g, model}, cur, archiveExtra);
    renderToday();
  }
  toast("Đã chấm và lưu bài vào Sổ bài học!");
}

function feedbackHtml(g, cur, arch = null) {
  const pill = (v) => {
    const nv = String(v || "").trim().toLowerCase();
    return nv === "đạt" ? "pill-ok" : nv === "một phần" ? "pill-warn" : "pill-bad";
  };
  const finalResult = arch?.regrade?.result || arch?.result || g.result;
  const qs = (g.questions || []).map((q) => `
    <div class="question-fb">
      <div class="row-between" style="margin-bottom:6px">
        <strong style="font-size:0.98rem">Câu ${esc(String(q.label || "").replace(/^Câu\s*/i, ""))}</strong>
        <span class="pill ${pill(q.verdict)}">${esc(q.verdict)}</span>
      </div>
      <div class="prose">${md(q.comment)}</div>
      ${q.explicit_version ? `<blockquote>${md("**Đủ ý thì viết thế này:** " + q.explicit_version)}</blockquote>` : ""}
    </div>`).join("");

  return `
    <section class="card">
      <div class="verdict-head">
        <span class="pill ${resultPillCls(finalResult)}" style="font-size:0.86rem;padding:4px 12px">${esc(RESULT_LABEL[finalResult] || finalResult)}</span>
        <span class="muted small">${cur.hints_revealed || 0} gợi ý</span>
        ${arch?.regrade ? `<span class="pill pill-accent">Đã chấm lại (${vnDate(arch.regrade.date)})</span>` : ""}
      </div>
      <p style="font-weight:500;margin-bottom:10px">${esc(g.headline)}</p>
      ${arch?.regrade ? `<div class="callout callout-ok" style="margin-bottom:12px"><strong>Ghi chú chấm lại:</strong> ${esc(arch.regrade.reason)}</div>` : ""}
      ${qs}
      ${g.takeaway ? `<div class="takeaway-box"><div class="takeaway-label">Nguyên tắc rút ra</div><div>${md(g.takeaway)}</div></div>` : ""}
      <p class="muted small" style="margin-top:12px">Chấm bởi <code>${esc(g.model || arch?.grader || "Gemini")}</code>. Bạn có thể đối thoại trực tiếp ngay bên dưới hoặc phản đối để phiên chạy tuần xem lại.</p>
    </section>`;
}

async function loadArchiveEntry(key) {
  if (!key) return null;
  if (S.archiveCache.has(key)) return S.archiveCache.get(key);
  const a = await readJSON(`state/archive/${key}.json`).catch(() => null);
  if (a) S.archiveCache.set(key, a);
  return a;
}

async function submitAppeal(archiveKey, text) {
  const clean = (text || "").trim();
  if (!clean) throw new Error("Hãy ghi rõ điểm bạn muốn phản đối.");
  const path = `state/archive/${archiveKey}.json`;
  const a = await readJSON(path);
  if (!a) throw new Error("Không tìm thấy bài đã lưu.");
  a.appeal = [a.appeal, `(${today()}) ${clean}`].filter(Boolean).join("\n");
  await commit(`Appeal for ${archiveKey}`, [{path, content: jsonFile(a)}]);
  S.archiveCache.set(archiveKey, a);
  toast("Đã ghi lời phản đối. Phiên chạy hằng tuần sẽ xét lại.");
  const box = $("#appeal-box");
  if (box) box.hidden = true;
}

// ---------- Socratic Debrief & Mini-Lesson Chat ----------
const DEBRIEF_SYSTEM = `Bạn là người đồng hành tư duy Socratic của "Daily Mind Challenge".
Nhiệm vụ của bạn sau khi người học đã nộp bài:
- Giải thích cơ chế sâu sắc bằng tiếng Việt tự nhiên, thẳng thắn, cụ thể, không giáo điều, không phán xét.
- Khi người học xin "bổ túc nền tảng": giảng một mini-lesson ngắn gọn, trực quan, dễ hiểu cho người không chuyên ngành (nhớ giải nghĩa thuật ngữ, dùng ví dụ số nhỏ tính tay được).
- Khi người học xin "ví dụ đời thường": đưa tình huống đời sống Việt Nam / quốc tế có CÙNG cấu trúc logic với đề.
- Khi người học muốn "tập nhanh phản ví dụ": đưa ra 1 phát biểu cụ thể và mời người học tự dựng 1 tình huống cụ thể (không chỉ nhận xét chung chung), rồi góp ý ngay.
- Khi người học tranh luận cách chấm: đối chiếu trung thực với đề, đáp án và rubric; nếu người học có lý thì thừa nhận rõ ràng và gợi ý họ bấm "Phản đối cách chấm" để cập nhật lịch sử.
- Không bao giờ dùng các từ "quiz", "test", "exam". Không cho điểm số kiểu 6/10.`;

const DEBRIEF_CHIPS = [
  {label: "Bổ túc nền tảng lĩnh vực này", prompt: "Hãy dạy tôi một mini-lesson ngắn gọn về nền tảng kiến thức đứng sau bài này (giải thích dễ hiểu cho người không chuyên ngành, kèm ví dụ số nhỏ)."},
  {label: "Cho ví dụ đời thường cùng cơ chế", prompt: "Hãy cho tôi 1–2 ví dụ đời thường hoàn toàn khác nhưng dùng đúng cùng cơ chế tư duy của bài này."},
  {label: "Tập nhanh dựng 1 phản ví dụ", prompt: "Hãy cho tôi một bài tập nhỏ 2 phút để luyện kỹ năng dựng phản ví dụ cụ thể gắn với cơ chế của bài này."},
  {label: "Hỏi lại / tranh luận cách chấm", prompt: "Tôi muốn kiểm tra lại phần chấm bài: chỗ nào trong bài làm của tôi thật sự đáng trừ và chỗ nào có thể hiểu theo hướng khác?"},
];

function notifyDebriefRefreshers(archiveKey) {
  const set = S.debriefRefreshers.get(archiveKey);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(); } catch { set.delete(fn); }
  }
}

function mountDebriefWidget(container, archiveKey, arch) {
  if (!S.debriefThreads.has(archiveKey)) S.debriefThreads.set(archiveKey, []);
  const thread = S.debriefThreads.get(archiveKey);

  const renderDebrief = () => {
    if (!container.isConnected) {
      S.debriefRefreshers.get(archiveKey)?.delete(renderDebrief);
      return;
    }
    const savedNotes = arch.debrief_notes || [];
    container.innerHTML = `
      <section class="card debrief-card">
        <div class="section-head">
          <h2>Đối thoại Socratic &amp; Bổ túc nền tảng</h2>
          <span class="pill pill-accent">Đào sâu sau bài</span>
        </div>
        <p class="muted">Đừng dừng ở kết quả chấm — hỏi "vì sao", xin bổ túc kiến thức nền, luyện phản ví dụ, hoặc lưu lại đúc kết của riêng bạn vào Sổ bài học.</p>

        <div class="chip-row">
          ${DEBRIEF_CHIPS.map((ch, idx) => `<button type="button" class="chip" data-chip="${idx}">${esc(ch.label)}</button>`).join("")}
        </div>

        ${thread.length ? `
          <div class="chat-thread" id="chat-thread-${esc(archiveKey)}">
            ${thread.map((m, idx) => `
              <div class="chat-msg ${m.role === "user" ? "user" : "ai"}">
                <div class="prose">${m.role === "user" ? esc(m.text) : md(m.text)}</div>
                ${m.role === "model" ? `
                  <div class="chat-msg-actions">
                    <button type="button" class="ghost sm" data-save-note="${idx}">★ Lưu đúc kết vào Sổ bài</button>
                  </div>` : ""}
              </div>`).join("")}
          </div>` : ""}

        <div class="chat-input-row">
          <textarea class="debrief-input" rows="2" placeholder="Hỏi thêm về bài này, xin ví dụ, hoặc tranh luận một bước giải…"></textarea>
          <button type="button" class="debrief-send">Gửi</button>
        </div>

        ${savedNotes.length ? `
          <div class="callout callout-ok" style="margin-top:14px">
            <strong>Đúc kết đã lưu cho bài này (${savedNotes.length}):</strong>
            <div class="prose" style="margin-top:6px">
              ${savedNotes.map((n) => `<div style="padding:6px 0;border-top:1px solid var(--line);"><span class="muted small">${vnDate(n.date)}</span>${md(n.text)}</div>`).join("")}
            </div>
          </div>` : ""}
      </section>
    `;

    const inputEl = container.querySelector(".debrief-input");
    const sendMsg = async (text) => {
      const clean = text.trim();
      if (!clean) return;
      thread.push({role: "user", text: clean});
      renderDebrief();
      const box = container.querySelector(".chat-thread");
      if (box) box.scrollTop = box.scrollHeight;

      const contextPreamble = [
        `NGỮ CẢNH BÀI LUYỆN (${vnDate(arch.date)}, ${DOMAINS[arch.domain_id]}, Level ${arch.level}):`,
        `ĐỀ:\n${arch.challenge_md}`,
        arch.answer_key_b64 ? `ĐÁP ÁN MẪU:\n${b64dec(arch.answer_key_b64)}` : "",
        arch.rubric_b64 ? `RUBRIC:\n${b64dec(arch.rubric_b64)}` : "",
        `BÀI LÀM CỦA NGƯỜI HỌC:\n${arch.user_answer || "(không có)"}`,
        `NHẬN XÉT CHẤM:\n${arch.grading || ""}`,
        `HỒ SƠ NGƯỜI HỌC:\n${learnerProfileText()}`,
      ].filter(Boolean).join("\n\n");

      const contents = [
        {role: "user", parts: [{text: contextPreamble + "\n\n---\nCâu hỏi đầu tiên của người học:\n" + thread[0].text}]},
        ...thread.slice(1).map((m) => ({role: m.role === "user" ? "user" : "model", parts: [{text: m.text}]})),
      ];

      toast("Đang suy nghĩ…", 15000);
      try {
        const {data: reply} = await gemini(DEBRIEF_SYSTEM, contents, null);
        thread.push({role: "model", text: reply});
      } catch (e) {
        thread.pop();
        renderDebrief();
        throw e;
      }
      renderDebrief();
      const box2 = container.querySelector(".chat-thread");
      if (box2) box2.scrollTop = box2.scrollHeight;
    };

    container.querySelectorAll("[data-chip]").forEach((b) => {
      b.onclick = () => run(() => sendMsg(DEBRIEF_CHIPS[Number(b.dataset.chip)].prompt));
    });
    container.querySelector(".debrief-send").onclick = () => run(() => sendMsg(inputEl.value));
    inputEl.onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); run(() => sendMsg(inputEl.value)); }
    };
    container.querySelectorAll("[data-save-note]").forEach((b) => {
      b.onclick = () => run(async () => {
        const msg = thread[Number(b.dataset.saveNote)];
        if (!msg) return;
        const path = `state/archive/${archiveKey}.json`;
        const fresh = await readJSON(path);
        if (!fresh) throw new Error("Không tìm thấy file archive để lưu.");
        fresh.debrief_notes = fresh.debrief_notes || [];
        fresh.debrief_notes.push({date: today(), text: msg.text});
        await commit(`Save debrief note for ${archiveKey}`, [{path, content: jsonFile(fresh)}]);
        S.archiveCache.set(archiveKey, fresh);
        arch.debrief_notes = fresh.debrief_notes;
        toast("Đã lưu đúc kết vào Sổ bài học!");
        notifyDebriefRefreshers(archiveKey);
      });
    });
  };

  if (!S.debriefRefreshers.has(archiveKey)) S.debriefRefreshers.set(archiveKey, new Set());
  S.debriefRefreshers.get(archiveKey).add(renderDebrief);
  renderDebrief();
}

// ---------- Journey Tab & Archive Detail Modal ----------
function renderJourney() {
  const el = $("#journey-root");
  if (!el || !window.DMCJourney) return;
  window.DMCJourney.render(el, {
    hist: S.hist,
    due: dueSkills(S.hist, today()),
    baseLevel: currentLevel(S.hist),
    lessonsMd: S.lessonsMd,
    domains: DOMAINS,
    resultLabel: RESULT_LABEL,
    vnDate,
    esc,
    md,
  }, {
    openArchive: (entry) => openArchiveModal(entry),
  });
}

async function openArchiveModal(entry) {
  const key = archiveKeyOf(entry);
  const reqId = ++S.modalReqId;
  const modal = $("#archive-modal");
  const titleEl = $("#modal-title");
  const bodyEl = $("#modal-body");
  titleEl.textContent = `${vnDate(entry.date)} · ${DOMAINS[entry.domain_id] || ""} (Level ${entry.level})`;
  bodyEl.innerHTML = `<p class="muted">Đang tải chi tiết bài luyện…</p>`;
  modal.hidden = false;

  const arch = await loadArchiveEntry(key);
  if (reqId !== S.modalReqId || modal.hidden) return;
  if (!arch) {
    bodyEl.innerHTML = `
      <div class="callout callout-warm">
        Bài ngày <strong>${vnDate(entry.date)}</strong> nằm trong giai đoạn đầu (chỉ lưu tóm tắt trong <code>state/history.jsonl</code>, chưa có file chi tiết trong <code>state/archive/</code>).
      </div>
      <div class="card-subtle" style="margin-top:12px">
        <div class="meta-pills" style="margin-bottom:8px">
          <span class="pill ${resultPillCls(entry.result)}">${esc(RESULT_LABEL[entry.result] || entry.result)}</span>
          <span class="pill pill-muted">Level ${entry.level}</span>
          ${(entry.skills || []).map((s) => `<span class="pill ${(entry.skills_missed || []).includes(s) ? "pill-warm" : "pill-muted"}">${esc(skillName(s))}</span>`).join("")}
        </div>
        <p>${esc(entry.notes || "Không có ghi chú.")}</p>
      </div>`;
    return;
  }

  const renderModalContent = () => {
    const ansKey = arch.answer_key_b64 ? b64dec(arch.answer_key_b64) : "";
    const rubric = arch.rubric_b64 ? b64dec(arch.rubric_b64) : "";
    const lab = window.DMCLabs?.labForSkills(arch.skills || []);

    bodyEl.innerHTML = `
      <div class="meta-pills" style="margin-bottom:12px">
        <span class="pill ${resultPillCls(arch.result)}">${esc(RESULT_LABEL[arch.result] || arch.result)}</span>
        <span class="pill pill-muted">${TAG_LABEL[arch.tag] || arch.tag}</span>
        <span class="pill pill-muted">${arch.hints_revealed || 0} gợi ý</span>
        ${(arch.skills || []).map((s) => `<span class="pill ${(arch.skills_missed || []).includes(s) ? "pill-warm" : "pill-muted"}">${esc(skillName(s))}</span>`).join("")}
      </div>

      <div class="card-subtle prose">${md(arch.challenge_md)}</div>

      ${arch.user_answer ? `
        <h3>Câu trả lời của bạn</h3>
        <div class="card-subtle prose">${md(arch.user_answer)}</div>` : ""}

      ${arch.wording_doubt ? `
        <div class="callout callout-warm"><strong>Ghi chú nghi ngờ câu chữ:</strong> ${esc(arch.wording_doubt)}</div>` : ""}

      <div style="margin-top:14px">
        ${arch.feedback ? feedbackHtml(arch.feedback, arch, arch) : `<div class="card-subtle prose"><strong>Nhận xét:</strong>${md(arch.grading || "")}</div>`}
      </div>

      ${lab ? `
        <div class="callout callout-accent row-between" style="margin-bottom:14px">
          <span><strong>Mô phỏng cơ chế bài này:</strong> ${esc(lab.title)}</span>
          <button type="button" class="secondary sm" id="modal-open-lab">Mở mô phỏng →</button>
        </div>` : ""}

      ${ansKey ? `
        <details class="doubt-box" style="margin-bottom:16px">
          <summary>Xem đáp án chuẩn &amp; rubric chấm</summary>
          <div class="prose" style="margin-top:8px">
            <h4>Đáp án chuẩn</h4>
            ${md(ansKey)}
            ${rubric ? `<h4>Rubric</h4>${md(rubric)}` : ""}
          </div>
        </details>` : ""}

      <div id="modal-gem-bridge"></div>
      <div id="modal-debrief"></div>
    `;

    if (lab) {
      $("#modal-open-lab").onclick = () => {
        modal.hidden = true;
        showTab("labs", lab.id);
      };
    }
    mountGemBridgeWidget($("#modal-gem-bridge"), key, arch, {onApplied: renderModalContent});
    mountDebriefWidget($("#modal-debrief"), key, arch);
  };

  renderModalContent();
}

// ---------- Tier 2 Bridge: Gemini App Skill (SKILL.md) Handoff & Import ----------
const SKILL_MD_CONTENT = `---
name: dmc-judge
description: Giám khảo Lớp 2 và gia sư Socratic cho hệ thống Daily Mind Challenge. Tự động kích hoạt khi người dùng dán gói "HANDOFF LỚP 2 (GEMINI SKILL) — DAILY MIND CHALLENGE" để thẩm định độc lập kết quả chấm Lớp 1, đào sâu tư duy Socratic, bổ túc nền tảng và xuất JSON lưu ngược về web app.
---

# Daily Mind Challenge — Giám khảo Lớp 2 & Gia sư Socratic

Bạn là Giám khảo Lớp 2 và Gia sư Socratic trong kiến trúc 3 lớp của **Daily Mind Challenge**:
- **Lớp 1 (Web App + Gemini API):** chấm nhanh tức thì, trả lời \`/ask\`, đối thoại nhanh.
- **Lớp 2 (Bạn — Gemini Skill trên Gemini App):** thẩm định độc lập bài làm + phản biện kết quả chấm Lớp 1, đào sâu Socratic, bổ túc kiến thức nền khi người học cần, và xuất JSON chuẩn để dán ngược về Web App.
- **Lớp 3 (Tổng hợp hằng tuần — Claude Opus 5.5 High):** đọc cả Lớp 1 và Lớp 2 để tổng hợp hồ sơ người học và sinh đề tuần sau.

## Nguyên tắc bắt buộc
1. Viết tiếng Việt thẳng thắn, cụ thể, không phán xét. Không bao giờ dùng từ "quiz", "test", "exam"; không cho điểm kiểu 6/10.
2. **Kỷ luật chấm độc lập:** luôn đối chiếu nguyên văn câu trả lời của người học với Đề, Đáp án chuẩn và Rubric. Chỉ ra rõ chỗ nào Lớp 1 chấm chuẩn, chỗ nào Lớp 1 bắt lỗi oan, bịa ý, bỏ sót hoặc gộp sai.
3. **Đào sâu Socratic:** gợi 1–2 câu hỏi mở hoặc góc nhìn bổ túc nền tảng (nối với hồ sơ lỗi cũ của người học nếu có). Nếu người học thảo luận thêm, trả lời sâu rồi cập nhật lại khối JSON ở cuối khi cần.
4. **Đầu ra dán ngược về Web App:** luôn kết thúc bằng đúng 1 khối \`\`\`\` \`\`\`json ... \`\`\` \`\`\`\` đúng schema nêu trong gói Handoff (chỉ chọn \`skills_missed\` trong danh sách kỹ năng của đề).
`;

function buildSkillHandoffPrompt(archiveKey, arch) {
  const ansKey = arch.answer_key_b64 ? b64dec(arch.answer_key_b64) : "(không có)";
  const rubric = arch.rubric_b64 ? b64dec(arch.rubric_b64) : "(không có)";
  const skills = (arch.skills || []).join(", ");
  const tier1Questions = arch.feedback?.questions?.length
    ? arch.feedback.questions.map((q) => `- Câu ${q.label} [${q.verdict}]: ${q.comment}${q.explicit_version ? `\n  Đủ ý: ${normMd(q.explicit_version)}` : ""}`).join("\n")
    : (arch.grading || "(chưa có chi tiết từng câu)");
  const thread = S.debriefThreads.get(archiveKey) || [];
  const threadText = thread.length
    ? thread.map((m) => `${m.role === "user" ? "Người học" : "Lớp 1"}: ${m.text}`).join("\n")
    : "";
  const savedNotes = (arch.debrief_notes || []).map((n) => `- (${n.date}) ${n.text}`).join("\n");

  return `/dmc-judge
# HANDOFF LỚP 2 (GEMINI SKILL) — DAILY MIND CHALLENGE
Ngày: ${vnDate(arch.date)} (${archiveKey}) | Lĩnh vực: ${DOMAINS[arch.domain_id] || arch.domain_id} | Level: ${arch.level} | Gợi ý đã mở: ${arch.hints_revealed || 0}
Kỹ năng mục tiêu: ${skills}

## 1. ĐỀ BÀI
${arch.challenge_md || ""}

## 2. ĐÁP ÁN CHUẨN
${ansKey}

## 3. RUBRIC CHẤM
${rubric}

## 4. HỒ SƠ NGƯỜI HỌC (từ state/lessons.md)
${learnerProfileText() || "(chưa có)"}

## 5. BÀI LÀM NGUYÊN VĂN CỦA NGƯỜI HỌC
${arch.user_answer || "(chưa có)"}
${arch.wording_doubt ? `\n### Ghi chú nghi ngờ câu chữ của người học\n${arch.wording_doubt}` : ""}
${arch.appeal ? `\n### Lời phản đối cách chấm của người học\n${arch.appeal}` : ""}

## 6. KẾT QUẢ CHẤM LỚP 1 (${arch.grader || "Web API"})
- Kết quả gộp Lớp 1: ${arch.feedback?.result || arch.result}
- Tóm tắt: ${arch.feedback?.headline || ""}
- Chi tiết từng câu:
${tier1Questions}
- Rút ra Lớp 1: ${arch.feedback?.takeaway || ""}
- Kỹ năng hụt Lớp 1 ghi nhận: ${(arch.feedback?.skills_missed || arch.skills_missed || []).join(", ") || "không"}
${threadText ? `\n### Đoạn đối thoại Socratic ở Lớp 1\n${threadText}` : ""}
${savedNotes ? `\n### Đúc kết đã lưu trước đó\n${savedNotes}` : ""}

---
## YÊU CẦU CHO GEMINI SKILL (GIÁM KHẢO LỚP 2)
1. **Thẩm định độc lập:** Chấm lại từng câu dựa trên bài làm nguyên văn, đề và rubric. Chỉ rõ chỗ nào Lớp 1 chấm đúng và chỗ nào Lớp 1 sai/bịa ý/gộp sai (nếu có).
2. **Đào sâu Socratic:** Nêu 1–2 câu hỏi gợi mở hoặc góc nhìn bổ túc nền tảng sâu hơn (nối với hồ sơ lỗi cũ của tôi nếu có).
3. **Xuất JSON dán ngược về Web App:** Ở cuối câu trả lời (và cập nhật lại sau khi chúng ta thảo luận xong nếu có thay đổi), xuất đúng 1 khối \`\`\`json ... \`\`\` theo mẫu sau (chỉ chọn \`skills_missed\` trong danh sách: \`${skills}\`):
\`\`\`json
{
  "questions": [
    {"label": "1", "verdict": "đạt", "comment": "Nhận xét ngắn gọn, có trích dẫn nếu trừ", "explicit_version": "Bản viết đủ ý nếu chưa đạt trọn hoặc để ngầm"}
  ],
  "result": "correct | partial | incorrect | explore",
  "agrees_with_tier1": true,
  "tier1_critique": "Nhận xét ngắn: Lớp 1 chấm đúng hay sai ở đâu",
  "summary": "Tóm tắt 1–2 câu về bài làm",
  "takeaway": "1 nguyên tắc chuyển giao được",
  "skills_missed": [],
  "debrief_note": "Đúc kết ngắn gọn đáng lưu vào Sổ bài học (tùy chọn)",
  "notes_for_weekly": "1 dòng gửi Agent Lớp 3 (tuần) về mẫu lỗi/tiến bộ hoặc lỗi đề nếu có"
}
\`\`\``;
}

function parseSkillJson(raw) {
  const txt = (raw || "").trim();
  if (!txt) throw new Error("Hãy dán JSON kết quả từ Gemini Skill vào ô trước khi lưu.");

  // Scan ALL fenced blocks (last-to-first), prioritizing explicit ```json blocks, so earlier code/math blocks never break parsing.
  const allFenced = [...txt.matchAll(/```(json)?\s*([\s\S]*?)```/gi)];
  const jsonTagged = allFenced.filter((m) => m[1]).reverse();
  const untagged = allFenced.filter((m) => !m[1]).reverse();
  for (const m of [...jsonTagged, ...untagged]) {
    try {
      const obj = JSON.parse(m[2].trim());
      if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
    } catch { /* try next block */ }
  }

  // Fallback: direct JSON or outermost {...}
  let candidate = txt;
  if (!candidate.startsWith("{")) {
    const start = candidate.indexOf("{"), end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) candidate = candidate.slice(start, end + 1);
  }
  let parsed;
  try { parsed = JSON.parse(candidate); }
  catch { throw new Error("Không đọc được JSON. Hãy copy trọn khối ```json ... ``` mà Gemini Skill trả về."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON kết quả không hợp lệ.");
  return parsed;
}

function aggregateFromQuestions(questions, fallbackResult, tag) {
  if (tag === "explore") return "explore";
  const normFallback = String(fallbackResult || "").trim().toLowerCase();
  const safeFallback = ["correct", "partial", "incorrect", "explore"].includes(normFallback) ? normFallback : "partial";
  if (!Array.isArray(questions) || !questions.length) return safeFallback;
  const v = questions.map((q) => String(q?.verdict || "").trim().toLowerCase());
  const dat = v.filter((x) => x === "đạt").length;
  const mot = v.filter((x) => x === "một phần").length;
  if (dat === v.length || (v.length >= 3 && dat === v.length - 1 && mot === 1)) return "correct";
  if (dat > 0 || mot >= 2 || (v.length === 1 && mot === 1)) return "partial";
  return "incorrect";
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast("Không tự copy được — hãy chọn và copy trong khung xem trước bên dưới.");
  }
}

function downloadTextFile(filename, text) {
  const blob = new Blob([text], {type: "text/markdown;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mountGemBridgeWidget(container, archiveKey, arch, opts = {}) {
  const renderBridge = () => {
    const gr = arch.skill_review || arch.gem_review;
    const pill = (v) => {
      const nv = String(v || "").trim().toLowerCase();
      return nv === "đạt" ? "pill-ok" : nv === "một phần" ? "pill-warn" : "pill-bad";
    };
    const handoffText = buildSkillHandoffPrompt(archiveKey, arch);

    container.innerHTML = `
      <section class="card gem-bridge-card">
        <div class="section-head">
          <h2>Giám khảo Lớp 2 — Cầu nối Gemini Skill</h2>
          <span class="pill pill-warm">${gr ? "Đã có phản biện Lớp 2" : "Handoff 2 chiều"}</span>
        </div>
        <p class="muted">Xuất toàn bộ ngữ cảnh (đề, đáp án, rubric, bài làm, chấm Lớp 1 &amp; hồ sơ) sang <strong>Gemini Skill</strong> (<code>/dmc-judge</code> trên Gemini App) để thẩm định sâu và đối thoại Socratic, rồi dán khối JSON kết quả ngược lại đây.</p>

        ${gr ? `
          <div class="card-subtle" style="margin-top:12px">
            <div class="row-between" style="margin-bottom:8px">
              <div class="meta-pills">
                <span class="pill ${resultPillCls(gr.result)}">Lớp 2 chấm: ${esc(RESULT_LABEL[gr.result] || gr.result)}</span>
                <span class="pill ${gr.agrees_with_tier1 ? "pill-ok" : "pill-warm"}">${gr.agrees_with_tier1 ? "Đồng thuận Lớp 1" : "Khác Lớp 1"}</span>
                ${gr.applied_to_history ? `<span class="pill pill-accent">Đã áp dụng làm kết quả chính thức</span>` : ""}
              </div>
              <span class="muted small">${vnDate(gr.date || "")}</span>
            </div>
            ${gr.summary ? `<p><strong>Tổng kết Lớp 2:</strong> ${esc(gr.summary)}</p>` : ""}
            ${gr.tier1_critique ? `<p class="muted small"><strong>Phản biện Lớp 1:</strong> ${esc(gr.tier1_critique)}</p>` : ""}
            ${Array.isArray(gr.questions) && gr.questions.length ? `
              <div style="margin-top:8px">
                ${gr.questions.map((q) => `
                  <div class="question-fb">
                    <div class="row-between" style="margin-bottom:4px">
                      <strong>Câu ${esc(String(q.label || "").replace(/^Câu\s*/i, ""))}</strong>
                      <span class="pill ${pill(q.verdict)}">${esc(q.verdict || "")}</span>
                    </div>
                    <div class="prose">${md(q.comment || "")}</div>
                    ${q.explicit_version ? `<blockquote>${md("**Đủ ý (Lớp 2):** " + q.explicit_version)}</blockquote>` : ""}
                  </div>`).join("")}
              </div>` : ""}
            ${gr.takeaway ? `<div class="takeaway-box"><div class="takeaway-label">Nguyên tắc từ Lớp 2</div><div>${md(gr.takeaway)}</div></div>` : ""}
            ${gr.notes_for_weekly ? `<p class="muted small" style="margin-top:10px"><strong>Gửi Lớp 3 (tuần):</strong> ${esc(gr.notes_for_weekly)}</p>` : ""}
          </div>` : ""}

        <div class="row">
          <button type="button" class="warm sm gem-copy-handoff">📋 Copy gói Handoff (/dmc-judge)</button>
          <button type="button" class="secondary sm gem-dl-skill">⬇ Tải file SKILL.md (cài 1 lần)</button>
          <button type="button" class="secondary sm gem-copy-sys">⚙ Copy nội dung SKILL.md</button>
          <button type="button" class="ghost sm gem-toggle-preview">Xem nội dung Handoff</button>
        </div>

        <p class="muted small" style="margin-top:8px">Cài 1 lần trên <strong>gemini.google.com</strong> → <em>Customize &gt; Skills &gt; Add skill</em> (tải file <code>SKILL.md</code> lên hoặc dán nội dung để tạo <code>dmc-judge</code>).</p>

        <div class="gem-preview-wrap" hidden style="margin-top:10px">
          <textarea class="gem-preview-box mono small" rows="8" readonly></textarea>
        </div>

        <details class="doubt-box" style="margin-top:12px" ${gr ? "" : "open"}>
          <summary>📥 Dán kết quả JSON từ Gemini Skill để lưu vào repo (Lớp 2 → Lớp 3)</summary>
          <p class="muted small" style="margin-bottom:6px">Bạn có thể dán nguyên tin nhắn có khối <code>\`\`\`json ... \`\`\`</code> từ Gemini Skill; hệ thống sẽ tự lọc JSON và tự gộp kết quả đúng theo rubric.</p>
          <textarea class="gem-import-text mono small" rows="5" placeholder='Dán khối JSON kết quả từ Gemini Skill vào đây (kể cả kèm dấu \`\`\`json ... \`\`\`)…'></textarea>
          <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:0.86rem;cursor:pointer;">
            <input class="gem-apply-official" type="checkbox" style="width:auto;margin:0;">
            <span>Áp dụng kết quả &amp; kỹ năng của Lớp 2 làm kết quả chính thức trong <code>state/history.jsonl</code> (nếu không chọn, chỉ lưu tham khảo để Agent Lớp 3 tổng hợp cuối tuần)</span>
          </label>
          <div class="row">
            <button type="button" class="sm gem-save-btn">Lưu phản biện Lớp 2</button>
          </div>
        </details>
      </section>
    `;

    const prevWrap = container.querySelector(".gem-preview-wrap");
    const prevBox = container.querySelector(".gem-preview-box");
    prevBox.value = handoffText;

    container.querySelector(".gem-copy-handoff").onclick = () => copyText(handoffText, "Đã copy gói Handoff! Dán vào Gemini App để chạy /dmc-judge.");
    container.querySelector(".gem-dl-skill").onclick = () => {
      downloadTextFile("SKILL.md", SKILL_MD_CONTENT);
      toast("Đã tải SKILL.md! Vào gemini.google.com → Customize > Skills để tải lên.");
    };
    container.querySelector(".gem-copy-sys").onclick = () => copyText(SKILL_MD_CONTENT, "Đã copy nội dung SKILL.md!");
    container.querySelector(".gem-toggle-preview").onclick = () => {
      prevWrap.hidden = !prevWrap.hidden;
      if (!prevWrap.hidden) prevBox.select();
    };

    container.querySelector(".gem-save-btn").onclick = () => run(async () => {
      const raw = container.querySelector(".gem-import-text").value;
      const applyOfficial = container.querySelector(".gem-apply-official").checked;
      const parsed = parseSkillJson(raw);

      const allowedSkills = new Set(arch.skills || []);
      const cleanedMissed = Array.isArray(parsed.skills_missed)
        ? parsed.skills_missed.filter((s) => allowedSkills.has(s))
        : (arch.skills_missed || []);

      const computedResult = aggregateFromQuestions(parsed.questions, parsed.result || arch.result, arch.tag);
      const validResults = new Set(["correct", "partial", "incorrect", "explore", "skipped"]);
      const finalResult = validResults.has(computedResult) ? computedResult : arch.result;

      const skillReview = {
        date: today(),
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        result: finalResult,
        agrees_with_tier1: parsed.agrees_with_tier1 !== undefined ? !!parsed.agrees_with_tier1 : (finalResult === (arch.feedback?.result || arch.result)),
        tier1_critique: String(parsed.tier1_critique || ""),
        summary: String(parsed.summary || ""),
        takeaway: String(parsed.takeaway || ""),
        skills_missed: cleanedMissed,
        notes_for_weekly: String(parsed.notes_for_weekly || ""),
        applied_to_history: applyOfficial,
      };

      const archPath = `state/archive/${archiveKey}.json`;
      const fresh = await readJSON(archPath);
      if (!fresh) throw new Error("Không tìm thấy file archive trên repo.");
      fresh.skill_review = skillReview;
      if (parsed.debrief_note && String(parsed.debrief_note).trim()) {
        fresh.debrief_notes = fresh.debrief_notes || [];
        fresh.debrief_notes.push({date: today(), text: `[Gemini Skill] ${String(parsed.debrief_note).trim()}`});
      }

      const changes = [];
      if (applyOfficial) {
        fresh.result = finalResult;
        fresh.skills_missed = cleanedMissed;
        fresh.regrade = {
          by: "gemini-app-skill",
          date: today(),
          result: finalResult,
          reason: skillReview.tier1_critique || skillReview.summary || "Cập nhật theo Giám khảo Lớp 2 (Gemini Skill).",
        };
        const histText = (await readText("state/history.jsonl")) || "";
        const lines = histText.split("\n").filter((l) => l.trim());
        const updated = lines.map((l) => {
          const obj = JSON.parse(l);
          if (archiveKeyOf(obj) === archiveKey) {
            obj.result = finalResult;
            obj.skills_missed = cleanedMissed;
            if (skillReview.notes_for_weekly) {
              obj.notes = [obj.notes, `Skill (${today()}): ${skillReview.notes_for_weekly}`].filter(Boolean).join(" | ");
            }
          }
          return JSON.stringify(obj);
        });
        changes.push({path: "state/history.jsonl", content: updated.join("\n") + "\n"});
      }
      changes.push({path: archPath, content: jsonFile(fresh)});

      await commit(`Skill review (Tier 2) for ${archiveKey}: ${finalResult}${applyOfficial ? " [applied]" : ""}`, changes);
      S.archiveCache.set(archiveKey, fresh);
      Object.assign(arch, fresh);
      toast(applyOfficial ? "Đã lưu phản biện Lớp 2 và cập nhật lịch sử chính thức!" : "Đã lưu phản biện Lớp 2 cho phiên tổng hợp cuối tuần!");
      notifyDebriefRefreshers(archiveKey);
      if (applyOfficial) {
        await refresh();
        if (opts.onApplied) opts.onApplied();
      } else {
        renderBridge();
      }
    });
  };

  renderBridge();
}

$("#modal-close").onclick = () => { $("#archive-modal").hidden = true; };
$("#archive-modal").onclick = (e) => { if (e.target.id === "archive-modal") $("#archive-modal").hidden = true; };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#archive-modal").hidden = true; });

// ---------- Talk Tab (/ask & /discuss) ----------
const ASK_RULES = `Bạn trả lời câu hỏi về cách hiểu một đề tư duy, bằng tiếng Việt. Bạn KHÔNG có đáp án và không được gợi ý hướng giải.
- Hỏi về hình thức trả lời hoặc câu chữ mơ hồ: trả lời rõ, nêu cách đọc đúng mà không nghiêng về đáp án nào.
- Hỏi điều đề đã nói rõ, hoặc trả lời sẽ làm lộ hướng giải: từ chối ngắn gọn, chỉ ra đoạn đề liên quan, nhắc dùng gợi ý nếu cần.
- Ví dụ minh hoạ (nếu có) phải nằm ngoài đề và không chung cơ chế với lời giải.
- Không dùng các từ "quiz", "test", "exam".
Trả về JSON {"answer": "...", "declined": true|false, "wording_issue": true|false}. wording_issue = true khi câu chữ của đề thật sự mơ hồ.`;

async function ask() {
  const q = $("#ask-text").value.trim();
  if (!q) return;
  const cur = await readJSON("state/current.json");
  if (!cur || cur.status !== "open") throw new Error("Không có đề đang mở.");
  const {data: r} = await gemini(ASK_RULES, `ĐỀ:\n${cur.challenge_md}\n\nCÂU HỎI:\n${q}`, {
    type: "object",
    properties: {answer: {type: "string"}, declined: {type: "boolean"}, wording_issue: {type: "boolean"}},
    required: ["answer", "declined", "wording_issue"],
  });
  $("#ask-out").hidden = false;
  $("#ask-out").innerHTML = md(r.answer);
  if (r.wording_issue && cfg.gh) {
    await appendInbox(`**[Câu chữ mơ hồ — đề ${cur.date}]** ${q}\n\n> ${r.answer.replace(/\n/g, "\n> ")}`);
  }
}

async function appendInbox(text) {
  const cur = (await readText("state/inbox.md")) || "# Hộp thư /discuss\n\nGóp ý từ web; lần chạy hằng tuần trả lời ngay dưới mỗi mục.\n";
  await commit(`Inbox: ${today()}`, [{path: "state/inbox.md", content: cur.replace(/\n*$/, "\n") + `\n## ${today()}\n${text}\n`}]);
  await loadInbox();
}

async function discuss() {
  const t = $("#discuss-text").value.trim();
  if (!t) return;
  await appendInbox(t);
  $("#discuss-text").value = "";
  toast("Đã gửi vào hộp thư. Phiên chạy hằng tuần sẽ trả lời ở đây.");
}

async function loadInbox() {
  const t = await readText("state/inbox.md");
  $("#inbox").innerHTML = t ? md(t) : `<p class="muted">Chưa có góp ý nào.</p>`;
}

// ---------- Navigation & Settings Wiring ----------
function showTab(name, subParam = null) {
  S.activeTab = name;
  document.querySelectorAll(".tab").forEach((b) => {
    const isAct = b.dataset.tab === name;
    b.classList.toggle("active", isAct);
    b.setAttribute("aria-selected", String(isAct));
  });
  for (const n of ["today", "journey", "labs", "talk", "settings"]) {
    $(`#tab-${n}`).hidden = n !== name;
  }
  if (name === "journey") renderJourney();
  if (name === "labs" && window.DMCLabs) window.DMCLabs.render($("#labs-root"), subParam);
  if (name === "talk") loadInbox().catch((e) => toast(e.message));
}

document.querySelectorAll(".tab").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$("#ask-btn").onclick = () => run(ask);
$("#discuss-btn").onclick = () => run(discuss);
$("#inbox-refresh").onclick = () => run(loadInbox);

$("#theme-toggle").onclick = () => {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark" ||
    (!document.documentElement.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
  const next = isDark ? "light" : "dark";
  localStorage.setItem("dmc.theme", next);
  $("#cfg-theme").value = next;
  applyTheme(next);
};

$("#cfg-gh").value = cfg.gh;
$("#cfg-gemini").value = cfg.gemini;
$("#cfg-model").value = localStorage.getItem("dmc.model") || "";
$("#cfg-theme").value = cfg.theme;

$("#cfg-save").onclick = () => {
  const ghVal = $("#cfg-gh").value.trim();
  const gemVal = $("#cfg-gemini").value.trim();
  const mVal = $("#cfg-model").value.trim();
  const tVal = $("#cfg-theme").value;
  ghVal ? localStorage.setItem("dmc.gh", ghVal) : localStorage.removeItem("dmc.gh");
  gemVal ? localStorage.setItem("dmc.gemini", gemVal) : localStorage.removeItem("dmc.gemini");
  mVal ? localStorage.setItem("dmc.model", mVal) : localStorage.removeItem("dmc.model");
  localStorage.setItem("dmc.theme", tVal);
  applyTheme(tVal);
  $("#cfg-msg").textContent = "Đã lưu.";
  toast("Đã lưu cài đặt!");
  showTab("today");
  run(refresh);
};

const cfgDl = $("#cfg-dl-skill");
if (cfgDl) cfgDl.onclick = () => {
  downloadTextFile("SKILL.md", SKILL_MD_CONTENT);
  toast("Đã tải SKILL.md! Vào gemini.google.com → Customize > Skills để tải lên.");
};
const cfgCp = $("#cfg-copy-skill");
if (cfgCp) cfgCp.onclick = () => copyText(SKILL_MD_CONTENT, "Đã copy nội dung SKILL.md!");

// Pure helpers exported for automated unit & parity testing
window.__DMC_TEST__ = {
  normMd, vnDate, daysBetween, b64enc, b64dec, archiveKeyOf,
  currentLevel, roll, dueSkills, rngFrom,
  stripJsonFence, parseSkillJson, aggregateFromQuestions,
  gemini, historyEntry, buildSkillHandoffPrompt,
  SKILL_MD_CONTENT, DOMAINS, S,
};

if (!window.__DMC_NO_AUTO_INIT__) run(refresh);
