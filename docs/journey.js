// Thinking Map, Skill Matrix, Learner Profile & Living Notebook (Archive Browser)
(function () {
  "use strict";

  const SKILL_CLUSTERS = [
    {
      name: "Lập luận & Logic",
      skills: [
        ["false_dilemma", "Lưỡng phân giả"],
        ["common_cause", "Nguyên nhân chung"],
        ["hidden_premise", "Tiền đề ngầm"],
        ["consistency_check", "Kiểm tra nhất quán"],
        ["ambiguity_detection", "Phát hiện câu nhiều nghĩa"],
        ["convention_mismatch", "Lệch quy ước"],
        ["self_check", "Tự kiểm bằng kết quả mình"],
      ],
    },
    {
      name: "Xác suất, Số liệu & Thước đo",
      skills: [
        ["base_rate", "Tỉ lệ nền"],
        ["conditional_prob", "Xác suất có điều kiện"],
        ["selection_bias", "Sai lệch chọn mẫu"],
        ["regression_to_mean", "Hồi quy về trung bình"],
        ["absolute_vs_relative", "Tuyệt đối vs tương đối"],
        ["weighted_average", "Trung bình có trọng số"],
        ["unit_choice", "Chọn đơn vị / thước đo"],
        ["nonlinearity", "Quan hệ phi tuyến"],
        ["estimation", "Ước lượng Fermi"],
        ["interpret_result", "Dịch số ra cơ chế"],
      ],
    },
    {
      name: "Kinh tế & Quyết định",
      skills: [
        ["marginal_thinking", "Tư duy biên"],
        ["opportunity_cost", "Chi phí cơ hội"],
        ["incentives", "Động cơ & hành vi"],
        ["adverse_selection", "Thông tin bất cân xứng"],
        ["equilibrium", "Cân bằng bền"],
        ["framing", "Hiệu ứng khung trình bày"],
        ["source_evaluation", "Đánh giá nguồn tin"],
      ],
    },
    {
      name: "Khoa học & Phép thử",
      skills: [
        ["experiment_design", "Thiết kế phép thử"],
        ["confounding", "Biến gây nhiễu"],
        ["causal_inference", "Tương quan vs nhân quả"],
        ["evidence_strength", "Độ mạnh bằng chứng"],
      ],
    },
  ];

  const SKILL_LABEL = Object.fromEntries(SKILL_CLUSTERS.flatMap((c) => c.skills));

  let filter = {domainId: null, skill: null, result: "all", query: ""};

  function entryKey(h) {
    return h.archive_key || (h.date + (h.extra ? "-extra" : ""));
  }

  function computeSkillStatus(hist, dueList) {
    const dueSet = new Set(dueList);
    const stats = {};
    for (const [id] of Object.entries(SKILL_LABEL)) {
      stats[id] = {seen: 0, ok: 0, missed: 0, lastDate: null, lastMissed: false, status: "unseen"};
    }
    for (const h of hist) {
      // Skipped challenges must never count as practicing or mastering skills.
      if (h.result === "skipped") continue;
      const missedSet = new Set(h.skills_missed || []);
      for (const s of h.skills || []) {
        if (!stats[s]) stats[s] = {seen: 0, ok: 0, missed: 0, lastDate: null, lastMissed: false, status: "unseen"};
        stats[s].seen += 1;
        stats[s].lastDate = h.date;
        if (missedSet.has(s)) {
          stats[s].missed += 1;
          stats[s].lastMissed = true;
        } else {
          stats[s].ok += 1;
          stats[s].lastMissed = false;
        }
      }
    }
    for (const [id, st] of Object.entries(stats)) {
      if (dueSet.has(id)) st.status = "due";
      else if (st.seen === 0) st.status = "unseen";
      else if (!st.lastMissed && st.ok >= 1) st.status = "mastered";
      else st.status = "practicing";
    }
    return stats;
  }

  function render(container, ctx, callbacks) {
    const {hist, due, baseLevel, lessonsMd, domains, resultLabel, vnDate, esc, md} = ctx;
    const completed = hist.filter((h) => h.result !== "skipped");
    const graded = hist.filter((h) => ["correct", "partial", "incorrect"].includes(h.result));
    const correctCount = graded.filter((h) => h.result === "correct").length;
    const skillStats = computeSkillStatus(hist, due);
    const masteredCount = Object.values(skillStats).filter((s) => s.status === "mastered").length;
    const totalSkills = Object.keys(SKILL_LABEL).length;

    const byDomain = {};
    for (const id of Object.keys(domains)) byDomain[id] = {correct: 0, partial: 0, incorrect: 0, total: 0};
    for (const h of graded) {
      if (!byDomain[h.domain_id]) continue;
      byDomain[h.domain_id][h.result] = (byDomain[h.domain_id][h.result] || 0) + 1;
      byDomain[h.domain_id].total += 1;
    }
    const maxDomainTotal = Math.max(1, ...Object.values(byDomain).map((d) => d.total));

    const profileRaw = (lessonsMd || "").split("## Hồ sơ người học")[1]?.split("## Ghi chú hệ thống")[0]?.trim() || "";
    const pillCls = (r) => r === "correct" ? "pill-ok" : r === "partial" ? "pill-warn" : r === "incorrect" ? "pill-bad" : "pill-muted";

    container.innerHTML = `
      <div class="stats-strip">
        <div class="stat-tile">
          <div class="stat-value">${completed.length}</div>
          <div class="stat-label">Bài luyện đã hoàn thành${hist.length > completed.length ? ` (+${hist.length - completed.length} bỏ qua)` : ""}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">Level ${baseLevel}</div>
          <div class="stat-label">Level nền hiện tại</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:var(--ok)">${masteredCount}/${totalSkills}</div>
          <div class="stat-label">Kỹ năng đã thể hiện vững</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value" style="color:${due.length ? "var(--warm)" : "var(--ok)"}">${due.length}</div>
          <div class="stat-label">Kỹ năng đến hạn ôn lại</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${graded.length ? Math.round((correctCount / graded.length) * 100) : 0}%</div>
          <div class="stat-label">Tỉ lệ đạt (${correctCount}/${graded.length})</div>
        </div>
      </div>

      <!-- 28-SKILL MATRIX -->
      <div class="card">
        <div class="section-head">
          <h2>Bản đồ 28 Kỹ năng Tư duy</h2>
          <div class="legend-row" style="margin:0">
            <span><i class="legend-swatch" style="background:var(--ok)"></i>Vững</span>
            <span><i class="legend-swatch" style="background:var(--warm)"></i>Đến hạn ôn</span>
            <span><i class="legend-swatch" style="background:var(--warn)"></i>Đang luyện</span>
            <span><i class="legend-swatch" style="background:var(--line-strong)"></i>Chưa chạm</span>
          </div>
        </div>
        <p class="muted">Bấm vào bất kỳ kỹ năng nào để lọc toàn bộ các bài đã luyện kỹ năng đó ở Sổ bài học bên dưới.</p>
        ${SKILL_CLUSTERS.map((cl) => `
          <div class="skill-cluster">
            <div class="skill-cluster-title">${esc(cl.name)}</div>
            <div class="skill-grid">
              ${cl.skills.map(([id, label]) => {
                const st = skillStats[id] || {status: "unseen", seen: 0};
                return `<button type="button" class="skill-chip status-${st.status} ${filter.skill === id ? "active" : ""}" data-skill="${id}" title="${esc(label)} · ${st.seen} bài">
                  <span class="skill-dot dot-${st.status}"></span>
                  <span>${esc(label)}</span>
                  ${st.seen ? `<span class="muted small">${st.seen}</span>` : ""}
                </button>`;
              }).join("")}
            </div>
          </div>
        `).join("")}
      </div>

      <!-- 12 DOMAINS -->
      <div class="card">
        <div class="section-head">
          <h2>Phân bố 12 Lĩnh vực</h2>
          <span class="muted small">Bấm vào lĩnh vực để lọc</span>
        </div>
        <div class="domain-list">
          ${Object.entries(domains).map(([idStr, name]) => {
            const id = Number(idStr), d = byDomain[id];
            const okW = (d.correct / maxDomainTotal) * 100;
            const warnW = (d.partial / maxDomainTotal) * 100;
            const badW = (d.incorrect / maxDomainTotal) * 100;
            return `<div class="domain-row ${filter.domainId === id ? "active" : ""}" data-domain="${id}">
              <div class="domain-row-top">
                <span>${id}. ${esc(name)}</span>
                <span class="muted small mono">${d.correct}✓ ${d.partial}~ ${d.incorrect ? d.incorrect + "✕" : ""}</span>
              </div>
              <div class="bar-track">
                <div class="bar-seg-ok" style="width:${okW}%"></div>
                <div class="bar-seg-warn" style="width:${warnW}%"></div>
                <div class="bar-seg-bad" style="width:${badW}%"></div>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>

      <!-- LEARNER PROFILE (from lessons.md) -->
      ${profileRaw ? `
      <div class="card">
        <details>
          <summary style="cursor:pointer;font-family:var(--font-serif);font-size:1.15rem;font-weight:600;">
            Hồ sơ tư duy cá nhân &amp; Mẫu lặp (từ <code>state/lessons.md</code>)
          </summary>
          <div class="prose" style="margin-top:14px">${md(profileRaw)}</div>
        </details>
      </div>` : ""}

      <!-- LIVING NOTEBOOK & ARCHIVE -->
      <div class="card" id="notebook-card">
        <div class="section-head">
          <h2>Sổ Bài học sống &amp; Kho lưu trữ</h2>
          <span class="pill pill-muted" id="nb-count"></span>
        </div>

        <div class="filter-bar">
          <input id="nb-search" type="search" placeholder="Tìm theo ghi chú, lĩnh vực, kỹ năng…" value="${esc(filter.query)}">
          <select id="nb-result">
            <option value="all" ${filter.result === "all" ? "selected" : ""}>Mọi kết quả</option>
            <option value="correct" ${filter.result === "correct" ? "selected" : ""}>Đạt</option>
            <option value="partial" ${filter.result === "partial" ? "selected" : ""}>Đúng một phần</option>
            <option value="incorrect" ${filter.result === "incorrect" ? "selected" : ""}>Chưa đạt</option>
            <option value="explore" ${filter.result === "explore" ? "selected" : ""}>Explore</option>
            <option value="skipped" ${filter.result === "skipped" ? "selected" : ""}>Bỏ qua</option>
          </select>
          <button type="button" class="ghost sm" id="nb-clear" hidden>Xoá bộ lọc</button>
        </div>

        <div id="nb-active-filters" class="row" style="margin-top:0;margin-bottom:12px" hidden></div>
        <div id="nb-list"></div>
      </div>
    `;

    // Surgical update of ONLY the notebook list & active chip states — keeps #nb-search focused & preserves Vietnamese IME!
    function updateNotebook() {
      const filtered = [...hist].reverse().filter((h) => {
        if (filter.domainId && h.domain_id !== filter.domainId) return false;
        if (filter.skill && !(h.skills || []).includes(filter.skill)) return false;
        if (filter.result !== "all" && h.result !== filter.result) return false;
        if (filter.query) {
          const q = filter.query.toLowerCase();
          const skillLabels = (h.skills || []).map((s) => SKILL_LABEL[s] || s).join(" ");
          const hay = `${h.date} ${vnDate(h.date)} ${domains[h.domain_id] || ""} ${h.notes || ""} ${(h.skills || []).join(" ")} ${skillLabels}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      container.querySelectorAll("[data-skill]").forEach((el) => {
        el.classList.toggle("active", filter.skill === el.dataset.skill);
      });
      container.querySelectorAll("[data-domain]").forEach((el) => {
        el.classList.toggle("active", filter.domainId === Number(el.dataset.domain));
      });

      const countEl = container.querySelector("#nb-count");
      if (countEl) countEl.textContent = `${filtered.length} / ${hist.length} bài`;

      const hasFilter = Boolean(filter.domainId || filter.skill || filter.result !== "all" || filter.query);
      const clrBtn = container.querySelector("#nb-clear");
      if (clrBtn) clrBtn.hidden = !hasFilter;

      const pillsWrap = container.querySelector("#nb-active-filters");
      if (pillsWrap) {
        if (filter.domainId || filter.skill) {
          pillsWrap.hidden = false;
          pillsWrap.innerHTML =
            (filter.domainId ? `<span class="pill pill-accent">Lĩnh vực: ${esc(domains[filter.domainId])}</span>` : "") +
            (filter.skill ? `<span class="pill pill-warm">Kỹ năng: ${esc(SKILL_LABEL[filter.skill] || filter.skill)}</span>` : "");
        } else {
          pillsWrap.hidden = true;
          pillsWrap.innerHTML = "";
        }
      }

      const listEl = container.querySelector("#nb-list");
      if (!listEl) return;
      listEl.innerHTML = filtered.length ? filtered.map((h, idx) => {
        const key = entryKey(h);
        const skillsHtml = (h.skills || []).map((s) => {
          const isMissed = (h.skills_missed || []).includes(s);
          return `<span class="pill ${isMissed ? "pill-warm" : "pill-muted"}">${esc(SKILL_LABEL[s] || s)}${isMissed ? " · ôn" : ""}</span>`;
        }).join("");
        return `
          <article class="archive-item" data-archive="${esc(key)}" data-pool="${esc(h.pool_id || "")}" data-idx="${idx}">
            <div class="archive-item-head">
              <div class="meta-pills">
                <strong>${vnDate(h.date)}${h.extra ? " (thêm)" : ""}</strong>
                <span class="pill ${pillCls(h.result)}">${esc(resultLabel[h.result] || h.result)}</span>
                <span class="pill pill-muted">${esc(domains[h.domain_id] || "")}</span>
                <span class="pill pill-muted">L${h.level}</span>
                ${h.hints_used ? `<span class="muted small">${h.hints_used} gợi ý</span>` : ""}
              </div>
              <span class="small" style="color:var(--accent)">Xem chi tiết →</span>
            </div>
            ${h.notes ? `<p class="archive-note">${esc(h.notes)}</p>` : ""}
            <div class="meta-pills">${skillsHtml}</div>
          </article>
        `;
      }).join("") : `<p class="muted">Không có bài nào khớp bộ lọc hiện tại.</p>`;

      listEl.querySelectorAll("[data-archive]").forEach((el) => {
        el.onclick = () => {
          const idx = Number(el.dataset.idx);
          const entry = filtered[idx];
          if (entry) callbacks.openArchive(entry);
        };
      });
    }

    // Wire static controls once (no full DOM teardown on search!)
    container.querySelectorAll("[data-skill]").forEach((el) => {
      el.onclick = () => {
        const s = el.dataset.skill;
        filter.skill = filter.skill === s ? null : s;
        updateNotebook();
      };
    });
    container.querySelectorAll("[data-domain]").forEach((el) => {
      el.onclick = () => {
        const d = Number(el.dataset.domain);
        filter.domainId = filter.domainId === d ? null : d;
        updateNotebook();
      };
    });
    container.querySelector("#nb-search").oninput = (e) => {
      filter.query = e.target.value;
      updateNotebook();
    };
    container.querySelector("#nb-result").onchange = (e) => {
      filter.result = e.target.value;
      updateNotebook();
    };
    container.querySelector("#nb-clear").onclick = () => {
      filter = {domainId: null, skill: null, result: "all", query: ""};
      container.querySelector("#nb-search").value = "";
      container.querySelector("#nb-result").value = "all";
      updateNotebook();
    };

    updateNotebook();
  }

  window.DMCJourney = {SKILL_LABEL, SKILL_CLUSTERS, computeSkillStatus, entryKey, render};
})();
