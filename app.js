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
  kpiGpusSub: document.getElementById("kpiGpusSub"),
  kpiCrashFree: document.getElementById("kpiCrashFree"),
  kpiDredFree: document.getElementById("kpiDredFree"),
  compareMeta: document.getElementById("compareMeta"),
  compareCards: document.getElementById("compareCards"),
  searchInput: document.getElementById("searchInput"),
  versionSelect: document.getElementById("versionSelect"),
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

function computeGrade(avgFps) {
  if (avgFps == null || Number.isNaN(avgFps)) return "Rough";
  if (avgFps >= 30) return "Great";
  if (avgFps >= 20) return "Playable";
  if (avgFps >= 14) return "Borderline";
  return "Rough";
}

function gradeClass(grade) {
  return "grade-" + String(grade || "rough").toLowerCase();
}

function pctClass(pct) {
  if (pct == null) return "";
  if (pct >= 90) return "pct-good";
  if (pct >= 75) return "pct-mid";
  return "pct-low";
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

function normalizeResFilterKey(res) {
  const f = formatRes(res).toLowerCase();
  if (f === "4k") return "4k";
  if (f === "1440p") return "1440p";
  if (f === "1080p") return "1080p";
  return f;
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
  if (!iso) return "Updated just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diffSec)) return "Live";
  if (diffSec < 60) return `Updated ${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `Updated ${m}m ago`;
  const h = Math.floor(m / 60);
  return `Updated ${h}h ago`;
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
    if (f.res !== "all" && normalizeResFilterKey(r.res) !== f.res) return false;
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
    if (key === "grade") {
      return ((gradeRank[a.grade] || 0) - (gradeRank[b.grade] || 0)) * mult;
    }
    if (key === "latest_version") {
      return compareSemverDesc(a.latest_version, b.latest_version) * (dir === "desc" ? 1 : -1);
    }
    const va = a[key];
    const vb = b[key];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") {
      return (va - vb) * mult;
    }
    return String(va).localeCompare(String(vb)) * mult;
  });
}

function renderSummaryAndCompare() {
  const summary = state.data?.summary;
  const runs = state.data?.runs || [];
  if (!summary) return;

  els.updatedBadge.textContent = formatTimeAgo(state.data.generated_at);
  els.kpiRuns.textContent = String(summary.total_verified_runs ?? runs.length);
  els.kpiRunsSub.textContent = `Stable ${summary.latest_stable || "v2.0.2"}${summary.latest_rc ? ` · Latest RC ${summary.latest_rc}` : ""}`;
  els.kpiGpus.textContent = String(summary.unique_gpus ?? 0);
  els.kpiCrashFree.textContent = `${summary.overall_crash_free_pct ?? 0}%`;
  els.kpiCrashFree.className = `kpi-value mono ${pctClass(summary.overall_crash_free_pct)}`;
  els.kpiDredFree.textContent = `${summary.overall_dred_free_pct ?? 0}%`;
  els.kpiDredFree.className = `kpi-value mono ${pctClass(summary.overall_dred_free_pct)}`;

  const stableRuns = runs.filter((r) => r.minivi_version === "v2.0.2");
  const v21Runs = runs.filter((r) => String(r.minivi_version || "").startsWith("v2.1"));

  const agg = (arr) => {
    if (!arr.length) return null;
    const avgFps = arr.reduce((s, r) => s + Number(r.avg_fps || 0), 0) / arr.length;
    const clean = arr.filter((r) => r.exit_status === "clean").length;
    const dredFree = arr.filter((r) => (r.dred_count || 0) === 0 && (r.device_removed_count || 0) === 0).length;
    return {
      n: arr.length,
      avgFps: Math.round(avgFps * 10) / 10,
      crashFree: Math.round((clean / arr.length) * 1000) / 10,
      dredFree: Math.round((dredFree / arr.length) * 1000) / 10,
    };
  };

  const sAgg = agg(stableRuns);
  const rcAgg = agg(v21Runs);

  const deltaHtml = (cur, prev, suffix) => {
    if (cur == null || prev == null) return `<span class="delta-flat">n/a</span>`;
    const d = Math.round((cur - prev) * 10) / 10;
    const cls = d > 0 ? "delta-pos" : d < 0 ? "delta-neg" : "delta-flat";
    const sign = d > 0 ? "+" : "";
    return `<span class="${cls}">${sign}${d}${suffix}</span>`;
  };

  els.compareMeta.textContent = `v2.0.2 (${sAgg ? sAgg.n : 0} runs) vs v2.1.x (${rcAgg ? rcAgg.n : 0} runs)`;
  els.compareCards.innerHTML = `
    <div class="compare-card">
      <div class="compare-metric-label">Avg FPS</div>
      <div class="compare-metric-vals mono">
        <span>${sAgg ? sAgg.avgFps : "—"} → ${rcAgg ? rcAgg.avgFps : "—"}</span>
        ${deltaHtml(rcAgg?.avgFps, sAgg?.avgFps, " fps")}
      </div>
    </div>
    <div class="compare-card">
      <div class="compare-metric-label">Crash-Free %</div>
      <div class="compare-metric-vals mono">
        <span>${sAgg ? sAgg.crashFree + "%" : "—"} → ${rcAgg ? rcAgg.crashFree + "%" : "—"}</span>
        ${deltaHtml(rcAgg?.crashFree, sAgg?.crashFree, " pp")}
      </div>
    </div>
    <div class="compare-card">
      <div class="compare-metric-label">DRED-Free %</div>
      <div class="compare-metric-vals mono">
        <span>${sAgg ? sAgg.dredFree + "%" : "—"} → ${rcAgg ? rcAgg.dredFree + "%" : "—"}</span>
        ${deltaHtml(rcAgg?.dredFree, sAgg?.dredFree, " pp")}
      </div>
    </div>
    <div class="compare-card">
      <div class="compare-metric-label">Calibrated Sample</div>
      <div class="compare-metric-vals mono">
        <span>${sAgg ? sAgg.n : 0} vs ${rcAgg ? rcAgg.n : 0} runs</span>
      </div>
    </div>
  `;
}

function populateVersionDropdown(versions) {
  const current = els.versionSelect.value;
  const opts = [
    `<option value="all">All Versions</option>`,
    `<option value="v2.1">v2.1.x (All RCs &amp; Tests)</option>`,
  ];
  for (const v of versions || []) {
    opts.push(`<option value="${esc(v)}">${esc(v)}</option>`);
  }
  els.versionSelect.innerHTML = opts.join("");
  if ([...els.versionSelect.options].some((o) => o.value === current)) {
    els.versionSelect.value = current;
  }
}

function renderTables() {
  const filteredRuns = getFilteredRuns();
  const gpus = buildGpuMatrix(filteredRuns);

  els.tabGpuCount.textContent = String(gpus.length);
  els.tabRunCount.textContent = String(filteredRuns.length);

  // Render GPU Matrix
  const sortedGpus = sortList(gpus, state.sort.gpus.key, state.sort.gpus.dir);
  if (!sortedGpus.length) {
    els.gpuTbody.innerHTML = `<tr><td colspan="10" class="empty-cell">No verified GPUs match the active filters.</td></tr>`;
  } else {
    els.gpuTbody.innerHTML = sortedGpus
      .map((g) => {
        const minMax = g.min_fps_avg != null || g.max_fps_avg != null
          ? `${g.min_fps_avg ?? "—"} / ${g.max_fps_avg ?? "—"}`
          : "—";
        const vramPeak = g.peak_vram_mb_avg != null ? `${(g.peak_vram_mb_avg / 1024).toFixed(2)} GB` : "—";
        return `
          <tr class="clickable-row" data-gpu="${esc(g.gpu)}" title="Click to view calibrated runs for ${esc(g.gpu)}">
            <td>
              <span class="vendor-badge vendor-${esc(g.vendor)}">${esc(g.vendor)}</span>
              <strong>${esc(g.gpu)}</strong>
            </td>
            <td class="num mono">${g.vram_gb != null ? `${esc(g.vram_gb)} GB` : "—"}</td>
            <td class="num mono">${esc(g.runs)}</td>
            <td class="num mono"><strong>${esc(g.avg_fps.toFixed(1))}</strong></td>
            <td class="num mono">${esc(minMax)}</td>
            <td class="num mono ${pctClass(g.crash_free_pct)}">${esc(g.crash_free_pct.toFixed(1))}%</td>
            <td class="num mono ${pctClass(g.dred_free_pct)}">${esc(g.dred_free_pct.toFixed(1))}%</td>
            <td class="num mono">${esc(vramPeak)}</td>
            <td><span class="ver-pill mono">${esc(g.latest_version || "—")}</span></td>
            <td><span class="grade ${gradeClass(g.grade)}">${esc(g.grade)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  // Render Verified Runs
  const sortedRuns = sortList(filteredRuns, state.sort.runs.key, state.sort.runs.dir);
  if (!sortedRuns.length) {
    els.runsTbody.innerHTML = `<tr><td colspan="9" class="empty-cell">No calibrated runs match the active filters.</td></tr>`;
  } else {
    els.runsTbody.innerHTML = sortedRuns
      .map((r) => {
        const presetParts = [formatRes(r.res), formatUpscaler(r.upscaler), formatRt(r.rt_mode)].filter(Boolean);
        const minMaxSub = r.min_fps != null || r.max_fps != null ? `min ${r.min_fps ?? "—"} · max ${r.max_fps ?? "—"}` : "";
        const cpuLine = [r.cpu, r.ram_gb ? `${r.ram_gb} GB RAM` : null, r.driver ? `drv ${r.driver}` : null].filter(Boolean).join(" · ");

        let vramHtml = `<span class="mono">—</span>`;
        if (r.peak_vram_mb != null) {
          const budget = r.min_vram_budget_mb || (r.vram_gb ? r.vram_gb * 1024 : null);
          const ratio = budget ? Math.min(100, Math.round((r.peak_vram_mb / budget) * 100)) : 50;
          const barCls = ratio >= 96 ? "vram-hot" : ratio >= 85 ? "vram-warn" : "vram-ok";
          const label = budget
            ? `${(r.peak_vram_mb / 1024).toFixed(2)} / ${(budget / 1024).toFixed(2)} GB`
            : `${(r.peak_vram_mb / 1024).toFixed(2)} GB`;
          const shared = r.peak_shared_vram_mb ? `shared ${(r.peak_shared_vram_mb / 1024).toFixed(2)} GB` : "";
          vramHtml = `
            <div class="vram-cell">
              <div class="mono">${esc(label)}</div>
              <div class="vram-bar-track"><div class="vram-bar-fill ${barCls}" style="width:${ratio}%"></div></div>
              ${shared ? `<span class="subline mono">${esc(shared)}</span>` : ""}
            </div>
          `;
        }

        const isClean = r.exit_status === "clean";
        const statusLabel = isClean ? "Clean" : `Crash (${r.exit_status || "error"})`;
        const logBtn = r.log_id != null
          ? `<button class="btn btn-accent btn-sm view-log-btn" data-log-id="${esc(r.log_id)}" type="button">View Log #${esc(r.log_id)}</button>`
          : `<span class="subline">Telemetry only</span>`;

        return `
          <tr>
            <td>
              <span class="ver-pill mono">${esc(r.minivi_version)}</span>
              <span class="subline mono">${esc(r.day || "")}</span>
            </td>
            <td>
              <span class="vendor-badge vendor-${esc(detectVendor(r.gpu))}">${esc(detectVendor(r.gpu))}</span>
              <strong>${esc(r.gpu)}</strong>${r.vram_gb ? ` <span class="mono" style="color:var(--text-muted)">(${esc(r.vram_gb)} GB)</span>` : ""}
              ${cpuLine ? `<span class="subline">${esc(cpuLine)}</span>` : ""}
            </td>
            <td>
              <span>${esc(presetParts.join(" · "))}</span>
              ${r.preset ? `<span class="subline">${esc(r.preset)}</span>` : ""}
            </td>
            <td class="num mono">
              <strong>${esc(Number(r.avg_fps).toFixed(1))}</strong>
              ${minMaxSub ? `<span class="subline">${esc(minMaxSub)}</span>` : ""}
            </td>
            <td class="num mono">
              ${r.avg_frametime_ms != null ? `${esc(Number(r.avg_frametime_ms).toFixed(1))} ms` : "—"}
              ${r.cpu_submit_ms != null ? `<span class="subline">CPU ${esc(Number(r.cpu_submit_ms).toFixed(1))} ms</span>` : ""}
            </td>
            <td>${vramHtml}</td>
            <td class="num mono">${esc(formatDuration(r.duration_secs))}</td>
            <td>
              <span class="${isClean ? "status-clean" : "status-crash"}">${esc(statusLabel)}</span>
              ${(r.dred_count || 0) > 0 ? `<span class="subline status-crash">DRED ×${esc(r.dred_count)}</span>` : ""}
            </td>
            <td>${logBtn}</td>
          </tr>
        `;
      })
      .join("");
  }

  updateSortHeaders();
}

function updateSortHeaders() {
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.classList.remove("sort-asc", "sort-desc");
    const tbl = th.getAttribute("data-table");
    const key = th.getAttribute("data-sort");
    if (state.sort[tbl] && state.sort[tbl].key === key) {
      th.classList.add(state.sort[tbl].dir === "asc" ? "sort-asc" : "sort-desc");
    }
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  const isGpus = tab === "gpus";
  els.tabGpus.classList.toggle("active", isGpus);
  els.tabGpus.setAttribute("aria-selected", String(isGpus));
  els.tabRuns.classList.toggle("active", !isGpus);
  els.tabRuns.setAttribute("aria-selected", String(!isGpus));
  els.panelGpus.classList.toggle("hidden", !isGpus);
  els.panelRuns.classList.toggle("hidden", isGpus);
}

function showError(msg) {
  els.statusBox.innerHTML = `<span>${esc(msg)}</span><button id="retryFetchBtn" class="btn btn-ghost btn-sm" type="button">Retry</button>`;
  els.statusBox.classList.remove("hidden");
  document.getElementById("retryFetchBtn")?.addEventListener("click", () => loadPlayability(true));
}

function hideError() {
  els.statusBox.classList.add("hidden");
  els.statusBox.innerHTML = "";
}

async function loadPlayability(fresh = false) {
  hideError();
  els.refreshBtn.disabled = true;
  try {
    const url = fresh ? `${API_BASE}/playability?fresh=1` : `${API_BASE}/playability`;
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
    const data = await res.json();
    state.data = data;
    populateVersionDropdown(data.versions || []);
    renderSummaryAndCompare();
    renderTables();
  } catch (err) {
    showError(`Unable to reach MiniXS Playability API (${err.message}).`);
  } finally {
    els.refreshBtn.disabled = false;
  }
}

function renderLogLines() {
  const text = state.modalLogText || "";
  const query = els.logSearchInput.value.trim().toLowerCase();
  const onlyMatches = els.logFilterOnlyMatches.checked;
  const lines = text.split("\n");
  const frag = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    const isMatch = query.length > 0 && lower.includes(query);
    if (onlyMatches && query.length > 0 && !isMatch) continue;

    let cls = "log-line";
    if (/\berror\b|\bfatal\b|\bdred\b|device_removed|0x887a/i.test(line)) cls += " log-line-err";
    else if (/\bwarn\b/i.test(line)) cls += " log-line-warn";
    else if (/dynamic vram|auto-selected|auto stream budget|texheap|reclaim/i.test(line)) cls += " log-line-vram";
    if (isMatch) cls += " log-line-match";

    frag.push(`<span class="${cls}">${esc(line)}</span>`);
  }

  els.logContentWrap.innerHTML = frag.length
    ? frag.join("")
    : `<span class="log-line">No log lines match your filter.</span>`;
}

async function openLogModal(logId) {
  els.logModal.classList.remove("hidden");
  els.logModalTitle.textContent = `Sanitized Telemetry Log #${logId}`;
  els.logModalMeta.textContent = "Fetching sanitized log from api.minixs.dev…";
  els.logSearchInput.value = "";
  els.logFilterOnlyMatches.checked = false;
  els.logContentWrap.textContent = "Loading…";
  state.modalLogText = "";

  try {
    const res = await fetch(`${API_BASE}/playability/log/${encodeURIComponent(logId)}`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    const metaParts = [
      payload.minivi_version,
      payload.gpu,
      formatRes(payload.res),
      formatRt(payload.rt_mode),
      payload.avg_fps != null ? `${payload.avg_fps} avg FPS` : null,
    ].filter(Boolean);
    els.logModalMeta.textContent = metaParts.join(" · ");
    state.modalLogText = payload.log_text || "(Empty log)";
    renderLogLines();
  } catch (err) {
    els.logModalMeta.textContent = "Failed to load log";
    els.logContentWrap.textContent = `Could not load sanitized log #${logId}: ${err.message}`;
  }
}

function closeLogModal() {
  els.logModal.classList.add("hidden");
}

function bindEvents() {
  els.refreshBtn.addEventListener("click", () => loadPlayability(true));
  els.tabGpus.addEventListener("click", () => switchTab("gpus"));
  els.tabRuns.addEventListener("click", () => switchTab("runs"));

  els.searchInput.addEventListener("input", () => {
    state.filters.search = els.searchInput.value;
    renderTables();
  });

  els.versionSelect.addEventListener("change", () => {
    state.filters.version = els.versionSelect.value;
    renderTables();
  });

  els.hasLogToggle.addEventListener("change", () => {
    state.filters.hasLog = els.hasLogToggle.checked;
    renderTables();
  });

  els.clearFiltersBtn.addEventListener("click", () => {
    state.filters = { search: "", version: "all", vendor: "all", vram: "all", res: "all", rt: "all", hasLog: false };
    els.searchInput.value = "";
    els.versionSelect.value = "all";
    els.hasLogToggle.checked = false;
    document.querySelectorAll(".pill-group").forEach((grp) => {
      grp.querySelectorAll(".pill").forEach((p) => p.classList.toggle("active", p.dataset.val === "all"));
    });
    renderTables();
  });

  document.querySelectorAll(".pill-group").forEach((group) => {
    const filterKey = group.getAttribute("data-filter");
    group.addEventListener("click", (ev) => {
      const btn = ev.target.closest(".pill");
      if (!btn) return;
      group.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      state.filters[filterKey] = btn.dataset.val;
      renderTables();
    });
  });

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const tbl = th.getAttribute("data-table");
      const key = th.getAttribute("data-sort");
      const cur = state.sort[tbl];
      if (cur.key === key) {
        cur.dir = cur.dir === "desc" ? "asc" : "desc";
      } else {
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
    const btn = ev.target.closest(".view-log-btn");
    if (!btn) return;
    openLogModal(btn.getAttribute("data-log-id"));
  });

  els.closeLogModalBtn.addEventListener("click", closeLogModal);
  els.logModal.addEventListener("click", (ev) => {
    if (ev.target === els.logModal) closeLogModal();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !els.logModal.classList.contains("hidden")) closeLogModal();
  });

  els.logSearchInput.addEventListener("input", renderLogLines);
  els.logFilterOnlyMatches.addEventListener("change", renderLogLines);

  els.copyLogBtn.addEventListener("click", async () => {
    if (!state.modalLogText) return;
    try {
      await navigator.clipboard.writeText(state.modalLogText);
      const prev = els.copyLogBtn.textContent;
      els.copyLogBtn.textContent = "Copied!";
      setTimeout(() => { els.copyLogBtn.textContent = prev; }, 1400);
    } catch {
      els.copyLogBtn.textContent = "Copy failed";
    }
  });
}

bindEvents();
loadPlayability(false);
