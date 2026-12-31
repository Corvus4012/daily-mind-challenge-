// Interactive Thinking Labs for Daily Mind Challenge
// Four visual, hands-on simulators grounded in the user's own learning patterns.
(function () {
  "use strict";

  const LABS = [
    {
      id: "base-rate",
      title: "Tỉ lệ nền & Sàng lọc 2 tầng",
      tag: "Xác suất",
      skills: ["base_rate", "conditional_prob", "absolute_vs_relative"],
      desc: "Kéo tỉ lệ mắc ban đầu và độ chính xác xét nghiệm để thấy vì sao số dương tính nhầm có thể áp đảo ca bệnh thật — và phép đổi giữa sàng lọc 1 tầng và 2 tầng.",
    },
    {
      id: "marginal",
      title: "Tư duy biên & Ngoại tác giao thông",
      tag: "Kinh tế vi mô",
      skills: ["marginal_thinking", "equilibrium", "incentives", "nonlinearity"],
      desc: "Mỗi xe tự chọn đường nhanh nhất cho riêng mình, nhưng lại làm chậm toàn bộ xe khác trên đường đó. Quan sát khoảng cách giữa Cân bằng Nash và Tối ưu Xã hội.",
    },
    {
      id: "simpson",
      title: "Nghịch lý Simpson & Trọng số nhóm",
      tag: "Thống kê & Mẫu",
      skills: ["weighted_average", "selection_bias", "unit_choice", "confounding"],
      desc: "Trường A có thể thắng Trường B ở từng nhóm nhỏ, nhưng thua khi gộp chung — chỉ vì cơ cấu nhóm khác nhau.",
    },
    {
      id: "randomize",
      title: "Bốc thăm ngẫu nhiên vs Chia cứng",
      tag: "Thiết kế phép thử",
      skills: ["experiment_design", "confounding", "causal_inference", "evidence_strength"],
      desc: "Khi có yếu tố nhiễu không đo được (như động lực hay độ phì đất), chia cứng hoặc cân bằng tay vẫn để lọt lệch. Thử so sánh trực tiếp qua mô phỏng 200 lượt.",
    },
  ];

  const fmt = (n, d = 0) => Number(n).toLocaleString("vi-VN", {maximumFractionDigits: d, minimumFractionDigits: d});

  function labForSkills(skills) {
    if (!skills || !skills.length) return null;
    for (const lab of LABS) {
      if (lab.skills.some((s) => skills.includes(s))) return lab;
    }
    return null;
  }

  let currentLab = "base-rate";
  let rootEl = null;

  function render(container, initialLabId) {
    rootEl = container;
    if (initialLabId && LABS.some((l) => l.id === initialLabId)) {
      currentLab = initialLabId;
    }
    const active = LABS.find((l) => l.id === currentLab) || LABS[0];
    container.innerHTML = `
      <div class="card">
        <div class="section-head">
          <h2>Phòng Mô phỏng Tư duy</h2>
          <span class="pill pill-accent">Kéo thông số · Cảm cơ chế</span>
        </div>
        <p class="muted">Các mô hình tương tác được thiết kế trực tiếp từ những cơ chế cốt lõi trong hành trình luyện tập của bạn.</p>
        <div class="lab-nav" role="tablist">
          ${LABS.map((l) => `<button type="button" class="lab-tab ${l.id === active.id ? "active" : ""}" data-lab="${l.id}">${l.title}</button>`).join("")}
        </div>
      </div>
      <div id="lab-stage"></div>
    `;
    container.querySelectorAll(".lab-tab").forEach((b) => {
      b.onclick = () => {
        currentLab = b.dataset.lab;
        render(container, currentLab);
      };
    });
    const stage = container.querySelector("#lab-stage");
    if (active.id === "base-rate") renderBaseRate(stage, active);
    else if (active.id === "marginal") renderMarginal(stage, active);
    else if (active.id === "simpson") renderSimpson(stage, active);
    else if (active.id === "randomize") renderRandomize(stage, active);
  }

  // ---------- LAB 1: Base Rate & Two-Stage Screening ----------
  function renderBaseRate(stage, meta) {
    const st = {pop: 100000, prev: 1.0, sensA: 90, fprA: 5, useB: true, sensB: 80, fprB: 2};

    stage.innerHTML = `
      <div class="card">
        <div class="section-head">
          <h2>${meta.title}</h2>
          <span class="pill pill-muted">Dựa trên bài 29/11</span>
        </div>
        <p class="muted">${meta.desc}</p>
        <div class="lab-grid" style="margin-top:16px">
          <div>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ lệ mắc bệnh trong dân số (tỉ lệ nền)</span><span class="slider-val" id="br-prev-v"></span></div>
              <input id="br-prev" type="range" min="0.2" max="20" step="0.2" value="${st.prev}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Xét nghiệm A — Độ nhạy (phát hiện người bệnh)</span><span class="slider-val" id="br-sensA-v"></span></div>
              <input id="br-sensA" type="range" min="50" max="99" step="1" value="${st.sensA}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Xét nghiệm A — Dương tính nhầm (ở người khoẻ)</span><span class="slider-val" id="br-fprA-v"></span></div>
              <input id="br-fprA" type="range" min="0.5" max="20" step="0.5" value="${st.fprA}">
            </div>
            <label style="display:flex;align-items:center;gap:8px;margin:14px 0 10px;cursor:pointer;font-weight:500;">
              <input id="br-useB" type="checkbox" checked style="width:auto;margin:0;"> Bật xét nghiệm tầng 2 (B) cho người dương tính A
            </label>
            <div id="br-b-controls">
              <div class="slider-group">
                <div class="slider-head"><span>Xét nghiệm B — Độ nhạy</span><span class="slider-val" id="br-sensB-v"></span></div>
                <input id="br-sensB" type="range" min="50" max="99" step="1" value="${st.sensB}">
              </div>
              <div class="slider-group">
                <div class="slider-head"><span>Xét nghiệm B — Dương tính nhầm</span><span class="slider-val" id="br-fprB-v"></span></div>
                <input id="br-fprB" type="range" min="0.5" max="15" step="0.5" value="${st.fprB}">
              </div>
            </div>
            <div class="row">
              <button type="button" class="secondary sm" id="br-preset-1">Mẫu 29/11 (nền 1%)</button>
              <button type="button" class="secondary sm" id="br-preset-rare">Bệnh hiếm (nền 0,2%)</button>
              <button type="button" class="secondary sm" id="br-preset-high">Nhóm nguy cơ (nền 15%)</button>
            </div>
          </div>
          <div id="br-out"></div>
        </div>
      </div>
    `;

    const bind = (id, key, isBool = false) => {
      const el = stage.querySelector(id);
      el.oninput = () => {
        st[key] = isBool ? el.checked : Number(el.value);
        update();
      };
    };
    bind("#br-prev", "prev");
    bind("#br-sensA", "sensA");
    bind("#br-fprA", "fprA");
    bind("#br-useB", "useB", true);
    bind("#br-sensB", "sensB");
    bind("#br-fprB", "fprB");

    const setPreset = (prev, sensA, fprA, resetB = false) => {
      st.prev = prev; st.sensA = sensA; st.fprA = fprA;
      stage.querySelector("#br-prev").value = prev;
      stage.querySelector("#br-sensA").value = sensA;
      stage.querySelector("#br-fprA").value = fprA;
      if (resetB) {
        st.useB = true; st.sensB = 80; st.fprB = 2;
        stage.querySelector("#br-useB").checked = true;
        stage.querySelector("#br-sensB").value = 80;
        stage.querySelector("#br-fprB").value = 2;
      }
      update();
    };
    stage.querySelector("#br-preset-1").onclick = () => setPreset(1.0, 90, 5, true);
    stage.querySelector("#br-preset-rare").onclick = () => setPreset(0.2, 95, 5);
    stage.querySelector("#br-preset-high").onclick = () => setPreset(15, 90, 5);

    function update() {
      stage.querySelector("#br-prev-v").textContent = `${fmt(st.prev, 1)}%`;
      stage.querySelector("#br-sensA-v").textContent = `${st.sensA}%`;
      stage.querySelector("#br-fprA-v").textContent = `${fmt(st.fprA, 1)}%`;
      stage.querySelector("#br-sensB-v").textContent = `${st.sensB}%`;
      stage.querySelector("#br-fprB-v").textContent = `${fmt(st.fprB, 1)}%`;
      stage.querySelector("#br-b-controls").style.opacity = st.useB ? "1" : "0.4";
      stage.querySelector("#br-sensB").disabled = !st.useB;
      stage.querySelector("#br-fprB").disabled = !st.useB;

      const sick = st.pop * (st.prev / 100);
      const healthy = st.pop - sick;
      const tpA = sick * (st.sensA / 100);
      const fnA = sick - tpA;
      const fpA = healthy * (st.fprA / 100);
      const posA = tpA + fpA;
      const ppvA = posA > 0 ? (tpA / posA) * 100 : 0;

      const tpB = tpA * (st.sensB / 100);
      const fnB = tpA - tpB;
      const fpB = fpA * (st.fprB / 100);
      const posB = tpB + fpB;
      const ppvB = posB > 0 ? (tpB / posB) * 100 : 0;

      const avoidedFP = fpA - fpB;
      const extraFN = fnB;
      const tradeoff = extraFN > 0 ? avoidedFP / extraFN : Infinity;
      const tradeoffText = Number.isFinite(tradeoff) ? `${fmt(tradeoff, 1)}` : "∞";

      // Waffle grid of 200 cells showing composition of Positive group (A+ or A+&B+)
      const ratio = (st.useB ? ppvB : ppvA) / 100;
      const trueCells = Math.round(ratio * 200);
      let cells = "";
      for (let i = 0; i < 200; i++) {
        const bg = i < trueCells ? "var(--ok)" : "var(--bad)";
        cells += `<div class="matrix-cell" style="background:${bg};opacity:${i < trueCells ? "0.9" : "0.45"}"></div>`;
      }

      stage.querySelector("#br-out").innerHTML = `
        <div class="lab-metrics">
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--accent)">${fmt(ppvA, 1)}%</div>
            <div class="lab-metric-label">Thật sự bệnh khi A+ (${fmt(tpA)}/${fmt(posA)})</div>
          </div>
          ${st.useB ? `
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--ok)">${fmt(ppvB, 1)}%</div>
            <div class="lab-metric-label">Thật sự bệnh khi A+ &amp; B+ (${fmt(tpB)}/${fmt(posB)})</div>
          </div>` : ""}
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--warm)">${fmt(st.useB ? fnA + fnB : fnA)}</div>
            <div class="lab-metric-label">Ca bệnh bị bỏ sót / ${fmt(sick)} ca bệnh</div>
          </div>
        </div>
        <div class="small muted">Trong nhóm nhận kết luận dương tính (${st.useB ? "cả A và B" : "chỉ A"}), 200 ô minh hoạ tỉ lệ thật vs nhầm:</div>
        <div class="dot-matrix" aria-label="Biểu đồ lưới tỉ lệ dương tính thật và nhầm">${cells}</div>
        <div class="legend-row">
          <span><i class="legend-swatch" style="background:var(--ok)"></i>Dương tính thật (${fmt(st.useB ? ppvB : ppvA, 1)}%)</span>
          <span><i class="legend-swatch" style="background:var(--bad);opacity:0.55"></i>Dương tính nhầm (${fmt(100 - (st.useB ? ppvB : ppvA), 1)}%)</span>
        </div>
        ${st.useB ? `
        <div class="callout callout-warm">
          <strong>Phép đánh đổi trực tiếp (P1 → P2):</strong> Thêm tầng B giúp tránh <strong>${fmt(avoidedFP)}</strong> ca điều trị nhầm, nhưng làm tăng thêm <strong>${fmt(extraFN)}</strong> ca bệnh bị bỏ sót (tỉ lệ đổi ≈ <strong>${tradeoffText} : 1</strong>). Chỉ khi hại của 1 ca bỏ sót nặng hơn ~<strong>${tradeoffText} lần</strong> hại của 1 ca điều trị nhầm thì P1 mới hợp lý hơn P2.
        </div>` : `
        <div class="callout callout-accent">
          <strong>Cơ chế:</strong> Trong <strong>${fmt(st.pop)}</strong> người có ${fmt(sick)} người bệnh và ${fmt(healthy)} người khoẻ. Khi tỉ lệ nền thấp, nhóm người khoẻ lớn áp đảo nên dù tỉ lệ báo nhầm nhỏ (${fmt(st.fprA, 1)}%), số ca nhầm vẫn là <strong>${fmt(fpA)}</strong> người.
        </div>`}
      `;
    }
    update();
  }

  // ---------- LAB 2: Marginal Thinking & Traffic Externality ----------
  function renderMarginal(stage, meta) {
    const st = {N: 3000, a0: 5, slope: 100, bFixed: 25, x: 2000};

    stage.innerHTML = `
      <div class="card">
        <div class="section-head">
          <h2>${meta.title}</h2>
          <span class="pill pill-muted">Dựa trên bài 24/11</span>
        </div>
        <p class="muted">${meta.desc}</p>
        <div class="lab-grid" style="margin-top:16px">
          <div>
            <div class="slider-group">
              <div class="slider-head"><span>Số xe chọn Đường A (x trong tổng 3.000 xe)</span><span class="slider-val" id="mg-x-v"></span></div>
              <input id="mg-x" type="range" min="0" max="3000" step="50" value="${st.x}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Thời gian cố định của Đường B</span><span class="slider-val" id="mg-b-v"></span></div>
              <input id="mg-b" type="range" min="15" max="40" step="1" value="${st.bFixed}">
            </div>
            <div class="row">
              <button type="button" class="secondary sm" id="mg-nash">Nhảy tới Cân bằng Nash</button>
              <button type="button" class="warm sm" id="mg-opt">Nhảy tới Tối ưu Xã hội</button>
            </div>
            <div class="callout callout-accent" style="margin-top:14px">
              <strong>Công thức mô hình:</strong><br>
              • Đường A: <code>t_A(x) = 5 + x / 100</code> phút/xe<br>
              • Đường B: <code>t_B = <span id="mg-b-formula">${st.bFixed}</span></code> phút/xe (không phụ thuộc số xe)<br>
              • <strong>Tổng số phút của cả 3.000 xe:</strong> <code>T(x) = x·t_A(x) + (3000 − x)·t_B</code>
            </div>
          </div>
          <div id="mg-out"></div>
        </div>
      </div>
    `;

    const xInput = stage.querySelector("#mg-x");
    const bInput = stage.querySelector("#mg-b");

    const calc = (x, b) => {
      const tA = st.a0 + x / st.slope;
      const total = x * tA + (st.N - x) * b;
      const avg = total / st.N;
      const ext = x / st.slope; // extra minutes imposed on the other x cars by +1 car
      const marginalSocialA = tA + ext;
      return {tA, total, avg, ext, marginalSocialA};
    };

    const nashX = () => Math.max(0, Math.min(st.N, Math.round((st.bFixed - st.a0) * st.slope)));
    const optX = () => Math.max(0, Math.min(st.N, Math.round(((st.bFixed - st.a0) * st.slope) / 2)));

    xInput.oninput = () => { st.x = Number(xInput.value); update(); };
    bInput.oninput = () => { st.bFixed = Number(bInput.value); update(); };
    stage.querySelector("#mg-nash").onclick = () => { st.x = nashX(); xInput.value = st.x; update(); };
    stage.querySelector("#mg-opt").onclick = () => { st.x = optX(); xInput.value = st.x; update(); };

    function update() {
      stage.querySelector("#mg-x-v").textContent = `${fmt(st.x)} xe (B: ${fmt(st.N - st.x)} xe)`;
      stage.querySelector("#mg-b-v").textContent = `${st.bFixed} phút`;
      const fEl = stage.querySelector("#mg-b-formula");
      if (fEl) fEl.textContent = String(st.bFixed);

      const cur = calc(st.x, st.bFixed);
      const xN = nashX(), xO = optX();
      const optC = calc(xO, st.bFixed);
      const nashC = calc(xN, st.bFixed);

      // Build clean SVG curve of Total Minutes T(x)
      const W = 420, H = 170, pad = 28;
      const pts = [];
      let minT = Infinity, maxT = -Infinity;
      for (let xi = 0; xi <= st.N; xi += 100) {
        const ti = calc(xi, st.bFixed).total;
        pts.push([xi, ti]);
        if (ti < minT) minT = ti;
        if (ti > maxT) maxT = ti;
      }
      const span = Math.max(1, maxT - minT);
      const sx = (x) => pad + (x / st.N) * (W - pad * 2);
      const sy = (t) => H - pad - ((t - minT) / span) * (H - pad * 2);
      const pathD = pts.map(([xi, ti], i) => `${i === 0 ? "M" : "L"}${sx(xi).toFixed(1)},${sy(ti).toFixed(1)}`).join(" ");

      const svg = `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;margin-top:8px;">
          <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
          <line x1="${sx(xO)}" y1="${pad - 6}" x2="${sx(xO)}" y2="${H - pad}" stroke="var(--ok)" stroke-dasharray="4 3" stroke-width="1.5"/>
          <circle cx="${sx(xO)}" cy="${sy(optC.total)}" r="4.5" fill="var(--ok)"/>
          <text x="${sx(xO) + 5}" y="${pad + 4}" font-size="10" fill="var(--ok)">Tối ưu (${fmt(xO)})</text>

          <line x1="${sx(xN)}" y1="${pad - 6}" x2="${sx(xN)}" y2="${H - pad}" stroke="var(--warn)" stroke-dasharray="4 3" stroke-width="1.5"/>
          <circle cx="${sx(xN)}" cy="${sy(nashC.total)}" r="4.5" fill="var(--warn)"/>
          <text x="${Math.min(W - 86, sx(xN) + 5)}" y="${pad + 18}" font-size="10" fill="var(--warn)">Nash (${fmt(xN)})</text>

          <circle cx="${sx(st.x)}" cy="${sy(cur.total)}" r="6" fill="var(--warm)" stroke="var(--surface)" stroke-width="2"/>
          <text x="${pad}" y="${H - 8}" font-size="10" fill="var(--muted)">x = 0</text>
          <text x="${W - pad - 48}" y="${H - 8}" font-size="10" fill="var(--muted)">x = 3.000</text>
        </svg>
      `;

      stage.querySelector("#mg-out").innerHTML = `
        <div class="lab-metrics">
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--accent)">${fmt(cur.tA, 1)} ph</div>
            <div class="lab-metric-label">Mỗi xe trên A (B: ${st.bFixed} ph)</div>
          </div>
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--warm)">${fmt(cur.total)} ph</div>
            <div class="lab-metric-label"><strong>Tổng thời gian 3.000 xe</strong> (TB ${fmt(cur.avg, 2)} ph)</div>
          </div>
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--bad)">+${fmt(cur.ext, 1)} ph</div>
            <div class="lab-metric-label">Ngoại tác khi thêm 1 xe vào A</div>
          </div>
        </div>
        <div class="small muted">Đồ thị <strong>tổng số phút cả 3.000 xe</strong> theo số xe trên Đường A:</div>
        ${svg}
        <div class="callout ${st.x === xO ? "callout-ok" : "callout-warm"}">
          <strong>Lập luận biên tại x = ${fmt(st.x)}:</strong> Thêm 1 xe sang A tốn bản thân nó <strong>${fmt(cur.tA, 1)} phút</strong>, và làm chậm <strong>${fmt(st.x)} xe khác</strong> thêm 1/100 phút mỗi xe (= <strong>+${fmt(cur.ext, 1)} phút ngoại tác</strong>). Tổng chi phí xã hội của xe đó là <strong>${fmt(cur.marginalSocialA, 1)} phút</strong> so với <strong>${st.bFixed} phút</strong> nếu đi Đường B.
          ${cur.marginalSocialA < st.bFixed ? "→ Chuyển thêm xe sang A vẫn làm giảm tổng thời gian." : cur.marginalSocialA > st.bFixed ? "→ Đường A đã quá tải so với tối ưu xã hội; chuyển bớt xe sang B sẽ tiết kiệm tổng thời gian." : "→ Đúng điểm Tối ưu Xã hội!"}
        </div>
      `;
    }
    update();
  }

  // ---------- LAB 3: Simpson's Paradox & Weighted Average ----------
  function renderSimpson(stage, meta) {
    const st = {aEasyN: 20, aEasyP: 90, aHardN: 80, aHardP: 60, bEasyN: 80, bEasyP: 85, bHardN: 20, bHardP: 50};

    stage.innerHTML = `
      <div class="card">
        <div class="section-head">
          <h2>${meta.title}</h2>
          <span class="pill pill-muted">Dựa trên bài 31/10 &amp; 24/10</span>
        </div>
        <p class="muted">${meta.desc}</p>
        <div class="lab-grid" style="margin-top:16px">
          <div>
            <div class="row" style="margin-top:0;margin-bottom:12px;">
              <button type="button" class="warm sm" id="sp-paradox">Bật Nghịch lý Simpson</button>
              <button type="button" class="secondary sm" id="sp-balanced">Cơ cấu bằng nhau (50/50)</button>
            </div>
            <h3>Trường A</h3>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ trọng học sinh Nhóm Cơ bản (còn lại là Nâng cao)</span><span class="slider-val" id="sp-aen-v"></span></div>
              <input id="sp-aen" type="range" min="10" max="90" step="5" value="${st.aEasyN}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ lệ đạt — Nhóm Cơ bản</span><span class="slider-val" id="sp-aep-v"></span></div>
              <input id="sp-aep" type="range" min="30" max="100" step="1" value="${st.aEasyP}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ lệ đạt — Nhóm Nâng cao</span><span class="slider-val" id="sp-ahp-v"></span></div>
              <input id="sp-ahp" type="range" min="20" max="95" step="1" value="${st.aHardP}">
            </div>

            <h3>Trường B</h3>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ trọng học sinh Nhóm Cơ bản</span><span class="slider-val" id="sp-ben-v"></span></div>
              <input id="sp-ben" type="range" min="10" max="90" step="5" value="${st.bEasyN}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ lệ đạt — Nhóm Cơ bản</span><span class="slider-val" id="sp-bep-v"></span></div>
              <input id="sp-bep" type="range" min="30" max="100" step="1" value="${st.bEasyP}">
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Tỉ lệ đạt — Nhóm Nâng cao</span><span class="slider-val" id="sp-bhp-v"></span></div>
              <input id="sp-bhp" type="range" min="20" max="95" step="1" value="${st.bHardP}">
            </div>
          </div>
          <div id="sp-out"></div>
        </div>
      </div>
    `;

    const bind = (id, key) => {
      const el = stage.querySelector(id);
      el.oninput = () => {
        st[key] = Number(el.value);
        st.aHardN = 100 - st.aEasyN;
        st.bHardN = 100 - st.bEasyN;
        update();
      };
    };
    bind("#sp-aen", "aEasyN"); bind("#sp-aep", "aEasyP"); bind("#sp-ahp", "aHardP");
    bind("#sp-ben", "bEasyN"); bind("#sp-bep", "bEasyP"); bind("#sp-bhp", "bHardP");

    const apply = (vals) => {
      Object.assign(st, vals);
      st.aHardN = 100 - st.aEasyN; st.bHardN = 100 - st.bEasyN;
      stage.querySelector("#sp-aen").value = st.aEasyN;
      stage.querySelector("#sp-aep").value = st.aEasyP;
      stage.querySelector("#sp-ahp").value = st.aHardP;
      stage.querySelector("#sp-ben").value = st.bEasyN;
      stage.querySelector("#sp-bep").value = st.bEasyP;
      stage.querySelector("#sp-bhp").value = st.bHardP;
      update();
    };
    stage.querySelector("#sp-paradox").onclick = () => apply({aEasyN: 20, aEasyP: 90, aHardP: 60, bEasyN: 80, bEasyP: 85, bHardP: 50});
    stage.querySelector("#sp-balanced").onclick = () => apply({aEasyN: 50, aEasyP: 90, aHardP: 60, bEasyN: 50, bEasyP: 85, bHardP: 50});

    function update() {
      stage.querySelector("#sp-aen-v").textContent = `${st.aEasyN}% Cơ bản / ${st.aHardN}% Nâng cao`;
      stage.querySelector("#sp-aep-v").textContent = `${st.aEasyP}%`;
      stage.querySelector("#sp-ahp-v").textContent = `${st.aHardP}%`;
      stage.querySelector("#sp-ben-v").textContent = `${st.bEasyN}% Cơ bản / ${st.bHardN}% Nâng cao`;
      stage.querySelector("#sp-bep-v").textContent = `${st.bEasyP}%`;
      stage.querySelector("#sp-bhp-v").textContent = `${st.bHardP}%`;

      const totA = (st.aEasyN * st.aEasyP + st.aHardN * st.aHardP) / 100;
      const totB = (st.bEasyN * st.bEasyP + st.bHardN * st.bHardP) / 100;
      const aWinsBoth = st.aEasyP > st.bEasyP && st.aHardP > st.bHardP;
      const bWinsBoth = st.bEasyP > st.aEasyP && st.bHardP > st.aHardP;
      const paradox = (aWinsBoth && totB > totA) || (bWinsBoth && totA > totB);

      const bar = (label, val, color) => `
        <div class="sim-bar-row">
          <span>${label}</span>
          <div class="sim-bar-bg"><div class="sim-bar-fill" style="width:${val}%;background:${color}"></div></div>
          <strong class="mono">${fmt(val, 1)}%</strong>
        </div>`;

      stage.querySelector("#sp-out").innerHTML = `
        <div class="lab-metrics">
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--accent)">${fmt(totA, 1)}%</div>
            <div class="lab-metric-label">Tổng Trường A</div>
          </div>
          <div class="lab-metric">
            <div class="lab-metric-num" style="color:var(--warm)">${fmt(totB, 1)}%</div>
            <div class="lab-metric-label">Tổng Trường B</div>
          </div>
        </div>
        <div class="card-subtle">
          <div class="small muted">Nhóm Cơ bản (A ${st.aEasyN} HS vs B ${st.bEasyN} HS)</div>
          <div class="sim-bars">
            ${bar("Trường A", st.aEasyP, "var(--accent)")}
            ${bar("Trường B", st.bEasyP, "var(--warm)")}
          </div>
          <div class="small muted" style="margin-top:10px">Nhóm Nâng cao (A ${st.aHardN} HS vs B ${st.bHardN} HS)</div>
          <div class="sim-bars">
            ${bar("Trường A", st.aHardP, "var(--accent)")}
            ${bar("Trường B", st.bHardP, "var(--warm)")}
          </div>
          <div class="small muted" style="margin-top:10px"><strong>Gộp chung toàn trường</strong></div>
          <div class="sim-bars">
            ${bar("Trường A", totA, "var(--accent)")}
            ${bar("Trường B", totB, "var(--warm)")}
          </div>
        </div>
        <div class="callout ${paradox ? "callout-warm" : "callout-ok"}">
          ${paradox
            ? `<strong>Nghịch lý Simpson đang xảy ra!</strong> Một trường thắng ở <em>cả hai</em> nhóm con, nhưng lại thua khi gộp chung vì nó gánh tỉ trọng lớn hơn ở nhóm khó hơn. Muốn so công bằng, phải tách theo nhóm hoặc chuẩn hoá cùng trọng số.`
            : `<strong>Không bị đảo chiều:</strong> Khi cơ cấu trọng số hai trường tương đồng (hoặc chênh lệch năng lực đủ lớn), thứ hạng gộp chung khớp với thứ hạng từng nhóm con.`}
        </div>
      `;
    }
    update();
  }

  // ---------- LAB 4: Randomization vs Manual Assignment ----------
  function renderRandomize(stage, meta) {
    // 40 subjects: index 0..39. Observable = score (ordered slightly), Hidden = hidden confounder correlated with index (e.g. distance/time/motivation).
    function makeSubjects() {
      const arr = [];
      for (let i = 0; i < 40; i++) {
        const obs = 55 + (i % 10) * 4 + Math.round((i / 39) * 10); // 55..100
        // Hidden confounder: first 20 (e.g. near warehouse / early signups) have higher hidden factor
        const hidden = 75 - Math.round((i / 39) * 40) + ((i * 7) % 11) - 5;
        arr.push({id: i + 1, obs, hidden});
      }
      return arr;
    }
    const subjects = makeSubjects();
    let mode = "split"; // split | manual | stratified
    let assignment = [];
    let mcSummary = null;

    function assignOnce(m) {
      const g = new Array(40).fill(0); // 1 = Treatment, 0 = Control
      if (m === "split") {
        // First 20 vs last 20 (e.g. near warehouse vs far, weekdays vs weekends)
        for (let i = 0; i < 20; i++) g[i] = 1;
      } else if (m === "manual") {
        // Match observable score by picking high-index/low-index pairs deterministically (still leaks hidden trait!)
        const sorted = subjects.map((s, idx) => ({...s, idx})).sort((a, b) => b.obs - a.obs || a.idx - b.idx);
        for (let i = 0; i < 40; i += 2) {
          g[sorted[i].idx] = 1; // always earlier signup / lower index when tied or alternating with slight bias
          g[sorted[i + 1].idx] = 0;
        }
      } else {
        // Stratified randomization: pair by observable rank, then flip a coin inside each pair
        const sorted = subjects.map((s, idx) => ({...s, idx})).sort((a, b) => b.obs - a.obs);
        for (let i = 0; i < 40; i += 2) {
          const flip = Math.random() < 0.5 ? 1 : 0;
          g[sorted[i].idx] = flip;
          g[sorted[i + 1].idx] = 1 - flip;
        }
      }
      return g;
    }

    function statsFor(g) {
      let tObs = 0, cObs = 0, tHid = 0, cHid = 0;
      for (let i = 0; i < 40; i++) {
        if (g[i]) { tObs += subjects[i].obs; tHid += subjects[i].hidden; }
        else { cObs += subjects[i].obs; cHid += subjects[i].hidden; }
      }
      return {
        obsDiff: (tObs - cObs) / 20,
        hidDiff: (tHid - cHid) / 20,
        tObs: tObs / 20, cObs: cObs / 20, tHid: tHid / 20, cHid: cHid / 20,
      };
    }

    function draw() {
      assignment = assignOnce(mode);
      const st = statsFor(assignment);
      const shortNames = {split: "Chia cứng", manual: "Cân bằng tay", stratified: "Phân khối + Bốc thăm"};

      const renderGroup = (flag, title) => {
        const list = subjects.filter((_, i) => assignment[i] === flag);
        return `
          <div class="card-subtle" style="margin-bottom:0">
            <div class="row-between" style="margin-bottom:8px">
              <strong>${title} (20)</strong>
              <span class="small mono">Đo được: ${fmt(flag ? st.tObs : st.cObs, 1)} · Ẩn: ${fmt(flag ? st.tHid : st.cHid, 1)}</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:5px;">
              ${list.map((s) => {
                const alpha = Math.max(0.2, Math.min(0.95, (s.hidden - 25) / 60));
                return `<div title="#${s.id}: Đo được=${s.obs}, Biến ẩn=${s.hidden}" style="padding:5px 4px;border-radius:6px;text-align:center;font-size:0.74rem;font-family:var(--font-mono);background:color-mix(in srgb, var(--warm) ${Math.round(alpha * 55)}%, var(--surface));border:1px solid var(--line);">#${s.id}<br><span style="color:var(--muted)">${s.obs}</span></div>`;
              }).join("")}
            </div>
          </div>
        `;
      };

      stage.innerHTML = `
        <div class="card">
          <div class="section-head">
            <h2>${meta.title}</h2>
            <span class="pill pill-muted">Dựa trên chuỗi bài 25/10 → 17/11</span>
          </div>
          <p class="muted">${meta.desc} Màu nền đậm hơn biểu thị <strong>biến ẩn không đo được</strong> (ví dụ: động lực cá nhân, độ phì đất) cao hơn.</p>

          <div class="row" style="margin:14px 0;">
            <button type="button" class="${mode === "split" ? "" : "secondary"} sm" data-m="split">1. Chia cứng theo thứ tự</button>
            <button type="button" class="${mode === "manual" ? "" : "secondary"} sm" data-m="manual">2. Cân bằng tay theo điểm</button>
            <button type="button" class="${mode === "stratified" ? "" : "secondary"} sm" data-m="stratified">3. Phân khối + Bốc thăm</button>
            <button type="button" class="warm sm" id="rd-mc">Chạy thử 200 lần</button>
          </div>

          <div class="lab-metrics">
            <div class="lab-metric">
              <div class="lab-metric-num" style="color:${Math.abs(st.obsDiff) < 3 ? "var(--ok)" : "var(--bad)"}">${st.obsDiff >= 0 ? "+" : ""}${fmt(st.obsDiff, 1)}</div>
              <div class="lab-metric-label">Chênh lệch biến ĐO ĐƯỢC</div>
            </div>
            <div class="lab-metric">
              <div class="lab-metric-num" style="color:${Math.abs(st.hidDiff) < 4 ? "var(--ok)" : "var(--bad)"}">${st.hidDiff >= 0 ? "+" : ""}${fmt(st.hidDiff, 1)}</div>
              <div class="lab-metric-label">Chênh lệch biến ẨN (nhiễu)</div>
            </div>
            ${mcSummary ? `
            <div class="lab-metric">
              <div class="lab-metric-num" style="color:var(--accent)">${fmt(mcSummary.avgAbsHid, 1)}</div>
              <div class="lab-metric-label">TB lệch biến ẩn sau 200 lượt (${shortNames[mode]})</div>
            </div>` : ""}
          </div>

          <div class="panel-grid">
            ${renderGroup(1, "Nhóm Thử nghiệm")}
            ${renderGroup(0, "Nhóm Đối chứng")}
          </div>

          <div class="callout ${mode === "stratified" ? "callout-ok" : "callout-warm"}">
            ${mode === "split"
              ? "<strong>Lệch nặng ở biến ẩn!</strong> Chia cứng theo vị trí/thời gian khiến toàn bộ nhóm có biến ẩn cao dồn sang một phía — bạn không thể biết kết quả là do biện pháp thử hay do biến ẩn."
              : mode === "manual"
                ? "<strong>Cân bằng tay chỉ cân được biến bạn nhìn thấy!</strong> Biến đo được gần như bằng nhau, nhưng vì cách chọn có quy luật (không bốc thăm), biến ẩn vẫn có thể bị lệch có hệ thống."
                : "<strong>Phân khối + Bốc thăm ngẫu nhiên:</strong> Phân khối khoá chặt biến đo được, còn bốc thăm trong từng khối đảm bảo mọi biến ẩn bạn <em>không đo được</em> đều có xác suất rơi đều hai phía. Bấm lại nút 3 hoặc 'Chạy thử 200 lần' để kiểm chứng!"}
          </div>
        </div>
      `;

      stage.querySelectorAll("[data-m]").forEach((b) => {
        b.onclick = () => { mode = b.dataset.m; mcSummary = null; draw(); };
      });
      stage.querySelector("#rd-mc").onclick = () => {
        let sumAbsHid = 0;
        for (let k = 0; k < 200; k++) {
          sumAbsHid += Math.abs(statsFor(assignOnce(mode)).hidDiff);
        }
        mcSummary = {avgAbsHid: sumAbsHid / 200};
        draw();
      };
    }

    draw();
  }

  window.DMCLabs = {LABS, render, labForSkills};
})();
