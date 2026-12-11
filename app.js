"use strict";

const API_BASE = "https://api.minixs.dev";

const state = {
  data: null,
  tab: "gpus",
  selectedRunId: null,
  runsPageLimit: 150,
  currentLogText: "",
  logCache: new Map(),
  filters: {
    search: "",
    vendor: "all",
    vram: "all",
    res: "all",
    rt: "all",
    version: "all",
    os: "all",
    d3d12: "all",
    gpuSort: "runs",
    hasLog: false,
    runsSort: "recent",
    relChannel: "all",
    relRt: "all",
    relRes: "all",
    relVendor: "all",
    relOs: "all",
  },
};

const els = {
  brandHomeLink: document.getElementById("brandHomeLink"),
  tabGpus: document.getElementById("tabGpus"),
  tabReleases: document.getElementById("tabReleases"),
  tabRuns: document.getElementById("tabRuns"),
  tabCalibration: document.getElementById("tabCalibration"),
  tabGpuCount: document.getElementById("tabGpuCount"),
  tabReleaseCount: document.getElementById("tabReleaseCount"),
  tabRunCount: document.getElementById("tabRunCount"),
  panelGpus: document.getElementById("panelGpus"),
  panelReleases: document.getElementById("panelReleases"),
  panelRuns: document.getElementById("panelRuns"),
  panelCalibration: document.getElementById("panelCalibration"),
  liveBadgeText: document.getElementById("liveBadgeText"),
  refreshBtn: document.getElementById("refreshBtn"),
  heroVerdict: document.getElementById("heroVerdict"),
  heroScoreLabel: document.getElementById("heroScoreLabel"),
  heroScorePct: document.getElementById("heroScorePct"),
  heroScoreDelta: document.getElementById("heroScoreDelta"),
  statRuns: document.getElementById("statRuns"),
  statGpus: document.getElementById("statGpus"),
  statDred: document.getElementById("statDred"),
  statusBox: document.getElementById("statusBox"),
  gpuToolbarMeta: document.getElementById("gpuToolbarMeta"),
  searchInput: document.getElementById("searchInput"),
  vendorSelect: document.getElementById("vendorSelect"),
  vramSelect: document.getElementById("vramSelect"),
  resSelect: document.getElementById("resSelect"),
  rtSelect: document.getElementById("rtSelect"),
  versionSelect: document.getElementById("versionSelect"),
  osSelect: document.getElementById("osSelect"),
  d3d12Select: document.getElementById("d3d12Select"),
  gpuSortSelect: document.getElementById("gpuSortSelect"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  gpuCardsList: document.getElementById("gpuCardsList"),
  releaseToolbarMeta: document.getElementById("releaseToolbarMeta"),
  releaseChannelSelect: document.getElementById("releaseChannelSelect"),
  releaseRtSelect: document.getElementById("releaseRtSelect"),
  releaseResSelect: document.getElementById("releaseResSelect"),
  releaseVendorSelect: document.getElementById("releaseVendorSelect"),
  releaseOsSelect: document.getElementById("releaseOsSelect"),
  releaseCardsList: document.getElementById("releaseCardsList"),
  runsHeading: document.getElementById("runsHeading"),
  runsToolbarMeta: document.getElementById("runsToolbarMeta"),
  activeFilterChip: document.getElementById("activeFilterChip"),
  activeFilterText: document.getElementById("activeFilterText"),
  clearActiveFilterBtn: document.getElementById("clearActiveFilterBtn"),
  hasLogToggle: document.getElementById("hasLogToggle"),
  runsOsSelect: document.getElementById("runsOsSelect"),
  runsD3d12Select: document.getElementById("runsD3d12Select"),
  runsSortSelect: document.getElementById("runsSortSelect"),
  runsListPane: document.getElementById("runsListPane"),
  logTitle: document.getElementById("logTitle"),
  logMeta: document.getElementById("logMeta"),
  copyLogBtn: document.getElementById("copyLogBtn"),
  logSearchInput: document.getElementById("logSearchInput"),
  logOnlyMatches: document.getElementById("logOnlyMatches"),
  logViewer: document.getElementById("logViewer"),
};

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function round1(n) { return Math.round(n * 10) / 10; }

function detectVendor(gpu) {
  const s = String(gpu || "").toLowerCase();
  if (/nvidia|geforce|\brtx\b|\bgtx\b|quadro/.test(s)) return "nvidia";
  if (/amd|radeon|\brx\s*\d/.test(s)) return "amd";
  if (/intel|\barc\s/.test(s)) return "intel";
  return "other";
}

function vendorLabel(v) {
  if (v === "nvidia") return "NVIDIA";
  if (v === "amd") return "AMD";
  if (v === "intel") return "Intel";
  return "GPU";
}

function formatRes(res) {
  const s = String(res || "").toLowerCase();
  if (s === "4k" || s.includes("3840")) return "4K";
  if (s === "1440p" || s.includes("2560")) return "1440p";
  if (s === "1080p" || s.includes("1920")) return "1080p";
  if (s === "720p" || s.includes("1280")) return "720p";
  return res ? String(res) : "—";
}

function resKey(res) { return formatRes(res).toLowerCase(); }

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
  if (s === "hw") return "RT ON";
  if (s === "sw") return "RT SW";
  return "RT OFF";
}

function formatDuration(secs) {
  if (secs == null) return "—";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function formatAgoFromUnix(ts) {
  if (!ts) return "";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts));
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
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

function matchesVram(vramGb, tier) {
  if (tier === "all") return true;
  if (vramGb == null) return false;
  if (tier === "6") return vramGb <= 6;
  if (tier === "8") return vramGb > 6 && vramGb <= 9;
  if (tier === "12") return vramGb > 9 && vramGb <= 14;
  if (tier === "16") return vramGb > 14;
  return true;
}

function matchesVersion(ver, fVer) {
  if (fVer === "all") return true;
  const s = String(ver || "");
  if (fVer === "v2.1") return s.startsWith("v2.1");
  return s === fVer;
}

function median(vals) {
  if (!vals || !vals.length) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function weightedMedian(items) {
  if (!items || !items.length) return 0;
  const sorted = items.slice().sort((a, b) => a.v - b.v);
  let totalW = 0;
  for (const it of sorted) totalW += it.w;
  if (totalW <= 0) return sorted[Math.floor(sorted.length / 2)].v;
  const half = totalW / 2;
  let acc = 0;
  for (let i = 0; i < sorted.length; i++) {
    acc += sorted[i].w;
    if (acc >= half) return sorted[i].v;
  }
  return sorted[sorted.length - 1].v;
}

const CONFIG_FLAG_LABELS = {
  old_driver: "Outdated GPU driver",
  nv_heap_512: "512 MiB NVIDIA shader heap",
  no_agility_sdk: "Missing Agility SDK",
  wrong_upscaler: "Wrong vendor upscaler",
  vram_mismatch: "VRAM / resolution mismatch",
  low_mem_pagefile: "Low RAM / pagefile pressure",
};

function formatConfigFlags(flags) {
  if (!flags || !flags.length) return "";
  return flags.map((f) => CONFIG_FLAG_LABELS[f] || f).join(" · ");
}

function findPreviousStableVersion(targetVer, availableVersions) {
  if (!targetVer || !availableVersions || !availableVersions.length) return null;
  const stables = availableVersions
    .filter((v) => classifyReleaseChannel(v) === "stable")
    .sort(compareSemverDesc);
  for (const sv of stables) {
    if (compareSemverDesc(sv, targetVer) > 0) return sv;
  }
  return null;
}

/**
 * Objective Playability % (0-100) from calibrated runs (config-confidence weighted):
 *  40% Weighted median frame rate (scaled to 30 FPS target, FG off; outlier-resistant)
 *  35% Weighted crash-free rate
 *  15% Weighted DRED-free rate
 *  10% Weighted VRAM headroom (within card budget)
 * Misconfigured runs (outdated drivers, default 512 MiB NVIDIA shader heap,
 * missing Agility SDK, wrong vendor upscaler, extreme VRAM/res mismatch, or
 * low RAM/pagefile) remain visible but carry reduced weight (0.20x–0.45x).
 * Stability guardrail: < 60% weighted crash-free caps score at 59% ("Unstable").
 * Sample-size confidence: < 5 runs gently shrinks > 72% scores toward 72%
 * until 5 calibrated runs are logged so single-run outliers never skew rankings.
 */
function computePlayabilityMetrics(runs) {
  if (!runs || !runs.length) {
    return {
      runs: 0,
      misconfigCount: 0,
      avgFps: 0,
      minFps: null,
      maxFps: null,
      cleanPct: 0,
      dredPct: 0,
      peakVramMb: null,
      budgetMb: null,
      vramRatio: null,
      score: 0,
      rawScore: 0,
      lowSample: false,
      grade: "Rough",
      tone: "rough",
      segments: 1,
      unstableCap: false,
      logCount: 0,
      latestTs: 0,
      rtOnRuns: 0,
      rtOnFps: null,
      rtOffRuns: 0,
      rtOffFps: null,
      topPreset: "",
    };
  }

  let minFps = null, maxFps = null;
  let weightSum = 0, cleanW = 0, dredW = 0, misconfigCount = 0, logCount = 0, latestTs = 0;
  let vramSum = 0, vramN = 0, budgetSum = 0, budgetN = 0, vramScoreSum = 0, vramScoreW = 0;
  const allFps = [];
  const rtOnFpsArr = [];
  const rtOffFpsArr = [];
  const presetCounts = new Map();

  for (const r of runs) {
    const w = (typeof r.config_weight === "number" && r.config_weight > 0) ? r.config_weight : 1.0;
    const fps = Number(r.avg_fps || 0);
    weightSum += w;
    if (w < 0.999) misconfigCount++;
    allFps.push({ v: fps, w });
    if (r.min_fps != null && (minFps == null || r.min_fps < minFps)) minFps = Number(r.min_fps);
    if (r.max_fps != null && (maxFps == null || r.max_fps > maxFps)) maxFps = Number(r.max_fps);
    if (r.exit_status === "clean") cleanW += w;
    if ((r.dred_count || 0) === 0 && (r.device_removed_count || 0) === 0) dredW += w;
    if (r.log_id != null) logCount++;
    if ((r.received_at || 0) > latestTs) latestTs = r.received_at;

    const isRt = String(r.rt_mode || "off") !== "off";
    if (isRt) rtOnFpsArr.push({ v: fps, w });
    else rtOffFpsArr.push({ v: fps, w });

    const pTag = `${formatRes(r.res)} · ${formatRt(r.rt_mode)}`;
    presetCounts.set(pTag, (presetCounts.get(pTag) || 0) + w);

    if (r.peak_vram_mb != null) {
      vramSum += r.peak_vram_mb;
      vramN++;
      const bud = r.min_vram_budget_mb || (r.vram_gb ? r.vram_gb * 1024 : null);
      if (bud && bud > 0) {
        budgetSum += bud;
        budgetN++;
        const ratio = r.peak_vram_mb / bud;
        // 1.0 when <= 0.96 budget, degrades smoothly down to 0.2 at 1.3x spill
        const vPts = ratio <= 0.96 ? 10 : Math.max(2, 10 - (ratio - 0.96) * 24);
        vramScoreSum += vPts * w;
        vramScoreW += w;
      }
    }
  }

  const n = runs.length;
  const denom = weightSum > 0 ? weightSum : n;
  const avgFps = round1(weightedMedian(allFps));
  const cleanPct = round1((cleanW / denom) * 100);
  const dredPct = round1((dredW / denom) * 100);
  const fpsPts = Math.min(1, avgFps / 30) * 40;
  const cleanPts = (cleanPct / 100) * 35;
  const dredPts = (dredPct / 100) * 15;
  const vramPts = vramScoreW > 0 ? (vramScoreSum / vramScoreW) : 8;

  let rawScore = round1(Math.min(100, fpsPts + cleanPts + dredPts + vramPts));
  let unstableCap = false;
  if (cleanPct < 60) {
    rawScore = Math.min(rawScore, 59.0);
    unstableCap = true;
  }

  const lowSample = n < 5;
  const score = (lowSample && !unstableCap && rawScore > 72.0)
    ? round1((rawScore * n + 72.0 * 2) / (n + 2))
    : rawScore;

  let grade, tone, segments;
  if (unstableCap) {
    grade = "Unstable";
    tone = "rough";
    segments = 2;
  } else if (score >= 85) {
    grade = "Great";
    tone = "great";
    segments = 5;
  } else if (score >= 70) {
    grade = "Playable";
    tone = "playable";
    segments = 4;
  } else if (score >= 55) {
    grade = "Borderline";
    tone = "borderline";
    segments = 3;
  } else {
    grade = "Rough";
    tone = "rough";
    segments = 2;
  }

  let topPreset = "";
  let topCount = -1;
  for (const [k, c] of presetCounts.entries()) {
    if (c > topCount) { topCount = c; topPreset = k; }
  }

  const peakVramMb = vramN ? Math.round(vramSum / vramN) : null;
  const budgetMb = budgetN ? Math.round(budgetSum / budgetN) : null;
  const vramRatio = peakVramMb && budgetMb ? peakVramMb / budgetMb : null;

  return {
    runs: n,
    misconfigCount,
    avgFps,
    minFps: minFps != null ? round1(minFps) : null,
    maxFps: maxFps != null ? round1(maxFps) : null,
    cleanPct,
    dredPct,
    peakVramMb,
    budgetMb,
    vramRatio,
    score,
    rawScore,
    lowSample,
    grade,
    tone,
    segments,
    unstableCap,
    logCount,
    latestTs,
    rtOnRuns: rtOnFpsArr.length,
    rtOnFps: rtOnFpsArr.length ? round1(weightedMedian(rtOnFpsArr)) : null,
    rtOffRuns: rtOffFpsArr.length,
    rtOffFps: rtOffFpsArr.length ? round1(weightedMedian(rtOffFpsArr)) : null,
    topPreset,
  };
}

function isLinuxOs(osVal) {
  const s = String(osVal || "").trim().toLowerCase();
  if (!s) return false;
  if (s.includes("windows") || /^win\s*1[01]\b/.test(s) || s.includes("macos") || s.includes("darwin")) {
    return false;
  }
  return true;
}

function matchesOs(osVal, filterOs) {
  if (filterOs === "all") return true;
  const s = String(osVal || "").trim().toLowerCase();
  if (filterOs === "win11") return s.includes("windows") && s.includes("11");
  if (filterOs === "win10") return s.includes("windows") && s.includes("10");
  if (filterOs === "linux") return isLinuxOs(osVal);
  return true;
}

function formatOsShort(osVal) {
  const raw = String(osVal || "").trim();
  const s = raw.toLowerCase();
  if (!raw) return "";
  if (s.includes("windows") && s.includes("11")) return "Win11";
  if (s.includes("windows") && s.includes("10")) return "Win10";
  if (isLinuxOs(raw)) {
    const clean = raw.length > 22 ? `${raw.slice(0, 21)}…` : raw;
    return s.includes("linux") ? clean : `Linux · ${clean}`;
  }
  return raw;
}

function osFilterLabel(filterOs) {
  if (filterOs === "win11") return "Windows 11";
  if (filterOs === "win10") return "Windows 10";
  if (filterOs === "linux") return "Linux (Wine / Proton)";
  return filterOs;
}

function getFilteredRuns() {
  const runs = state.data?.runs || [];
  const f = state.filters;
  const q = f.search.trim().toLowerCase();

  return runs.filter((r) => {
    if (!matchesVersion(r.minivi_version, f.version)) return false;
    if (f.vendor !== "all" && detectVendor(r.gpu) !== f.vendor) return false;
    if (!matchesVram(r.vram_gb, f.vram)) return false;
    if (f.res !== "all" && resKey(r.res) !== f.res) return false;
    if (f.rt === "on" && String(r.rt_mode || "off") === "off") return false;
    if (f.rt === "off" && String(r.rt_mode || "off") !== "off") return false;
    if (!matchesOs(r.os, f.os)) return false;
    if (f.d3d12 !== "all" && String(r.d3d12_mode || "") !== f.d3d12) return false;
    if (q) {
      const hay = `${r.gpu || ""} ${r.cpu || ""} ${r.minivi_version || ""} ${r.driver || ""} ${r.os || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderSegments(count, tone) {
  let html = `<span class="segs" aria-hidden="true">`;
  for (let i = 0; i < 5; i++) {
    html += `<span class="seg ${i < count ? "on-" + tone : ""}"></span>`;
  }
  return html + `</span>`;
}

function toneForPct(pct) {
  if (pct >= 90) return "great";
  if (pct >= 75) return "borderline";
  return "rough";
}

function toneForFps(fps) {
  if (fps >= 28) return "great";
  if (fps >= 20) return "playable";
  if (fps >= 14) return "borderline";
  return "rough";
}

function renderHero() {
  const allRuns = state.data?.runs || [];
  const summary = state.data?.summary || {};
  const byVer = new Map();
  for (const r of allRuns) {
    const v = String(r.minivi_version || "").trim();
    if (!v) continue;
    if (!byVer.has(v)) byVer.set(v, []);
    byVer.get(v).push(r);
  }
  const allVersions = Array.from(byVer.keys()).sort(compareSemverDesc);
  const stableVersions = allVersions.filter((v) => classifyReleaseChannel(v) === "stable");

  // Focus on the newest stable build with >= 5 verified runs; fall back to newest release with >= 5 runs or newest overall.
  const focusVer =
    stableVersions.find((v) => (byVer.get(v)?.length || 0) >= 5) ||
    allVersions.find((v) => (byVer.get(v)?.length || 0) >= 5) ||
    stableVersions[0] ||
    allVersions[0] ||
    null;

  const focusRuns = (focusVer && byVer.get(focusVer)) || allRuns;
  const focusM = computePlayabilityMetrics(focusRuns);
  const prevStableVer = focusVer ? findPreviousStableVersion(focusVer, allVersions) : null;
  const prevStableM = prevStableVer ? computePlayabilityMetrics(byVer.get(prevStableVer)) : null;

  els.liveBadgeText.textContent = `${summary.total_verified_runs ?? allRuns.length} runs`;
  els.statRuns.textContent = String(summary.total_verified_runs ?? allRuns.length);
  els.statGpus.textContent = String(summary.unique_gpus ?? 0);
  els.statDred.textContent = `${summary.overall_dred_free_pct ?? focusM.dredPct}%`;

  if (focusVer) {
    const chLabel = classifyReleaseChannel(focusVer) === "stable" ? "LATEST STABLE" : "LATEST RC";
    els.heroScoreLabel.textContent = `${chLabel} PLAYABILITY (${focusVer})`;
  } else {
    els.heroScoreLabel.textContent = "OVERALL PLAYABILITY";
  }
  els.heroScorePct.textContent = `${focusM.score.toFixed(1)}%`;
  els.heroScorePct.className = `score-big mono t-${focusM.tone}`;

  if (prevStableM && prevStableVer) {
    const delta = round1(focusM.score - prevStableM.score);
    const sign = delta > 0 ? "+" : "";
    const cls = delta >= 0 ? "t-great" : "t-rough";
    els.heroScoreDelta.innerHTML = `<span class="${cls}">${sign}${delta}% vs ${esc(prevStableVer)}</span> · ${focusM.cleanPct}% clean`;
  } else {
    els.heroScoreDelta.textContent = `${focusM.cleanPct}% clean · ${focusM.avgFps} avg fps`;
  }

  els.heroVerdict.textContent = focusM.score >= 82 ? "Yes." : focusM.score >= 65 ? "Mostly." : "In progress.";
}

function renderGpus() {
  const runs = getFilteredRuns();
  const byGpu = new Map();
  for (const r of runs) {
    const key = String(r.gpu || "Unknown GPU").trim();
    if (!byGpu.has(key)) byGpu.set(key, []);
    byGpu.get(key).push(r);
  }

  const cards = [];
  for (const [gpu, gRuns] of byGpu.entries()) {
    const m = computePlayabilityMetrics(gRuns);
    let vramGb = null;
    let latestVer = "";
    let linuxRuns = 0;
    let linuxDistro = "";
    for (const r of gRuns) {
      if (r.vram_gb != null && (vramGb == null || r.vram_gb > vramGb)) vramGb = r.vram_gb;
      if (r.minivi_version && (!latestVer || compareSemverDesc(r.minivi_version, latestVer) < 0)) {
        latestVer = r.minivi_version;
      }
      if (isLinuxOs(r.os)) {
        linuxRuns++;
        if (!linuxDistro && r.os) linuxDistro = String(r.os).trim();
      }
    }
    cards.push({ gpu, vendor: detectVendor(gpu), vramGb, latestVer, linuxRuns, linuxDistro, m });
  }

  const sortMode = state.filters.gpuSort;
  cards.sort((a, b) => {
    if (sortMode === "score") return (b.m.score - a.m.score) || (b.m.runs - a.m.runs);
    if (sortMode === "fps") return (b.m.avgFps - a.m.avgFps) || (b.m.runs - a.m.runs);
    if (sortMode === "clean") return (b.m.cleanPct - a.m.cleanPct) || (b.m.runs - a.m.runs);
    return (b.m.runs - a.m.runs) || (b.m.score - a.m.score);
  });

  els.tabGpuCount.textContent = String(cards.length);
  els.gpuToolbarMeta.textContent = `${cards.length} cards · ${runs.length} calibrated runs`;

  if (!cards.length) {
    els.gpuCardsList.innerHTML = `<div class="empty-card">No verified GPUs match the active filters.</div>`;
    return;
  }

  els.gpuCardsList.innerHTML = cards
    .map((c, idx) => {
      const m = c.m;
      const fpsPct = Math.min(100, Math.round((m.avgFps / 35) * 100));
      const fpsTone = toneForFps(m.avgFps);
      const cleanTone = toneForPct(m.cleanPct);
      const vramPct = m.vramRatio != null ? Math.min(100, Math.round(m.vramRatio * 100)) : 50;
      const vramTone = m.vramRatio != null && m.vramRatio > 1.02 ? "borderline" : "blue";
      const vramText = m.peakVramMb != null
        ? (m.budgetMb ? `${(m.peakVramMb / 1024).toFixed(2)} / ${(m.budgetMb / 1024).toFixed(1)} GB` : `${(m.peakVramMb / 1024).toFixed(2)} GB`)
        : "—";
      const rangeStr = m.minFps != null && m.maxFps != null ? ` (${m.minFps}–${m.maxFps})` : "";
      const rtOnChip = m.rtOnRuns ? `RT on · ${m.rtOnRuns} (${m.rtOnFps} fps)` : "RT on · 0 runs";
      const rtOffChip = m.rtOffRuns ? `RT off · ${m.rtOffRuns} (${m.rtOffFps} fps)` : "RT off · 0 runs";
      const gradeSub = m.unstableCap
        ? `${m.runs} runs · High crash rate (capped from ${m.avgFps} fps)`
        : `${m.runs} verified run${m.runs === 1 ? "" : "s"} · ${m.dredPct}% DRED-free`;
      const ago = m.latestTs ? `Updated ${formatAgoFromUnix(m.latestTs)}` : "";

      const linuxTag = c.linuxRuns > 0
        ? (c.linuxRuns === m.runs
          ? `<span class="tag tag-linux mono" title="Verified Linux (Wine / Proton) runs">${esc(formatOsShort(c.linuxDistro || "Linux"))}</span>`
          : `<span class="tag tag-linux mono" title="${esc(c.linuxRuns)} verified Linux (Wine / Proton) run(s)">Linux · ${esc(c.linuxRuns)}</span>`)
        : "";

      return `
        <article class="pw-card ${idx === 0 ? "pw-card-featured" : ""}">
          <div class="pw-head">
            <div class="pw-id">
              <div class="pw-title-row">
                <h3 class="pw-name">${esc(c.gpu)}</h3>
                ${c.vramGb ? `<span class="tag mono">${esc(c.vramGb)} GB</span>` : ""}
                <span class="tag tag-${esc(c.vendor)}">${esc(vendorLabel(c.vendor))}</span>
                ${linuxTag}
                ${c.latestVer ? `<span class="tag tag-muted mono">${esc(c.latestVer)}</span>` : ""}
                ${m.lowSample ? `<span class="tag tag-low" title="Fewer than 5 verified runs — confidence-weighted toward 72% until 5 runs are logged">Low sample</span>` : ""}
              </div>
              <div class="pw-grade-row">
                ${renderSegments(m.segments, m.tone)}
                <span class="pw-grade-label t-${m.tone}">${esc(m.grade)}</span>
                <span class="pw-grade-sub">· ${esc(gradeSub)}</span>
              </div>
            </div>

            <div class="pw-score-col">
              <div class="pw-pct mono t-${m.tone}" title="Playability score: 40% Median FPS + 35% Crash-Free + 15% DRED-Free + 10% VRAM${m.lowSample ? ` (confidence-weighted from ${m.rawScore.toFixed(1)}% for n=${m.runs})` : ""}">${esc(m.score.toFixed(1))}%</div>
              <div class="pw-sub-metric mono">${esc(m.avgFps.toFixed(1))} med fps · ${esc(m.topPreset || "Calibrated")}</div>
            </div>
          </div>

          <div class="pw-bars">
            <div class="bar-row">
              <span class="bar-label">Frame rate</span>
              <div class="bar-track"><div class="bar-fill fill-${fpsTone}" style="width:${fpsPct}%"></div></div>
              <span class="bar-val mono t-${fpsTone === "great" ? "great" : ""}">${esc(m.avgFps.toFixed(1))} fps${esc(rangeStr)}</span>
            </div>
            <div class="bar-row">
              <span class="bar-label">Stability (clean)</span>
              <div class="bar-track"><div class="bar-fill fill-${cleanTone}" style="width:${Math.round(m.cleanPct)}%"></div></div>
              <span class="bar-val mono t-${cleanTone}">${esc(m.cleanPct.toFixed(1))}% clean · ${esc(m.dredPct.toFixed(0))}% DRED</span>
            </div>
            <div class="bar-row">
              <span class="bar-label">Peak VRAM</span>
              <div class="bar-track"><div class="bar-fill fill-${vramTone}" style="width:${vramPct}%"></div></div>
              <span class="bar-val mono">${esc(vramText)}</span>
            </div>
          </div>

          <div class="pw-foot">
            <div class="pw-meta-chips">
              <span class="meta-pill mono">${esc(rtOnChip)}</span>
              <span class="meta-pill mono">${esc(rtOffChip)}</span>
              ${ago ? `<span class="pw-foot-note mono">${esc(ago)}</span>` : ""}
            </div>
            <div class="pw-actions">
              <button class="btn-outline gpu-runs-btn" data-gpu="${esc(c.gpu)}" data-logs-only="0" type="button">Runs (${esc(m.runs)})</button>
              <button class="btn-solid gpu-runs-btn" data-gpu="${esc(c.gpu)}" data-logs-only="${m.logCount > 0 ? "1" : "0"}" type="button">
                ${m.logCount > 0 ? `View Logs (${esc(m.logCount)})` : "Inspect Runs"}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function classifyReleaseChannel(ver) {
  const s = String(ver || "").trim();
  if (!s.includes("-")) return "stable";
  if (/-(rc|beta)\.\d+/i.test(s)) return "beta";
  return "test";
}

function renderReleases() {
  const allRuns = state.data?.runs || [];
  const f = state.filters;
  const filtered = allRuns.filter((r) => {
    if (f.relRt === "on" && String(r.rt_mode || "off") === "off") return false;
    if (f.relRt === "off" && String(r.rt_mode || "off") !== "off") return false;
    if (f.relRes !== "all" && resKey(r.res) !== f.relRes) return false;
    if (f.relVendor !== "all" && detectVendor(r.gpu) !== f.relVendor) return false;
    if (!matchesOs(r.os, f.relOs)) return false;
    return true;
  });

  const byVer = new Map();
  for (const r of filtered) {
    const v = String(r.minivi_version || "").trim();
    if (!v) continue;
    if (!byVer.has(v)) byVer.set(v, []);
    byVer.get(v).push(r);
  }

  const allVersions = Array.from(byVer.keys()).sort(compareSemverDesc);
  const versions =
    f.relChannel === "all"
      ? allVersions
      : allVersions.filter((v) => classifyReleaseChannel(v) === f.relChannel);

  const visibleRunCount = versions.reduce((sum, v) => sum + (byVer.get(v)?.length || 0), 0);
  els.tabReleaseCount.textContent = String(allVersions.length);
  els.releaseToolbarMeta.textContent = `${versions.length} official release${versions.length === 1 ? "" : "s"} · ${visibleRunCount} calibrated run${visibleRunCount === 1 ? "" : "s"}`;

  if (!versions.length) {
    els.releaseCardsList.innerHTML = `<div class="empty-card">No release runs match the active filters.</div>`;
    return;
  }

  const stableScores = new Map();
  for (const v of allVersions) {
    if (classifyReleaseChannel(v) === "stable") {
      stableScores.set(v, computePlayabilityMetrics(byVer.get(v)).score);
    }
  }
  const latestStable = state.data?.summary?.latest_stable || allVersions.find((v) => classifyReleaseChannel(v) === "stable") || "v2.1.2";
  const latestRc = state.data?.summary?.latest_rc || "";

  const renderCard = (ver, featured) => {
    const vRuns = byVer.get(ver);
    const m = computePlayabilityMetrics(vRuns);
    const gpuCount = new Set(vRuns.map((r) => r.gpu)).size;
    const fpsPct = Math.min(100, Math.round((m.avgFps / 35) * 100));
    const fpsTone = toneForFps(m.avgFps);
    const cleanTone = toneForPct(m.cleanPct);
    const dredTone = toneForPct(m.dredPct);
    const channel = classifyReleaseChannel(ver);

    let badgeHtml = "";
    if (ver === latestRc) badgeHtml = `<span class="tag tag-rc">Latest Beta / RC</span>`;
    else if (ver === latestStable) badgeHtml = `<span class="tag tag-stable">Latest Stable</span>`;
    else if (channel === "stable") badgeHtml = `<span class="tag tag-stable">Public</span>`;
    else if (channel === "beta") badgeHtml = `<span class="tag tag-rc">Beta / RC</span>`;
    else badgeHtml = `<span class="tag tag-muted">Test Build</span>`;

    const prevStable = findPreviousStableVersion(ver, allVersions);
    const prevScore = prevStable ? stableScores.get(prevStable) : null;
    let deltaText = "";
    if (prevScore != null) {
      const d = round1(m.score - prevScore);
      const cls = d >= 0 ? "t-great" : "t-rough";
      deltaText = `<span class="mono ${cls}">${d >= 0 ? "+" : ""}${d}% vs ${esc(prevStable)}</span>`;
    }

    const rtOnStr = m.rtOnRuns ? `RT on · ${m.rtOnRuns} (${m.rtOnFps} fps)` : "RT on · 0";
    const rtOffStr = m.rtOffRuns ? `RT off · ${m.rtOffRuns} (${m.rtOffFps} fps)` : "RT off · 0";
    const relLinuxCount = vRuns.filter((r) => isLinuxOs(r.os)).length;

    return `
      <article class="pw-card ${featured ? "pw-card-featured" : ""}">
        <div class="pw-head">
          <div class="pw-id">
            <div class="pw-title-row">
              <h3 class="pw-name mono">${esc(ver)}</h3>
              ${badgeHtml}
              <span class="tag tag-muted mono">${esc(gpuCount)} GPU${gpuCount === 1 ? "" : "s"}</span>
              ${m.lowSample ? `<span class="tag tag-low" title="Fewer than 5 verified runs — confidence-weighted toward 72% until 5 runs are logged">Low sample</span>` : ""}
              ${deltaText}
            </div>
            <div class="pw-grade-row">
              ${renderSegments(m.segments, m.tone)}
              <span class="pw-grade-label t-${m.tone}">${esc(m.grade)}</span>
              <span class="pw-grade-sub">· ${esc(m.runs)} calibrated run${m.runs === 1 ? "" : "s"} · ${esc(m.logCount)} scrubbed log${m.logCount === 1 ? "" : "s"}</span>
            </div>
          </div>

          <div class="pw-score-col">
            <div class="pw-pct mono t-${m.tone}" title="${m.lowSample ? `Confidence-weighted from ${m.rawScore.toFixed(1)}% (n=${m.runs} < 5)` : "Objective score from calibrated runs"}">${esc(m.score.toFixed(1))}%</div>
            <div class="pw-sub-metric mono">${esc(m.avgFps.toFixed(1))} med fps</div>
          </div>
        </div>

        <div class="pw-bars">
          <div class="bar-row">
            <span class="bar-label">Frame rate</span>
            <div class="bar-track"><div class="bar-fill fill-${fpsTone}" style="width:${fpsPct}%"></div></div>
            <span class="bar-val mono">${esc(m.avgFps.toFixed(1))} fps med</span>
          </div>
          <div class="bar-row">
            <span class="bar-label">Crash-free rate</span>
            <div class="bar-track"><div class="bar-fill fill-${cleanTone}" style="width:${Math.round(m.cleanPct)}%"></div></div>
            <span class="bar-val mono t-${cleanTone}">${esc(m.cleanPct.toFixed(1))}% clean</span>
          </div>
          <div class="bar-row">
            <span class="bar-label">DRED-free rate</span>
            <div class="bar-track"><div class="bar-fill fill-${dredTone}" style="width:${Math.round(m.dredPct)}%"></div></div>
            <span class="bar-val mono t-${dredTone}">${esc(m.dredPct.toFixed(1))}% DRED-free</span>
          </div>
        </div>

        <div class="pw-foot">
          <div class="pw-meta-chips">
            <span class="meta-pill mono">${esc(rtOnStr)}</span>
            <span class="meta-pill mono">${esc(rtOffStr)}</span>
            ${relLinuxCount > 0 ? `<span class="tag tag-linux mono">Linux · ${esc(relLinuxCount)}</span>` : ""}
            ${m.latestTs ? `<span class="pw-foot-note mono">Last run ${esc(formatAgoFromUnix(m.latestTs))}</span>` : ""}
          </div>
          <div class="pw-actions">
            <button class="btn-outline rel-gpus-btn" data-ver="${esc(ver)}" type="button">Filter GPUs</button>
            <button class="btn-solid rel-runs-btn" data-ver="${esc(ver)}" type="button">Inspect Runs (${esc(m.runs)})</button>
          </div>
        </div>
      </article>
    `;
  };

  const groups = [
    {
      key: "stable",
      title: "Stable / Public Releases",
      desc: "Official general-availability releases recommended for most players.",
      accent: "group-stable",
      collapsible: false,
      items: versions.filter((v) => classifyReleaseChannel(v) === "stable"),
    },
    {
      key: "beta",
      title: "Beta & Release Candidates",
      desc: "Pre-release RC & beta builds currently soaking with testers.",
      accent: "group-beta",
      collapsible: false,
      items: versions.filter((v) => classifyReleaseChannel(v) === "beta"),
    },
    {
      key: "test",
      title: "Test Builds",
      desc: "Experimental and ad-hoc test builds.",
      accent: "group-test",
      collapsible: f.relChannel === "all",
      items: versions.filter((v) => classifyReleaseChannel(v) === "test"),
    },
  ].filter((g) => g.items.length > 0);

  els.releaseCardsList.innerHTML = groups
    .map((g) => {
      const gRuns = g.items.reduce((sum, v) => sum + (byVer.get(v)?.length || 0), 0);
      const countLabel = `${g.items.length} build${g.items.length === 1 ? "" : "s"} · ${gRuns} run${gRuns === 1 ? "" : "s"}`;
      const cardsHtml = g.items
        .map((ver, idx) => renderCard(ver, idx === 0 && (g.key === "stable" || g.key === "beta")))
        .join("");

      if (g.collapsible) {
        return `
          <details class="release-group release-group-collapsible ${g.accent}">
            <summary class="release-group-head release-group-summary">
              <div class="release-group-title-wrap">
                <span class="release-group-caret" aria-hidden="true">▸</span>
                <div>
                  <h3 class="release-group-title">${esc(g.title)}</h3>
                  <p class="release-group-desc">${esc(g.desc)}</p>
                </div>
              </div>
              <span class="meta-chip mono">${esc(countLabel)}</span>
            </summary>
            <div class="cards-stack release-group-body">${cardsHtml}</div>
          </details>
        `;
      }

      return `
        <section class="release-group ${g.accent}">
          <div class="release-group-head">
            <div>
              <h3 class="release-group-title">${esc(g.title)}</h3>
              <p class="release-group-desc">${esc(g.desc)}</p>
            </div>
            <span class="meta-chip mono">${esc(countLabel)}</span>
          </div>
          <div class="cards-stack">${cardsHtml}</div>
        </section>
      `;
    })
    .join("");
}

function renderRuns() {
  let runs = getFilteredRuns();
  if (state.filters.hasLog) runs = runs.filter((r) => r.log_id != null);

  const sortBy = state.filters.runsSort;
  runs = runs.slice().sort((a, b) => {
    if (sortBy === "fps") return (b.avg_fps || 0) - (a.avg_fps || 0);
    if (sortBy === "duration") return (b.duration_secs || 0) - (a.duration_secs || 0);
    return (b.received_at || 0) - (a.received_at || 0);
  });

  els.tabRunCount.textContent = String(runs.length);
  els.runsToolbarMeta.textContent = `${runs.length} calibrated runs`;

  const filterParts = [];
  if (state.filters.search.trim()) filterParts.push(state.filters.search.trim());
  if (state.filters.version !== "all") filterParts.push(state.filters.version);
  if (state.filters.vendor !== "all") filterParts.push(vendorLabel(state.filters.vendor));
  if (state.filters.rt !== "all") filterParts.push(state.filters.rt === "on" ? "RT On" : "RT Off");
  if (state.filters.os !== "all") filterParts.push(osFilterLabel(state.filters.os));
  if (state.filters.d3d12 !== "all") filterParts.push(state.filters.d3d12 === "agility" ? "Agility SDK" : "System D3D12");
  if (filterParts.length) {
    els.activeFilterText.textContent = `Filter: ${filterParts.join(" · ")}`;
    els.activeFilterChip.classList.remove("hidden");
  } else {
    els.activeFilterChip.classList.add("hidden");
  }

  if (!runs.length) {
    els.runsListPane.innerHTML = `<div class="empty-card">No verified runs match the current filters.</div>`;
    return;
  }

  // Auto-select first run with a log if nothing is selected yet
  if (!runs.some((r) => r.id === state.selectedRunId)) {
    const firstWithLog = runs.find((r) => r.log_id != null) || runs[0];
    state.selectedRunId = firstWithLog ? firstWithLog.id : null;
    if (firstWithLog) loadRunInspector(firstWithLog);
  }

  const visibleRuns = runs.slice(0, state.runsPageLimit);
  const remainingRuns = runs.length - visibleRuns.length;

  els.runsListPane.innerHTML = visibleRuns
    .map((r) => {
      const selected = r.id === state.selectedRunId;
      const cfg = [formatRes(r.res), formatUpscaler(r.upscaler), formatRt(r.rt_mode)].filter(Boolean).join(" · ");
      const clean = r.exit_status === "clean";
      const statusText = clean ? "Clean" : ((r.dred_count || 0) > 0 ? `DRED ×${r.dred_count}` : (r.exit_status || "Crash"));
      const vramStr = r.peak_vram_mb != null
        ? (r.min_vram_budget_mb ? `${(r.peak_vram_mb / 1024).toFixed(1)}/${(r.min_vram_budget_mb / 1024).toFixed(1)} GB` : `${(r.peak_vram_mb / 1024).toFixed(1)} GB`)
        : "—";
      const range = r.min_fps != null && r.max_fps != null ? `${r.min_fps}–${r.max_fps}` : "";
      const hw = [r.gpu, r.cpu ? r.cpu.replace(/\(R\)|\(TM\)|Processor/gi, "").trim() : null].filter(Boolean).join(" · ");
      const osTag = formatOsShort(r.os);
      const osTagClass = isLinuxOs(r.os) ? "tag tag-linux mono" : "tag tag-muted mono";
      const d3dTag = r.d3d12_mode === "agility" ? "Agility SDK" : (r.d3d12_mode === "system" ? "System D3D12" : "");
      const cfgW = (typeof r.config_weight === "number" && r.config_weight < 0.999) ? r.config_weight : null;
      const cfgReason = formatConfigFlags(r.config_flags);
      const cfgTag = cfgW != null
        ? `<span class="tag tag-low mono" title="Down-weighted to ${esc(cfgW)}× in Playability % (${esc(cfgReason || "non-standard setup")})">Setup ×${esc(cfgW.toFixed(2))}</span>`
        : "";

      return `
        <article class="run-card ${selected ? "selected" : ""}" data-run-id="${esc(r.id)}">
          <div class="run-top">
            <div class="run-top-left">
              <span class="tag mono">${esc(r.minivi_version)}</span>
              ${osTag ? `<span class="${osTagClass}">${esc(osTag)}</span>` : ""}
              ${d3dTag ? `<span class="tag tag-rc mono">${esc(d3dTag)}</span>` : ""}
              ${cfgTag}
              <span class="run-cfg">${esc(cfg)}</span>
              <span class="run-date mono">· ${esc(formatAgoFromUnix(r.received_at) || r.day || "")}</span>
            </div>
            <div class="run-top-right">
              <span class="run-fps mono">${esc(Number(r.avg_fps).toFixed(1))} fps</span>
              <span class="tag ${clean ? "t-great" : "t-rough"}">${esc(statusText)}</span>
            </div>
          </div>
          <div class="run-bot mono">
            <span>${esc(hw)}${range ? ` · ${esc(range)}` : ""} · VRAM ${esc(vramStr)} · ${esc(formatDuration(r.duration_secs))}</span>
            <span class="${r.log_id != null ? "run-log-tag" : "t-muted"}">${r.log_id != null ? `Log #${esc(r.log_id)}` : "Telemetry"}</span>
          </div>
        </article>
      `;
    })
    .join("") + (remainingRuns > 0
      ? `<div style="padding:10px 0;text-align:center;"><button id="loadMoreRunsBtn" class="btn-outline" type="button">Load more runs (${esc(remainingRuns)} remaining)</button></div>`
      : "");
}

function renderLogLines() {
  const text = state.currentLogText;
  if (!text) return;
  const q = els.logSearchInput.value.trim().toLowerCase();
  const only = els.logOnlyMatches.checked;
  const lines = text.split("\n");
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hit = q.length > 0 && line.toLowerCase().includes(q);
    if (only && q.length > 0 && !hit) continue;

    let cls = "log-line";
    if (/\berror\b|\bfatal\b|\bdred\b|device_removed|0x887a/i.test(line)) cls += " log-err";
    else if (/\bwarn\b/i.test(line)) cls += " log-warn";
    else if (/dynamic vram|auto-selected|auto stream budget|texheap|reclaim|shader_cache_hits/i.test(line)) cls += " log-vram";
    if (hit) cls += " log-hit";

    out.push(`<div class="${cls}"><span class="log-ln">${i + 1}</span><span>${esc(line)}</span></div>`);
  }

  els.logViewer.innerHTML = out.length ? out.join("") : `<div class="log-placeholder">No matching log lines.</div>`;
}

async function loadRunInspector(run) {
  if (!run) return;
  els.logSearchInput.value = "";
  els.logOnlyMatches.checked = false;

  if (run.log_id == null) {
    state.currentLogText = "";
    els.copyLogBtn.disabled = true;
    els.logTitle.textContent = `Run #${run.id} (Telemetry Only)`;
    els.logMeta.textContent = `${run.minivi_version} · ${run.gpu} · ${formatRes(run.res)} · ${formatRt(run.rt_mode)} · ${run.avg_fps} avg fps`;
    els.logViewer.innerHTML = `<div class="log-placeholder">No log file was uploaded for this session. Toggle "Log Attached Only" above to browse runs with full scrubbed log proofs.</div>`;
    return;
  }

  els.logTitle.textContent = `Sanitized Log #${run.log_id}`;
  els.logMeta.textContent = `${run.minivi_version} · ${run.gpu} · ${formatRes(run.res)} · ${formatRt(run.rt_mode)} · ${run.avg_fps} avg fps`;
  els.copyLogBtn.disabled = true;

  if (state.logCache.has(run.log_id)) {
    state.currentLogText = state.logCache.get(run.log_id);
    els.copyLogBtn.disabled = false;
    renderLogLines();
    return;
  }

  els.logViewer.innerHTML = `<div class="log-placeholder">Fetching scrubbed log #${esc(run.log_id)}…</div>`;
  try {
    const res = await fetch(`${API_BASE}/playability/log/${encodeURIComponent(run.log_id)}`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    const txt = payload.log_text || "(Empty log)";
    state.logCache.set(run.log_id, txt);
    if (state.selectedRunId === run.id) {
      state.currentLogText = txt;
      els.copyLogBtn.disabled = false;
      renderLogLines();
    }
  } catch (err) {
    els.logViewer.innerHTML = `<div class="log-placeholder">Failed to fetch log #${esc(run.log_id)} (${esc(err.message)}).</div>`;
  }
}

function switchTab(tab) {
  state.tab = tab;
  const map = [
    ["gpus", els.tabGpus, els.panelGpus],
    ["releases", els.tabReleases, els.panelReleases],
    ["runs", els.tabRuns, els.panelRuns],
    ["calibration", els.tabCalibration, els.panelCalibration],
  ];
  for (const [key, btn, panel] of map) {
    const active = key === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
    panel.classList.toggle("hidden", !active);
  }
  if (tab === "runs") renderRuns();
}

function populateVersionSelect(versions) {
  const cur = state.filters.version !== "all" ? state.filters.version : els.versionSelect.value;
  const opts = [
    `<option value="all">All Versions</option>`,
    `<option value="v2.1">v2.1.x (All)</option>`,
  ];
  for (const v of versions || []) {
    opts.push(`<option value="${esc(v)}">${esc(v)}</option>`);
  }
  els.versionSelect.innerHTML = opts.join("");
  if ([...els.versionSelect.options].some((o) => o.value === cur)) {
    els.versionSelect.value = cur;
  } else {
    state.filters.version = "all";
    els.versionSelect.value = "all";
  }
}

function renderAll() {
  renderHero();
  renderGpus();
  renderReleases();
  renderRuns();
}

async function loadData(fresh = false) {
  els.statusBox.classList.add("hidden");
  els.refreshBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/playability${fresh ? "?fresh=1" : ""}`, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    populateVersionSelect(state.data.versions || []);
    renderAll();
  } catch (err) {
    els.statusBox.innerHTML = `<span>Could not load live telemetry (${esc(err.message)}).</span><button id="retryBtn" class="btn-outline" type="button">Retry</button>`;
    els.statusBox.classList.remove("hidden");
    document.getElementById("retryBtn")?.addEventListener("click", () => loadData(true));
  } finally {
    els.refreshBtn.disabled = false;
  }
}

function resetFilters() {
  state.filters.search = "";
  state.filters.vendor = "all";
  state.filters.vram = "all";
  state.filters.res = "all";
  state.filters.rt = "all";
  state.filters.version = "all";
  state.filters.os = "all";
  state.filters.d3d12 = "all";
  state.filters.hasLog = false;
  els.searchInput.value = "";
  els.vendorSelect.value = "all";
  els.vramSelect.value = "all";
  els.resSelect.value = "all";
  els.rtSelect.value = "all";
  els.versionSelect.value = "all";
  if (els.osSelect) els.osSelect.value = "all";
  if (els.d3d12Select) els.d3d12Select.value = "all";
  if (els.runsOsSelect) els.runsOsSelect.value = "all";
  if (els.runsD3d12Select) els.runsD3d12Select.value = "all";
  els.hasLogToggle.checked = false;
  if (window.location.search) {
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch { /* ignore */ }
  }
  renderGpus();
  renderRuns();
}

function applyUrlQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const gpu = (params.get("gpu") || params.get("search") || "").trim();
  if (gpu) {
    state.filters.search = gpu;
    els.searchInput.value = gpu;
  }
  const version = (params.get("version") || params.get("ver") || "").trim();
  if (version) {
    state.filters.version = version;
  }
  const tab = (params.get("tab") || "").trim().toLowerCase();
  if (["gpus", "runs", "releases", "calibration"].includes(tab)) {
    switchTab(tab);
  }
}

function bindEvents() {
  els.brandHomeLink.addEventListener("click", (ev) => { ev.preventDefault(); switchTab("gpus"); });
  els.tabGpus.addEventListener("click", () => switchTab("gpus"));
  els.tabReleases.addEventListener("click", () => switchTab("releases"));
  els.tabRuns.addEventListener("click", () => switchTab("runs"));
  els.tabCalibration.addEventListener("click", () => switchTab("calibration"));
  els.refreshBtn.addEventListener("click", () => loadData(true));

  els.searchInput.addEventListener("input", () => { state.filters.search = els.searchInput.value; renderGpus(); renderRuns(); });
  els.vendorSelect.addEventListener("change", () => { state.filters.vendor = els.vendorSelect.value; renderGpus(); renderRuns(); });
  els.vramSelect.addEventListener("change", () => { state.filters.vram = els.vramSelect.value; renderGpus(); renderRuns(); });
  els.resSelect.addEventListener("change", () => { state.filters.res = els.resSelect.value; renderGpus(); renderRuns(); });
  els.rtSelect.addEventListener("change", () => { state.filters.rt = els.rtSelect.value; renderGpus(); renderRuns(); });
  els.versionSelect.addEventListener("change", () => { state.filters.version = els.versionSelect.value; renderGpus(); renderRuns(); });
  const syncOs = (val) => {
    state.filters.os = val;
    if (els.osSelect) els.osSelect.value = val;
    if (els.runsOsSelect) els.runsOsSelect.value = val;
    renderGpus();
    renderRuns();
  };
  const syncD3d12 = (val) => {
    state.filters.d3d12 = val;
    if (els.d3d12Select) els.d3d12Select.value = val;
    if (els.runsD3d12Select) els.runsD3d12Select.value = val;
    renderGpus();
    renderRuns();
  };
  els.osSelect?.addEventListener("change", () => syncOs(els.osSelect.value));
  els.runsOsSelect?.addEventListener("change", () => syncOs(els.runsOsSelect.value));
  els.d3d12Select?.addEventListener("change", () => syncD3d12(els.d3d12Select.value));
  els.runsD3d12Select?.addEventListener("change", () => syncD3d12(els.runsD3d12Select.value));
  els.gpuSortSelect.addEventListener("change", () => { state.filters.gpuSort = els.gpuSortSelect.value; renderGpus(); });
  els.resetFiltersBtn.addEventListener("click", resetFilters);
  els.clearActiveFilterBtn.addEventListener("click", resetFilters);

  els.releaseChannelSelect?.addEventListener("change", () => { state.filters.relChannel = els.releaseChannelSelect.value; renderReleases(); });
  els.releaseRtSelect.addEventListener("change", () => { state.filters.relRt = els.releaseRtSelect.value; renderReleases(); });
  els.releaseResSelect.addEventListener("change", () => { state.filters.relRes = els.releaseResSelect.value; renderReleases(); });
  els.releaseVendorSelect.addEventListener("change", () => { state.filters.relVendor = els.releaseVendorSelect.value; renderReleases(); });
  els.releaseOsSelect?.addEventListener("change", () => { state.filters.relOs = els.releaseOsSelect.value; renderReleases(); });

  els.hasLogToggle.addEventListener("change", () => { state.filters.hasLog = els.hasLogToggle.checked; renderRuns(); });
  els.runsSortSelect.addEventListener("change", () => { state.filters.runsSort = els.runsSortSelect.value; renderRuns(); });

  els.gpuCardsList.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".gpu-runs-btn");
    if (!btn) return;
    const gpu = btn.getAttribute("data-gpu") || "";
    const logsOnly = btn.getAttribute("data-logs-only") === "1";
    state.filters.search = gpu;
    els.searchInput.value = gpu;
    state.filters.hasLog = logsOnly;
    els.hasLogToggle.checked = logsOnly;
    state.selectedRunId = null;
    switchTab("runs");
    renderGpus();
    renderRuns();
  });

  els.releaseCardsList.addEventListener("click", (ev) => {
    const gBtn = ev.target.closest(".rel-gpus-btn");
    if (gBtn) {
      const ver = gBtn.getAttribute("data-ver") || "all";
      state.filters.version = ver;
      els.versionSelect.value = ver;
      switchTab("gpus");
      renderGpus();
      renderRuns();
      return;
    }
    const rBtn = ev.target.closest(".rel-runs-btn");
    if (rBtn) {
      const ver = rBtn.getAttribute("data-ver") || "all";
      state.filters.version = ver;
      els.versionSelect.value = ver;
      state.filters.search = "";
      els.searchInput.value = "";
      state.selectedRunId = null;
      switchTab("runs");
      renderGpus();
      renderRuns();
    }
  });

  els.runsListPane.addEventListener("click", (ev) => {
    if (ev.target.closest("#loadMoreRunsBtn")) {
      state.runsPageLimit += 200;
      renderRuns();
      return;
    }
    const card = ev.target.closest(".run-card[data-run-id]");
    if (!card) return;
    const runId = Number(card.getAttribute("data-run-id"));
    const run = (state.data?.runs || []).find((r) => r.id === runId);
    if (!run) return;
    state.selectedRunId = runId;
    els.runsListPane.querySelectorAll(".run-card").forEach((c) => {
      c.classList.toggle("selected", Number(c.getAttribute("data-run-id")) === runId);
    });
    loadRunInspector(run);
  });

  els.logSearchInput.addEventListener("input", renderLogLines);
  els.logOnlyMatches.addEventListener("change", renderLogLines);

  els.copyLogBtn.addEventListener("click", async () => {
    if (!state.currentLogText) return;
    try {
      await navigator.clipboard.writeText(state.currentLogText);
      els.copyLogBtn.textContent = "Copied!";
      setTimeout(() => { els.copyLogBtn.textContent = "Copy Log"; }, 1300);
    } catch {
      els.copyLogBtn.textContent = "Failed";
    }
  });
}

bindEvents();
applyUrlQueryParams();
loadData(false);
