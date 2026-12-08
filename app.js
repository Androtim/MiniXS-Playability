"use strict";

const API_BASE = "https://api.minixs.dev";

const state = {
  data: null,
  activeTab: "gpus",
  filters: {
    search: "",
    version: "all",
    vendor: "all",
    vram: "all",
    res: "all",
    rt: "all",
    hasLog: false,
  },
  sort: {
    gpus: { key: "runs", dir: "desc" },
    runs: { key: "received_at", dir: "desc" },
  },
  modalLogText: "",
};

const els = {
  updatedBadge: document.getElementById("updatedBadge"),
  refreshBtn: document.getElementById("refreshBtn"),
  kpiRuns: document.getElementById("kpiRuns"),
  kpiRunsSub: document.getElementById("kpiRunsSub"),
  kpiGpus: document.getElementById("kpiGpus"),
  kpiCrashFree: document.getElementById("kpiCrashFree"),
  kpiDredFree: document.getElementById("kpiDredFree"),
  compareInline: document.getElementById("compareInline"),
  compareMeta: document.getElementById("compareMeta"),
  searchInput: document.getElementById("searchInput"),
  versionSelect: document.getElementById("versionSelect"),
  vendorSelect: document.getElementById("vendorSelect"),
  vramSelect: document.getElementById("vramSelect"),
  resSelect: document.getElementById("resSelect"),
  rtSelect: document.getElementById("rtSelect"),
  hasLogToggle: document.getElementById("hasLogToggle"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  tabGpus: document.getElementById("tabGpus"),
  tabRuns: document.getElementById("tabRuns"),
  tabGpuCount: document.getElementById("tabGpuCount"),
  tabRunCount: document.getElementById("tabRunCount"),
  panelGpus: document.getElementById("panelGpus"),
  panelRuns: document.getElementById("panelRuns"),
  gpuTbody: document.getElementById("gpuTbody"),
  runsTbody: document.getElementById("runsTbody"),
  statusBox: document.getElementById("statusBox"),
  logModal: document.getElementById("logModal"),
  logModalTitle: document.getElementById("logModalTitle"),
  logModalMeta: document.getElementById("logModalMeta"),
  logSearchInput: document.getElementById("logSearchInput"),
  logFilterOnlyMatches: document.getElementById("logFilterOnlyMatches"),
  copyLogBtn: document.getElementById("copyLogBtn"),
  closeLogModalBtn: document.getElementById("closeLogModalBtn"),
  logContentWrap: document.getElementById("logContentWrap"),
};

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function detectVendor(gpu) {
  const s = String(gpu || "").toLowerCase();
  if (/nvidia|geforce|\brtx\b|\bgtx\b|quadro/.test(s)) return "nvidia";
  if (/amd|radeon|\brx\s*\d/.test(s)) return "amd";
  if (/intel|\barc\s/.test(s)) return "intel";
  return "other";
}

function vendorShort(v) {
  if (v === "nvidia") return "NV";
  if (v === "amd") return "AMD";
  if (v === "intel") return "INT";
  return "GPU";
}

function computeGrade(avgFps) {
  if (avgFps == null || Number.isNaN(avgFps)) return "Rough";
  if (avgFps >= 30) return "Great";
  if (avgFps >= 20) return "Playable";
  if (avgFps >= 14) return "Borderline";
  return "Rough";
}

function pctClass(pct) {
  if (pct == null) return "";
  if (pct >= 90) return "c-ok";
  if (pct >= 75) return "c-warn";
  return "c-bad";
}

function formatDuration(secs) {
  if (secs == null) return "—";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatRes(res) {
  const s = String(res || "").toLowerCase();
  if (s === "4k" || s.includes("3840")) return "4K";
  if (s === "1440p" || s.includes("2560")) return "1440p";
  if (s === "1080p" || s.includes("1920")) return "1080p";
  if (s === "720p" || s.includes("1280")) return "720p";
  return res ? String(res) : "—";
}

function normalizeResKey(res) {
  const f = formatRes(res).toLowerCase();
  return f === "4k" || f === "1440p" || f === "1080p" ? f : f;
}

function formatUpscaler(u) {
  if (!u) return "";
  return String(u)
    .replace(/-/g, " ")
    .replace(/\bdlss\b/i, "DLSS")
    .replace(/\bfsr\b/i, "FSR")
    .replace(/\bxess\b/i, "XeSS")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatRt(rt) {
  const s = String(rt || "off").toLowerCase();
  if (s === "hw") return "RT HW";
  if (s === "sw") return "RT SW";
  return "RT Off";
}

function formatTimeAgo(iso) {
  if (!iso) return "live";
  const diff = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diff)) return "live";
  if (diff < 60) return `updated ${diff}s ago`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `updated ${m}m ago`;
  return `updated ${Math.floor(m / 60)}h ago`;
}

function compareSemverDesc(a, b) {
  const parse = (v) => {
    const m = String(v || "").match(/^v(\d+)\.(\d+)\.(\d+)(?:-(rc|beta|alpha|test)\.(\d+))?/i);
    if (!m) return [0, 0, 0, 0, 0];
    const rank = !m[4] ? 4 : m[4].toLowerCase() === "rc" ? 3 : m[4].toLowerCase() === "beta" ? 2 : m[4].toLowerCase() === "alpha" ? 1 : 0;
    return [Number(m[1]), Number(m[2]), Number(m[3]), rank, Number(m[5] || 0)];
  };
  const pa = parse(a), pb = parse(b);
  for (let i = 0; i < 5; i++) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return String(b).localeCompare(String(a));
}

function matchesVramTier(vramGb, tier) {
  if (tier === "all") return true;
  if (vramGb == null) return false;
  if (tier === "6") return vramGb <= 6;
  if (tier === "8") return vramGb > 6 && vramGb <= 9;
  if (tier === "12") return vramGb > 9 && vramGb <= 14;
  if (tier === "16") return vramGb > 14;
  return true;
}

function matchesVersion(ver, filterVal) {
  if (filterVal === "all") return true;
  const s = String(ver || "");
  if (filterVal === "v2.1") return s.startsWith("v2.1");
  return s === filterVal;
}

function getFilteredRuns() {
  const runs = state.data?.runs || [];
  const f = state.filters;
  const q = f.search.trim().toLowerCase();

  return runs.filter((r) => {
    if (!matchesVersion(r.minivi_version, f.version)) return false;
    if (f.vendor !== "all" && detectVendor(r.gpu) !== f.vendor) return false;
    if (!matchesVramTier(r.vram_gb, f.vram)) return false;
    if (f.res !== "all" && normalizeResKey(r.res) !== f.res) return false;
    if (f.rt === "on" && String(r.rt_mode || "off") === "off") return false;
    if (f.rt === "off" && String(r.rt_mode || "off") !== "off") return false;
    if (f.hasLog && r.log_id == null) return false;
    if (q) {
      const hay = `${r.gpu || ""} ${r.cpu || ""} ${r.minivi_version || ""} ${r.driver || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function buildGpuMatrix(filteredRuns) {
  const map = new Map();
  for (const r of filteredRuns) {
    const key = String(r.gpu || "Unknown GPU").trim();
    let g = map.get(key);
    if (!g) {
      g = {
        gpu: key,
        vram_gb: r.vram_gb ?? null,
        vendor: detectVendor(key),
        runs: 0,
        fpsSum: 0,
        minSum: 0,
        minN: 0,
        maxSum: 0,
        maxN: 0,
        cleanN: 0,
        dredFreeN: 0,
        peakVramSum: 0,
        peakVramN: 0,
        latest_version: r.minivi_version || "",
      };
      map.set(key, g);
    }
    g.runs += 1;
    if (r.vram_gb != null && (g.vram_gb == null || r.vram_gb > g.vram_gb)) g.vram_gb = r.vram_gb;
    g.fpsSum += Number(r.avg_fps || 0);
    if (r.min_fps != null) { g.minSum += Number(r.min_fps); g.minN += 1; }
    if (r.max_fps != null) { g.maxSum += Number(r.max_fps); g.maxN += 1; }
    if (r.exit_status === "clean") g.cleanN += 1;
    if ((r.dred_count || 0) === 0 && (r.device_removed_count || 0) === 0) g.dredFreeN += 1;
    if (r.peak_vram_mb != null) { g.peakVramSum += Number(r.peak_vram_mb); g.peakVramN += 1; }
    if (r.minivi_version && compareSemverDesc(r.minivi_version, g.latest_version) < 0) {
      g.latest_version = r.minivi_version;
    }
  }

  return Array.from(map.values()).map((g) => {
    const avg_fps = Math.round((g.fpsSum / g.runs) * 10) / 10;
    return {
      gpu: g.gpu,
      vram_gb: g.vram_gb,
      vendor: g.vendor,
      runs: g.runs,
      avg_fps,
      min_fps_avg: g.minN ? Math.round((g.minSum / g.minN) * 10) / 10 : null,
      max_fps_avg: g.maxN ? Math.round((g.maxSum / g.maxN) * 10) / 10 : null,
      crash_free_pct: Math.round((g.cleanN / g.runs) * 1000) / 10,
      dred_free_pct: Math.round((g.dredFreeN / g.runs) * 1000) / 10,
      peak_vram_mb_avg: g.peakVramN ? Math.round(g.peakVramSum / g.peakVramN) : null,
      latest_version: g.latest_version,
      grade: computeGrade(avg_fps),
    };
  });
}

function sortList(list, key, dir) {
  const mult = dir === "asc" ? 1 : -1;
  const gradeRank = { Great: 4, Playable: 3, Borderline: 2, Rough: 1 };
  return list.slice().sort((a, b) => {
    if (key === "grade") return ((gradeRank[a.grade] || 0) - (gradeRank[b.grade] || 0)) * mult;
    if (key === "latest_version") return compareSemverDesc(a.latest_version, b.latest_version) * (dir === "desc" ? 1 : -1);
    const va = a[key], vb = b[key];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * mult;
    return String(va).localeCompare(String(vb)) * mult;
  });
}

function renderSummary() {
  const summary = state.data?.summary;
  const runs = state.data?.runs || [];
  if (!summary) return;

  els.updatedBadge.textContent = formatTimeAgo(state.data.generated_at);
  els.kpiRuns.textContent = String(summary.total_verified_runs ?? runs.length);
  els.kpiRunsSub.textContent = `stable ${summary.latest_stable || "v2.0.2"}${summary.latest_rc ? ` · rc ${summary.latest_rc}` : ""}`;
  els.kpiGpus.textContent = String(summary.unique_gpus ?? 0);
  els.kpiCrashFree.textContent = `${summary.overall_crash_free_pct ?? 0}%`;
  els.kpiCrashFree.className = `stat-val mono ${pctClass(summary.overall_crash_free_pct)}`;
  els.kpiDredFree.textContent = `${summary.overall_dred_free_pct ?? 0}%`;
  els.kpiDredFree.className = `stat-val mono ${pctClass(summary.overall_dred_free_pct)}`;

  const stableRuns = runs.filter((r) => r.minivi_version === "v2.0.2");
  const v21Runs = runs.filter((r) => String(r.minivi_version || "").startsWith("v2.1"));
  const agg = (arr) => {
    if (!arr.length) return null;
    const avgFps = Math.round((arr.reduce((s, r) => s + Number(r.avg_fps || 0), 0) / arr.length) * 10) / 10;
    const clean = Math.round((arr.filter((r) => r.exit_status === "clean").length / arr.length) * 1000) / 10;
    const dred = Math.round((arr.filter((r) => (r.dred_count || 0) === 0 && (r.device_removed_count || 0) === 0).length / arr.length) * 1000) / 10;
    return { n: arr.length, avgFps, clean, dred };
  };
  const s = agg(stableRuns);
  const rc = agg(v21Runs);

  const fmtDelta = (cur, prev, unit) => {
    if (cur == null || prev == null) return "";
    const d = Math.round((cur - prev) * 10) / 10;
    const cls = d > 0 ? "delta-pos" : d < 0 ? "delta-neg" : "delta-flat";
    return `<span class="${cls}">(${d > 0 ? "+" : ""}${d}${unit})</span>`;
  };

  if (s && rc) {
    els.compareInline.innerHTML = `
      <span>FPS ${s.avgFps}→${rc.avgFps} ${fmtDelta(rc.avgFps, s.avgFps, "")}</span>
      <span>Clean ${s.clean}%→${rc.clean}% ${fmtDelta(rc.clean, s.clean, "pp")}</span>
    `;
    els.compareMeta.textContent = `${s.n} stable vs ${rc.n} v2.1.x runs · DRED-free ${s.dred}%→${rc.dred}%`;
  } else {
    els.compareInline.textContent = "—";
    els.compareMeta.textContent = "waiting for both v2.0.2 and v2.1.x samples";
  }
}

function populateVersionDropdown(versions) {
  const cur = els.versionSelect.value;
  const opts = [
    `<option value="all">Version: All</option>`,
    `<option value="v2.1">Version: v2.1.x</option>`,
  ];
  for (const v of versions || []) {
    opts.push(`<option value="${esc(v)}">${esc(v)}</option>`);
  }
  els.versionSelect.innerHTML = opts.join("");
  if ([...els.versionSelect.options].some((o) => o.value === cur)) els.versionSelect.value = cur;
}

function renderTables() {
  const filteredRuns = getFilteredRuns();
  const gpus = buildGpuMatrix(filteredRuns);

  els.tabGpuCount.textContent = String(gpus.length);
  els.tabRunCount.textContent = String(filteredRuns.length);

  const sortedGpus = sortList(gpus, state.sort.gpus.key, state.sort.gpus.dir);
  if (!sortedGpus.length) {
    els.gpuTbody.innerHTML = `<tr><td colspan="10" class="empty">No matching GPUs.</td></tr>`;
  } else {
    els.gpuTbody.innerHTML = sortedGpus
      .map((g) => {
        const minMax = g.min_fps_avg != null || g.max_fps_avg != null ? `${g.min_fps_avg ?? "—"} / ${g.max_fps_avg ?? "—"}` : "—";
        const vramPeak = g.peak_vram_mb_avg != null ? `${(g.peak_vram_mb_avg / 1024).toFixed(2)} GB` : "—";
        const dotCls = `dot-${g.grade.toLowerCase()}`;
        return `
          <tr class="clickable" data-gpu="${esc(g.gpu)}" title="Filter runs for ${esc(g.gpu)}">
            <td><span class="vtag vtag-${esc(g.vendor)} mono">${esc(vendorShort(g.vendor))}</span>${esc(g.gpu)}</td>
            <td class="num mono">${g.vram_gb != null ? `${esc(g.vram_gb)} GB` : "—"}</td>
            <td class="num mono">${esc(g.runs)}</td>
            <td class="num mono"><strong>${esc(g.avg_fps.toFixed(1))}</strong></td>
            <td class="num mono c-dim">${esc(minMax)}</td>
            <td class="num mono ${pctClass(g.crash_free_pct)}">${esc(g.crash_free_pct.toFixed(1))}%</td>
            <td class="num mono ${pctClass(g.dred_free_pct)}">${esc(g.dred_free_pct.toFixed(1))}%</td>
            <td class="num mono">${esc(vramPeak)}</td>
            <td class="mono ver">${esc(g.latest_version || "—")}</td>
            <td><span class="status-label"><i class="dot ${dotCls}"></i>${esc(g.grade)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  const sortedRuns = sortList(filteredRuns, state.sort.runs.key, state.sort.runs.dir);
  if (!sortedRuns.length) {
    els.runsTbody.innerHTML = `<tr><td colspan="9" class="empty">No matching runs.</td></tr>`;
  } else {
    els.runsTbody.innerHTML = sortedRuns
      .map((r) => {
        const cfg = [formatRes(r.res), formatUpscaler(r.upscaler), formatRt(r.rt_mode)].filter(Boolean).join(" · ");
        const hwSub = [r.cpu, r.ram_gb ? `${r.ram_gb} GB` : null, r.driver ? `drv ${r.driver}` : null].filter(Boolean).join(" · ");
        const fpsRange = r.min_fps != null || r.max_fps != null ? `${r.min_fps ?? "—"}–${r.max_fps ?? "—"}` : "";

        let vramHtml = `<span class="mono c-dim">—</span>`;
        if (r.peak_vram_mb != null) {
          const budget = r.min_vram_budget_mb || (r.vram_gb ? r.vram_gb * 1024 : null);
          const pct = budget ? Math.min(100, Math.round((r.peak_vram_mb / budget) * 100)) : 50;
          const barCls = pct >= 96 ? "vram-hot" : pct >= 85 ? "vram-warn" : "vram-ok";
          const lbl = budget
            ? `${(r.peak_vram_mb / 1024).toFixed(2)} / ${(budget / 1024).toFixed(2)} GB`
            : `${(r.peak_vram_mb / 1024).toFixed(2)} GB`;
          vramHtml = `
            <div class="vram-col">
              <div class="mono">${esc(lbl)}</div>
              <div class="vram-track"><div class="vram-fill ${barCls}" style="width:${pct}%"></div></div>
            </div>
          `;
        }

        const clean = r.exit_status === "clean";
        const v = detectVendor(r.gpu);
        const logCell = r.log_id != null
          ? `<button class="log-btn mono" data-log-id="${esc(r.log_id)}" type="button">#${esc(r.log_id)}</button>`
          : `<span class="c-dim mono">—</span>`;

        return `
          <tr>
            <td>
              <span class="mono ver">${esc(r.minivi_version)}</span>
              <span class="sub mono">${esc(r.day || "")}</span>
            </td>
            <td>
              <span class="vtag vtag-${esc(v)} mono">${esc(vendorShort(v))}</span>${esc(r.gpu)}${r.vram_gb ? ` <span class="c-dim mono">${esc(r.vram_gb)}G</span>` : ""}
              ${hwSub ? `<span class="sub">${esc(hwSub)}</span>` : ""}
            </td>
            <td>
              <span>${esc(cfg)}</span>
              ${r.preset ? `<span class="sub mono">${esc(r.preset)}</span>` : ""}
            </td>
            <td class="num mono">
              <strong>${esc(Number(r.avg_fps).toFixed(1))}</strong>
              ${fpsRange ? `<span class="sub">${esc(fpsRange)}</span>` : ""}
            </td>
            <td class="num mono">
              ${r.avg_frametime_ms != null ? `${esc(Number(r.avg_frametime_ms).toFixed(1))} ms` : "—"}
              ${r.cpu_submit_ms != null ? `<span class="sub">cpu ${esc(Number(r.cpu_submit_ms).toFixed(1))}</span>` : ""}
            </td>
            <td>${vramHtml}</td>
            <td class="num mono">${esc(formatDuration(r.duration_secs))}</td>
            <td class="${clean ? "c-ok" : "c-bad"}">
              ${esc(clean ? "clean" : r.exit_status || "crash")}
              ${(r.dred_count || 0) > 0 ? `<span class="sub c-bad mono">DRED ×${esc(r.dred_count)}</span>` : ""}
            </td>
            <td class="num">${logCell}</td>
          </tr>
        `;
      })
      .join("");
  }

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.classList.remove("sort-asc", "sort-desc");
    const tbl = th.getAttribute("data-table");
    const key = th.getAttribute("data-sort");
    if (state.sort[tbl]?.key === key) {
      th.classList.add(state.sort[tbl].dir === "asc" ? "sort-asc" : "sort-desc");
    }
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  const g = tab === "gpus";
  els.tabGpus.classList.toggle("active", g);
  els.tabGpus.setAttribute("aria-selected", String(g));
  els.tabRuns.classList.toggle("active", !g);
  els.tabRuns.setAttribute("aria-selected", String(!g));
  els.panelGpus.classList.toggle("hidden", !g);
  els.panelRuns.classList.toggle("hidden", g);
}

async function loadPlayability(fresh = false) {
  els.statusBox.classList.add("hidden");
  els.refreshBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/playability${fresh ? "?fresh=1" : ""}`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    populateVersionDropdown(state.data.versions || []);
    renderSummary();
    renderTables();
  } catch (err) {
    els.statusBox.innerHTML = `<span>Failed to load api.minixs.dev/playability (${esc(err.message)})</span><button id="retryBtn" class="ctrl-btn" type="button">Retry</button>`;
    els.statusBox.classList.remove("hidden");
    document.getElementById("retryBtn")?.addEventListener("click", () => loadPlayability(true));
  } finally {
    els.refreshBtn.disabled = false;
  }
}

function renderLogLines() {
  const text = state.modalLogText || "";
  const q = els.logSearchInput.value.trim().toLowerCase();
  const only = els.logFilterOnlyMatches.checked;
  const lines = text.split("\n");
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hit = q.length > 0 && line.toLowerCase().includes(q);
    if (only && q.length > 0 && !hit) continue;

    let cls = "log-row";
    if (/\berror\b|\bfatal\b|\bdred\b|device_removed|0x887a/i.test(line)) cls += " log-err";
    else if (/\bwarn\b/i.test(line)) cls += " log-warn";
    else if (/dynamic vram|auto-selected|auto stream budget|texheap|reclaim/i.test(line)) cls += " log-vram";
    if (hit) cls += " log-hit";

    out.push(`<div class="${cls}"><span class="log-ln">${i + 1}</span><span>${esc(line)}</span></div>`);
  }

  els.logContentWrap.innerHTML = out.length ? out.join("") : `<div class="empty">No matching lines.</div>`;
}

async function openLogModal(logId) {
  els.logModal.classList.remove("hidden");
  els.logModalTitle.textContent = `Log #${logId}`;
  els.logModalMeta.textContent = "fetching…";
  els.logSearchInput.value = "";
  els.logFilterOnlyMatches.checked = false;
  els.logContentWrap.innerHTML = `<div class="empty">Loading sanitized log…</div>`;
  state.modalLogText = "";

  try {
    const res = await fetch(`${API_BASE}/playability/log/${encodeURIComponent(logId)}`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const p = await res.json();
    els.logModalMeta.textContent = [p.minivi_version, p.gpu, formatRes(p.res), formatRt(p.rt_mode), p.avg_fps != null ? `${p.avg_fps} fps` : null].filter(Boolean).join(" · ");
    state.modalLogText = p.log_text || "";
    renderLogLines();
  } catch (err) {
    els.logModalMeta.textContent = "error";
    els.logContentWrap.innerHTML = `<div class="empty">Failed to load log #${esc(logId)} (${esc(err.message)})</div>`;
  }
}

function closeLogModal() {
  els.logModal.classList.add("hidden");
}

function bindEvents() {
  els.refreshBtn.addEventListener("click", () => loadPlayability(true));
  els.tabGpus.addEventListener("click", () => switchTab("gpus"));
  els.tabRuns.addEventListener("click", () => switchTab("runs"));

  els.searchInput.addEventListener("input", () => { state.filters.search = els.searchInput.value; renderTables(); });
  els.versionSelect.addEventListener("change", () => { state.filters.version = els.versionSelect.value; renderTables(); });
  els.vendorSelect.addEventListener("change", () => { state.filters.vendor = els.vendorSelect.value; renderTables(); });
  els.vramSelect.addEventListener("change", () => { state.filters.vram = els.vramSelect.value; renderTables(); });
  els.resSelect.addEventListener("change", () => { state.filters.res = els.resSelect.value; renderTables(); });
  els.rtSelect.addEventListener("change", () => { state.filters.rt = els.rtSelect.value; renderTables(); });
  els.hasLogToggle.addEventListener("change", () => { state.filters.hasLog = els.hasLogToggle.checked; renderTables(); });

  els.clearFiltersBtn.addEventListener("click", () => {
    state.filters = { search: "", version: "all", vendor: "all", vram: "all", res: "all", rt: "all", hasLog: false };
    els.searchInput.value = "";
    els.versionSelect.value = "all";
    els.vendorSelect.value = "all";
    els.vramSelect.value = "all";
    els.resSelect.value = "all";
    els.rtSelect.value = "all";
    els.hasLogToggle.checked = false;
    renderTables();
  });

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const tbl = th.getAttribute("data-table");
      const key = th.getAttribute("data-sort");
      const cur = state.sort[tbl];
      if (cur.key === key) cur.dir = cur.dir === "desc" ? "asc" : "desc";
      else {
        cur.key = key;
        cur.dir = key === "gpu" || key === "res" || key === "exit_status" ? "asc" : "desc";
      }
      renderTables();
    });
  });

  els.gpuTbody.addEventListener("click", (ev) => {
    const row = ev.target.closest("tr[data-gpu]");
    if (!row) return;
    const gpu = row.getAttribute("data-gpu");
    state.filters.search = gpu;
    els.searchInput.value = gpu;
    switchTab("runs");
    renderTables();
  });

  els.runsTbody.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".log-btn");
    if (!btn) return;
    openLogModal(btn.getAttribute("data-log-id"));
  });

  els.closeLogModalBtn.addEventListener("click", closeLogModal);
  els.logModal.addEventListener("click", (ev) => { if (ev.target === els.logModal) closeLogModal(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !els.logModal.classList.contains("hidden")) closeLogModal(); });
  els.logSearchInput.addEventListener("input", renderLogLines);
  els.logFilterOnlyMatches.addEventListener("change", renderLogLines);

  els.copyLogBtn.addEventListener("click", async () => {
    if (!state.modalLogText) return;
    try {
      await navigator.clipboard.writeText(state.modalLogText);
      els.copyLogBtn.textContent = "Copied";
      setTimeout(() => { els.copyLogBtn.textContent = "Copy"; }, 1200);
    } catch {
      els.copyLogBtn.textContent = "Failed";
    }
  });
}

bindEvents();
loadPlayability(false);
