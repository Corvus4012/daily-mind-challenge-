#!/usr/bin/env node
/**
 * Automated unit, edge-case, and Python<->JS parity tests for docs/*.js.
 * Runs with plain Node.js (zero external dependencies) and never mutates state/ or pool/.
 *
 * Usage: node test_web.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const REPO = path.dirname(fileURLToPath(import.meta.url));

function makeStubElement() {
  const attrs = new Map();
  return {
    value: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    checked: false,
    dataset: {},
    style: {},
    classList: {toggle() {}, add() {}, remove() {}, contains() { return false; }},
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener() {},
    querySelector() { return makeStubElement(); },
    querySelectorAll() { return []; },
    focus() {},
    select() {},
    click() {},
    closest() { return null; },
  };
}

function loadWebRuntime() {
  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)); },
    removeItem: (k) => { storage.delete(k); },
    clear: () => { storage.clear(); },
  };
  const docEl = makeStubElement();
  const elCache = new Map();
  const document = {
    documentElement: docEl,
    body: {appendChild() {}, removeChild() {}},
    querySelector(sel) {
      if (!elCache.has(sel)) elCache.set(sel, makeStubElement());
      return elCache.get(sel);
    },
    querySelectorAll() { return []; },
    createElement() { return makeStubElement(); },
    addEventListener() {},
  };

  let fetchHandler = async () => {
    throw new Error("Unexpected unmocked fetch call in unit test");
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Intl,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    Error,
    Promise,
    Uint8Array,
    TextEncoder,
    TextDecoder,
    encodeURIComponent,
    decodeURIComponent,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    localStorage,
    document,
    location: {hostname: "localhost", pathname: "/docs/"},
    matchMedia: () => ({matches: false}),
    marked: {parse: (s) => String(s)},
    DOMPurify: {sanitize: (s) => String(s)},
    fetch: (...args) => fetchHandler(...args),
    __DMC_NO_AUTO_INIT__: true,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  for (const rel of ["docs/journey.js", "docs/labs.js", "docs/app.js"]) {
    const code = fs.readFileSync(path.join(REPO, rel), "utf8");
    vm.runInContext(code, ctx, {filename: rel});
  }

  return {
    ctx,
    T: sandbox.__DMC_TEST__,
    J: sandbox.DMCJourney,
    L: sandbox.DMCLabs,
    localStorage,
    setFetch: (fn) => { fetchHandler = fn; },
  };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

const {T, J, localStorage, setFetch} = loadWebRuntime();

console.log("Running Daily Mind Challenge web & parity test suite...");

// 1. normMd (synthetic + real 2026-12-31 archive)
await test("normMd normalizes double-escaped newlines including real 2026-12-31 archive", () => {
  assert.equal(T.normMd("a\\nb\\r\\nc"), "a\nb\nc");
  assert.equal(T.normMd(null), "");
  assert.equal(T.normMd("plain\nmultiline"), "plain\nmultiline");

  const archPath = path.join(REPO, "state/archive/2026-12-31.json");
  const arch = JSON.parse(fs.readFileSync(archPath, "utf8"));
  for (const q of arch.feedback?.questions || []) {
    if (q.explicit_version) {
      const normalized = T.normMd(q.explicit_version);
      assert.ok(!normalized.includes("\\n"), `literal \\n remained in Q${q.label}`);
      assert.ok(normalized.includes("\n"), `expected real newline in Q${q.label}`);
    }
  }
});

// 2. b64enc / b64dec UTF-8, empty, malformed, and 100KB payload (no stack overflow)
await test("b64enc/b64dec handles Vietnamese UTF-8, empty, invalid, and 100KB strings", () => {
  const vn = "Tư duy phản biện — Đáp án mẫu: 100% đúng ý! 🎯";
  assert.equal(T.b64dec(T.b64enc(vn)), vn);
  assert.equal(T.b64dec(""), "");
  assert.equal(T.b64dec(null), "");
  assert.equal(T.b64dec("%%%not-valid-base64%%%"), "");

  const big = "Tiếng Việt dài ".repeat(8000); // > 120KB UTF-8
  assert.ok(big.length > 100000);
  const round = T.b64dec(T.b64enc(big));
  assert.equal(round, big);
});

// 3. Date helpers edge cases
await test("vnDate and daysBetween guard malformed and empty inputs", () => {
  assert.equal(T.vnDate("2026-12-31"), "31/12/2026");
  assert.equal(T.vnDate("bad"), "bad");
  assert.equal(T.vnDate(""), "");
  assert.equal(T.vnDate(null), "");

  assert.equal(T.daysBetween("2026-12-20", "2026-12-31"), 11);
  assert.equal(T.daysBetween("2026-12-31", "2026-12-20"), -11);
  assert.equal(T.daysBetween("invalid", "2026-12-31"), 0);
  assert.equal(T.daysBetween("", ""), 0);
});

// 4. archiveKeyOf & historyEntry multi-extra support
await test("archiveKeyOf and historyEntry preserve multi-extra archive_key", () => {
  assert.equal(T.archiveKeyOf({date: "2026-12-31", extra: false}), "2026-12-31");
  assert.equal(T.archiveKeyOf({date: "2026-12-31", extra: true}), "2026-12-31-extra");
  assert.equal(T.archiveKeyOf({date: "2026-12-31", extra: true, archive_key: "2026-12-31-extra-2"}), "2026-12-31-extra-2");
  assert.equal(J.entryKey({date: "2026-12-31", extra: true, archive_key: "2026-12-31-extra-3"}), "2026-12-31-extra-3");

  const he = T.historyEntry(
    {date: "2026-12-31", domain_id: 1, tag: "reason", level: 3, base_level: 3, format: "fill-in", skills: ["base_rate"], pool_id: "p1", extra: true, archive_key: "2026-12-31-extra-2"},
    {result: "correct", skills_missed: [], notes: "ok"}
  );
  assert.equal(he.archive_key, "2026-12-31-extra-2");
  assert.equal(he.extra, true);
});

// 5. aggregateFromQuestions comprehensive matrix
await test("aggregateFromQuestions covers 1-Q partial regression, 3-Q combos, explore, and case normalization", () => {
  // Critical regression: 1 question with "một phần" MUST be "partial", NOT "correct"
  assert.equal(T.aggregateFromQuestions([{verdict: "một phần"}], "partial", "reason"), "partial");
  assert.equal(T.aggregateFromQuestions([{verdict: "đạt"}], "incorrect", "reason"), "correct");
  assert.equal(T.aggregateFromQuestions([{verdict: "chưa đạt"}], "correct", "reason"), "incorrect");

  // 3-question puzzles
  assert.equal(T.aggregateFromQuestions([{verdict: "đạt"}, {verdict: "đạt"}, {verdict: "đạt"}], "partial", "reason"), "correct");
  assert.equal(T.aggregateFromQuestions([{verdict: "đạt"}, {verdict: "đạt"}, {verdict: "một phần"}], "partial", "reason"), "correct");
  assert.equal(T.aggregateFromQuestions([{verdict: "đạt"}, {verdict: "đạt"}, {verdict: "chưa đạt"}], "correct", "reason"), "partial");
  assert.equal(T.aggregateFromQuestions([{verdict: "một phần"}, {verdict: "một phần"}, {verdict: "chưa đạt"}], "incorrect", "reason"), "partial");
  assert.equal(T.aggregateFromQuestions([{verdict: "một phần"}, {verdict: "chưa đạt"}, {verdict: "chưa đạt"}], "partial", "reason"), "incorrect");
  assert.equal(T.aggregateFromQuestions([{verdict: "đạt"}, {verdict: "chưa đạt"}, {verdict: "chưa đạt"}], "incorrect", "reason"), "partial");

  // Case & whitespace tolerance
  assert.equal(T.aggregateFromQuestions([{verdict: " Đạt "}, {verdict: "Một Phần"}], "incorrect", "reason"), "partial");
  // Explore tag always returns explore
  assert.equal(T.aggregateFromQuestions([{verdict: "chưa đạt"}], "incorrect", "explore"), "explore");
  // Empty questions uses normalized fallback
  assert.equal(T.aggregateFromQuestions([], "Partial", "reason"), "partial");
  assert.equal(T.aggregateFromQuestions([], "unknown", "reason"), "partial");
});

// 6. parseSkillJson multi-block & fallback parsing
await test("parseSkillJson handles plain JSON, multiple fenced blocks, untagged blocks, and prose", () => {
  const sample = {
    tier2_result: "partial",
    agrees_with_tier1: false,
    tier1_audit: "Lớp 1 hơi dễ tính",
    questions: [{label: "1", verdict: "một phần", comment: "Thiếu 1 ý"}],
    skills_missed: ["base_rate"],
    headline: "Gần đúng",
    socratic_prompts: ["Nếu tỉ lệ nền đổi thì sao?"],
    foundation_note: "",
    debrief_note: "Luôn kiểm tra tỉ lệ nền.",
  };

  // Plain JSON
  assert.equal(T.parseSkillJson(JSON.stringify(sample)).tier2_result, "partial");

  // Multiple code blocks before final ```json block (e.g., math/code snippet in critique)
  const multiBlock = [
    "### Phân tích",
    "Công thức mẫu:",
    "```python",
    "p = 0.01 * 0.9 / (0.01 * 0.9 + 0.99 * 0.05)",
    "```",
    "Kết luận cuối cùng:",
    "```json",
    JSON.stringify(sample, null, 2),
    "```",
  ].join("\n");
  assert.equal(T.parseSkillJson(multiBlock).tier2_result, "partial");

  // Untagged fenced block
  const untagged = "Đây là kết quả:\n```\n" + JSON.stringify(sample) + "\n```";
  assert.equal(T.parseSkillJson(untagged).tier1_audit, "Lớp 1 hơi dễ tính");

  // Prose surrounding raw object
  const prose = "Nhận xét ngắn trước.\n" + JSON.stringify(sample) + "\nChúc bạn học tốt!";
  assert.equal(T.parseSkillJson(prose).headline, "Gần đúng");

  // Invalid input throws
  assert.throws(() => T.parseSkillJson("không có json nào ở đây"));
  assert.throws(() => T.parseSkillJson("[1, 2, 3]"));
});

// 7. dueSkills and DMCJourney.computeSkillStatus ignore skipped
await test("dueSkills and DMCJourney.computeSkillStatus ignore skipped entries", () => {
  const hist = [
    {date: "2026-12-01", domain_id: 2, result: "partial", skills: ["base_rate"], skills_missed: ["base_rate"]},
    {date: "2026-12-10", domain_id: 9, result: "skipped", skills: ["base_rate", "unit_choice"], skills_missed: ["unit_choice"]},
  ];
  const due = T.dueSkills(hist, "2026-12-20");
  assert.ok(due.includes("base_rate"), "skipped must not clear base_rate");
  assert.ok(!due.includes("unit_choice"), "skipped must not add unit_choice");

  const status = J.computeSkillStatus(hist, due);
  assert.equal(status.base_rate.status, "due");
  assert.equal(status.unit_choice.status, "unseen");
  assert.equal(status.base_rate.seen, 1);

  // Subsequent correct clears due and moves to mastered
  const histCleared = [
    ...hist,
    {date: "2026-12-21", domain_id: 2, result: "correct", skills: ["base_rate"], skills_missed: []},
  ];
  const due2 = T.dueSkills(histCleared, "2026-12-25");
  assert.equal(due2.length, 0);
  const status2 = J.computeSkillStatus(histCleared, due2);
  assert.equal(status2.base_rate.status, "mastered");
});

// 8. Cross-language parity: Python engine/roll.py & engine/dmc.py vs docs/app.js
await test("Python engine and JS web app match identically on currentLevel and dueSkills", () => {
  const realHist = fs.readFileSync(path.join(REPO, "state/history.jsonl"), "utf8")
    .split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

  const syntheticCases = [
    {name: "real_history", hist: realHist, today: "2026-12-31"},
    {name: "empty", hist: [], today: "2026-12-31"},
    {
      name: "streaks_and_skips",
      today: "2026-12-31",
      hist: [
        {date: "2026-12-01", domain_id: 2, base_level: 3, result: "correct", skills: ["base_rate"], skills_missed: []},
        {date: "2026-12-02", domain_id: 9, base_level: 3, result: "correct", skills: ["unit_choice"], skills_missed: []},
        {date: "2026-12-03", domain_id: 2, base_level: 3, result: "correct", skills: ["sample_bias"], skills_missed: []},
        {date: "2026-12-04", domain_id: 2, base_level: 3, result: "partial", skills: ["base_rate"], skills_missed: ["base_rate"]},
        {date: "2026-12-05", domain_id: 2, base_level: 3, result: "skipped", skills: ["base_rate"], skills_missed: ["base_rate"]},
        {date: "2026-12-06", domain_id: 5, base_level: 3, result: "incorrect", skills: ["proxy_metric"], skills_missed: ["proxy_metric"]},
        {date: "2026-12-07", domain_id: 5, base_level: 3, result: "incorrect", skills: ["goodhart"], skills_missed: ["goodhart"]},
      ],
    },
    {
      name: "explore_and_re_miss",
      today: "2026-12-31",
      hist: [
        {date: "2026-11-01", domain_id: 2, base_level: 3, result: "incorrect", skills: ["bayes_update"], skills_missed: ["bayes_update"]},
        {date: "2026-11-10", domain_id: 2, base_level: 3, result: "correct", skills: ["bayes_update"], skills_missed: []},
        {date: "2026-12-01", domain_id: 2, base_level: 3, result: "partial", skills: ["bayes_update"], skills_missed: ["bayes_update"]},
        {date: "2026-12-05", domain_id: 6, base_level: 3, result: "explore", skills: ["incentive"], skills_missed: []},
      ],
    },
  ];

  const pyScript = `
import json, sys
sys.path.insert(0, "engine")
import roll, dmc
cases = json.loads(sys.argv[1])
out = []
for c in cases:
    h = c["hist"]
    out.append({
        "name": c["name"],
        "level": roll.current_level(h),
        "due": [d["skill"] for d in dmc.due_skills(h, c["today"])],
    })
print(json.dumps(out))
`;
  const pyOut = JSON.parse(execFileSync("python3", ["-c", pyScript, JSON.stringify(syntheticCases)], {
    cwd: REPO,
    encoding: "utf8",
  }));

  for (let i = 0; i < syntheticCases.length; i++) {
    const c = syntheticCases[i];
    const py = pyOut[i];
    assert.equal(T.currentLevel(c.hist), py.level, `currentLevel mismatch on ${c.name}`);
    assert.deepEqual([...T.dueSkills(c.hist, c.today)], py.due, `dueSkills mismatch on ${c.name}`);
  }
});

// 9. Exact sync: SKILL.md and 28/28 skill vocabulary
await test("skills/dmc-judge/SKILL.md matches SKILL_MD_CONTENT byte-for-byte and 28/28 skills sync", () => {
  const skillFile = fs.readFileSync(path.join(REPO, "skills/dmc-judge/SKILL.md"), "utf8");
  assert.equal(T.SKILL_MD_CONTENT, skillFile, "SKILL_MD_CONTENT in docs/app.js drifted from skills/dmc-judge/SKILL.md");

  const pySkills = JSON.parse(execFileSync("python3", ["-c", 'import json, sys; sys.path.insert(0, "engine"); import dmc; print(json.dumps(sorted(dmc.SKILLS.keys())))'], {
    cwd: REPO,
    encoding: "utf8",
  }));
  const jsSkills = Object.keys(J.SKILL_LABEL).sort();
  assert.equal(pySkills.length, 28);
  assert.deepEqual(jsSkills, pySkills, "Skill vocabulary drifted between engine/dmc.py and docs/journey.js");
});

// 10. gemini() fallback resilience (429, empty candidate, malformed JSON, fenced JSON, 400 fast-fail)
await test("gemini() falls back cleanly across 429, empty candidates, and invalid JSON", async () => {
  localStorage.setItem("dmc.gemini", "test-key");
  localStorage.removeItem("dmc.model");

  const mkResp = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    json: async () => body,
  });

  // Scenario A: 429 -> empty candidate -> fenced valid JSON on 3rd model
  localStorage.setItem("dmc.model", "m1, m2, m3");
  let calls = [];
  setFetch(async (url) => {
    calls.push(url);
    if (calls.length === 1) return mkResp(429, "rate limited");
    if (calls.length === 2) return mkResp(200, {candidates: [{finishReason: "SAFETY", content: {parts: []}}]});
    return mkResp(200, {candidates: [{content: {parts: [{text: '```json\n{"ok":true}\n```'}]}}]});
  });
  const resA = await T.gemini("sys", "hi", {type: "object"});
  assert.deepEqual({...resA.data}, {ok: true});
  assert.equal(calls.length, 3);
  localStorage.removeItem("dmc.model");

  // Scenario B: malformed JSON on 1st model -> valid JSON on 2nd model
  calls = [];
  setFetch(async (url) => {
    calls.push(url);
    if (calls.length === 1) return mkResp(200, {candidates: [{content: {parts: [{text: "{broken json"}]}}]});
    return mkResp(200, {candidates: [{content: {parts: [{text: '{"recovered":1}'}]}}]});
  });
  const resB = await T.gemini("sys", "hi", {type: "object"});
  assert.deepEqual({...resB.data}, {recovered: 1});
  assert.equal(calls.length, 2);

  // Scenario C: 400 invalid request throws immediately without retrying remaining models
  calls = [];
  setFetch(async (url) => {
    calls.push(url);
    return mkResp(400, "invalid API key");
  });
  await assert.rejects(() => T.gemini("sys", "hi", null), /400/);
  assert.equal(calls.length, 1);
});

console.log(`\nALL ${passed} WEB & PARITY TESTS PASSED`);
