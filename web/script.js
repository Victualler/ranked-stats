/**
 * Ranked Stats — Unified Single-Page Application Script
 * Combines Dashboard Overview & Match History Table
 */

const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com";
const PAGE_SIZE = 20;
const numberFormatter = new Intl.NumberFormat("en-US");

// Application Data State
let profileData = [];
let steamProfileData = null;
let allMatches = [];
let matchesMap = new Map();
let heroesMap = {};
let itemsMap = {};
let currentPage = 1;

// Popover State
let activeDraftHero = null;
let popoverHideTimer = null;

/* ==========================================================================
   Initialization (Single unified fetch for all components)
   ========================================================================== */
async function init() {
  try {
    const [heroesRes, itemsRes, profileRes, steamProfileRes, matchesRes] = await Promise.all([
      fetch("constants/heroes.json"),
      fetch("constants/items.json"),
      fetch("data/profile.json", { cache: "no-cache" }),
      fetch("data/steam_profile.json", { cache: "no-cache" }).catch(() => null),
      fetch("data/matches.json", { cache: "no-cache" })
    ]);

    heroesMap = await heroesRes.json();
    itemsMap = await itemsRes.json();
    profileData = await profileRes.json();
    if (steamProfileRes && steamProfileRes.ok) {
      steamProfileData = await steamProfileRes.json().catch(() => null);
    }
    allMatches = await matchesRes.json();
    matchesMap = new Map(allMatches.map(m => [Number(m.gc.match_id), m]));

    // 1. Render Dashboard Components
    renderProfile();
    renderSteamProfile();
    renderMmrChart();
    renderStats();
    setupChartEventListeners();

    // 2. Render Matches Table
    const countEl = document.getElementById("total-entries-count");
    if (countEl) countEl.textContent = numberFormatter.format(allMatches.length);

    renderTable();
    setupTableEventListeners();
    setupNavigationListeners();
  } catch (err) {
    console.error("Failed to load application data:", err);
  }
}

function scrollToTable() {
  const section = document.getElementById("matches-section");
  if (section) {
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function setupNavigationListeners() {
  const siteTitle = document.querySelector(".site-title");
  if (siteTitle) {
    siteTitle.addEventListener("click", (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
}

/* ==========================================================================
   Dashboard Overview Functions
   ========================================================================== */
const RANK_MEDALS = {
  1: "Herald",
  2: "Guardian",
  3: "Crusader",
  4: "Archon",
  5: "Legend",
  6: "Ancient",
  7: "Divine",
  8: "Immortal"
};
const ROMAN_STARS = ["", "I", "II", "III", "IV", "V"];

function formatRankName(rankTier, fallbackName) {
  if (!rankTier) return "Uncalibrated";
  const tier = Math.floor(rankTier / 10);
  const star = rankTier % 10;
  const medal = RANK_MEDALS[tier];
  if (!medal) return fallbackName || "Unknown";
  if (tier === 8 || star === 0) return medal;
  const roman = ROMAN_STARS[star] || String(star);
  return `${medal} ${roman}`;
}

function renderProfile() {
  if (!Array.isArray(profileData) || profileData.length === 0) return;

  // Use the latest profile snapshot (ordered by unix_time)
  const profile = [...profileData].sort((a, b) => b.unix_time - a.unix_time)[0];

  const rankTier = profile.rank_tier || 0;
  const tier = Math.floor(rankTier / 10);
  const star = rankTier % 10;
  const rankLabel = formatRankName(rankTier, profile.rank_name);

  // Rank Badge Images
  const baseImgEl = document.getElementById("rank-base-img");
  const starImgEl = document.getElementById("rank-star-img");

  baseImgEl.src = `assets/rank_icons/rank_icon_${tier}.png`;
  baseImgEl.alt = rankLabel;

  if (tier > 0 && tier < 8 && star > 0) {
    starImgEl.src = `assets/rank_icons/rank_star_${star}.png`;
    starImgEl.alt = `${ROMAN_STARS[star] || star} Star`;
    starImgEl.classList.remove("hidden");
  } else {
    starImgEl.classList.add("hidden");
  }

  // Profile text details
  document.getElementById("rank-name-label").textContent = rankLabel;
  const accEl = document.getElementById("profile-account-id");
  const accTextEl = document.getElementById("profile-account-id-text");
  if (accEl && accTextEl) {
    if (profile.account_id) {
      accTextEl.textContent = `ID: ${profile.account_id}`;
      accEl.dataset.accountId = String(profile.account_id);
      accEl.classList.add("copy-acc-id");
      accEl.setAttribute("data-tooltip", "Click to copy");
    } else {
      accTextEl.textContent = "Anonymous";
      delete accEl.dataset.accountId;
      accEl.classList.remove("copy-acc-id");
      accEl.removeAttribute("data-tooltip");
    }
  }
  document.getElementById("profile-tracked-matches").textContent = numberFormatter.format(allMatches.length);

  if (profile.account_id) {
    const odLink = document.getElementById("opendota-profile-link");
    const dbLink = document.getElementById("dotabuff-profile-link");
    if (odLink) odLink.href = `https://www.opendota.com/players/${profile.account_id}`;
    if (dbLink) dbLink.href = `https://www.dotabuff.com/players/${profile.account_id}`;
  }

  // Latest MMR from matches history
  const latestMmrMatch = allMatches.find(m => m.gc && m.gc.start_mmr != null && !m.gc.is_calibration);
  if (latestMmrMatch) {
    const currentMmr = latestMmrMatch.gc.start_mmr + (latestMmrMatch.gc.rank_change || 0);
    document.getElementById("profile-mmr").textContent = numberFormatter.format(currentMmr);
  }
}

function renderSteamProfile() {
  const linkEl = document.getElementById("steam-profile-link");
  const avatarEl = document.getElementById("cotd-avatar");
  const placeholderEl = document.getElementById("cotd-art-placeholder");
  const nameEl = document.getElementById("cotd-name");
  const descEl = document.getElementById("cotd-description");

  if (linkEl && steamProfileData?.profile_url) {
    linkEl.href = steamProfileData.profile_url;
  }

  const cardName = (steamProfileData?.card_name || "").trim();
  const cardDesc = (steamProfileData?.card_description || "").trim();
  const avatarUrl = (steamProfileData?.avatar_url || "").trim();

  if (avatarEl && placeholderEl) {
    if (avatarUrl) {
      avatarEl.onerror = () => {
        avatarEl.classList.add("hidden");
        placeholderEl.classList.remove("hidden");
      };
      avatarEl.src = avatarUrl;
      avatarEl.alt = cardName ? `${cardName} — Card of the Day` : "Card of the Day";
      avatarEl.classList.remove("hidden");
      placeholderEl.classList.add("hidden");
    } else {
      avatarEl.classList.add("hidden");
      placeholderEl.classList.remove("hidden");
    }
  }

  if (nameEl) {
    nameEl.textContent = cardName || "Awaiting sync";
    nameEl.classList.toggle("muted", !cardName);
  }

  if (descEl) {
    if (cardDesc) {
      descEl.textContent = cardDesc;
      descEl.classList.remove("muted");
    } else if (cardName) {
      descEl.textContent = "No card description.";
      descEl.classList.add("muted");
    } else {
      descEl.textContent = "Run stats-sync to pull today's Slay the Spire card from Steam.";
      descEl.classList.add("muted");
    }
  }
}

/* ==========================================================================
   2. MMR Graph Component (Daily Points + Volume Bars)
   ========================================================================== */
let chartPoints = [];
let chartIdleGaps = [];
let chartPeriodChunks = [];
let chartYBounds = null;
let cachedDailyTimeline = null;
let activeChartRange = "ALL";
let customStartDayMs = null;
let customEndDayMs = null;

let chartViewW = 1000;
let chartViewH = 480;
const PAD_L = 60;
const PAD_R = 25;
const PAD_T = 25;
const PAD_B = 35;

const RANGE_MONTHS = {
  "1M": 1,
  "3M": 3,
  "6M": 6,
  "1Y": 12
};

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_CHUNK_RANGES = new Set(["1Y", "6M", "3M"]);

function formatDateInputKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function subtractCalendarMonths(dateObj, months) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth() - months, 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dateObj.getDate(), lastDay));
  return d;
}

function parseLocalDateInput(dateStr) {
  if (!dateStr) return null;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
}

function syncSegmentedDateFromPicker(pickerEl) {
  if (!pickerEl) return;
  const group = pickerEl.closest(".date-seg-group");
  if (!group) return;
  const [yyyy = "", mm = "", dd = ""] = (pickerEl.value || "").split("-");
  const dayEl = group.querySelector('[data-part="day"]');
  const monthEl = group.querySelector('[data-part="month"]');
  const yearEl = group.querySelector('[data-part="year"]');
  if (dayEl) dayEl.value = dd;
  if (monthEl) monthEl.value = mm;
  if (yearEl) yearEl.value = yyyy;
}

function getPresetDateWindow(range, allDays) {
  const maxDayMs = allDays[allDays.length - 1].dayMs;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayMs = today.getTime();
  const todayKey = formatDateInputKey(today);

  const months = RANGE_MONTHS[range];
  const startDate = months ? subtractCalendarMonths(today, months) : null;
  const startMs = startDate ? startDate.getTime() : allDays[0].dayMs;
  const endMs = Math.max(maxDayMs, todayMs);
  const startKey = startDate ? formatDateInputKey(startDate) : allDays[0].key;
  const endKey = todayMs >= maxDayMs ? todayKey : allDays[allDays.length - 1].key;
  return { startMs, endMs, startKey, endKey };
}

function getChartPeriodMode(visibleDays) {
  if (activeChartRange === "ALL") return "year";
  if (MONTH_CHUNK_RANGES.has(activeChartRange)) return "month";
  if (activeChartRange === "CUSTOM" && visibleDays && visibleDays.length > 0) {
    const spanDays = (visibleDays[visibleDays.length - 1].dayMs - visibleDays[0].dayMs) / 86400000;
    if (spanDays > 450) return "year";
    if (spanDays > 45) return "month";
  }
  return "day";
}

function getLocalDayInfo(unixSec) {
  const d = new Date(unixSec * 1000);
  const year = d.getFullYear();
  const month = d.getMonth();
  const date = d.getDate();
  const dayMs = new Date(year, month, date).getTime();
  return { key: formatDateInputKey(d), dayMs, year, month };
}

function interpolateXAtMs(nodes, targetMs) {
  if (nodes.length === 0) return PAD_L;
  if (targetMs <= nodes[0].dayMs) return nodes[0].x;
  const last = nodes[nodes.length - 1];
  if (targetMs >= last.dayMs) return last.x;

  for (let i = 1; i < nodes.length; i++) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    if (targetMs <= curr.dayMs) {
      const span = curr.dayMs - prev.dayMs;
      const frac = span > 0 ? (targetMs - prev.dayMs) / span : 0;
      return prev.x + (curr.x - prev.x) * frac;
    }
  }
  return last.x;
}

function getIdleGapWeight(gapDays) {
  if (gapDays <= 1) return 1.0;
  // Soft-log curve: 1-2 missed days stay compact (1.25 / 1.50), longer breaks compress logarithmically
  if (gapDays <= 3) {
    return 1.0 + (gapDays - 1) * 0.25;
  }
  return Math.min(9.0, 1.5 + 1.1 * Math.log2(gapDays / 3));
}

function formatGapDuration(unplayedDays) {
  if (unplayedDays <= 1) return "1 day";
  if (unplayedDays < 60) return `${unplayedDays} days`;
  if (unplayedDays < 365) {
    const months = Math.floor(unplayedDays / 30);
    return `~${months} mos (${unplayedDays} days)`;
  }
  const years = Math.floor(unplayedDays / 365);
  const remMonths = Math.floor((unplayedDays % 365) / 30);
  const label = remMonths > 0 ? `${years}y ${remMonths}m` : `${years}y`;
  return `${label} (${unplayedDays} days)`;
}

function getSvgPixelScales() {
  const svgEl = document.getElementById("mmr-svg");
  const rect = svgEl ? svgEl.getBoundingClientRect() : null;
  const w = rect && rect.width > 0 ? rect.width : 1400;
  const h = rect && rect.height > 0 ? rect.height : 480;
  return {
    scaleX: w / chartViewW,
    scaleY: h / chartViewH
  };
}

function buildDailyTimeline() {
  const chrono = [...allMatches]
    .filter(m => m.gc && m.gc.unix_time != null)
    .reverse();
  if (chrono.length === 0) return [];

  // Group matches by local calendar day
  const dayMap = new Map();
  for (const m of chrono) {
    const { key, dayMs, year, month } = getLocalDayInfo(m.gc.unix_time);
    if (!dayMap.has(key)) {
      dayMap.set(key, {
        key,
        dayMs,
        year,
        month,
        unixTime: m.gc.unix_time,
        matches: []
      });
    }
    const dayObj = dayMap.get(key);
    dayObj.matches.push(m);
    dayObj.unixTime = m.gc.unix_time;
  }

  const days = Array.from(dayMap.values()).sort((a, b) => a.dayMs - b.dayMs);
  for (const day of days) {
    day.totalGames = day.matches.length;
    day.wins = day.matches.filter(m => m.gc.win).length;
    day.losses = day.totalGames - day.wins;
    day.outcome = day.wins > day.losses ? "win" : (day.losses > day.wins ? "loss" : "draw");

    const ranked = day.matches.filter(m => m.gc.start_mmr != null && !m.gc.is_calibration);
    day.isPureCal = ranked.length === 0;
    day.hasCal = ranked.length < day.matches.length;
    if (!day.isPureCal) {
      const firstR = ranked[0];
      const lastR = ranked[ranked.length - 1];
      day.firstStartMmr = firstR.gc.start_mmr;
      day.endMmr = lastR.gc.start_mmr + (lastR.gc.rank_change || 0);
      day.dailyNetChange = day.endMmr - day.firstStartMmr;
    }
  }

  // Resolve calibration metadata & baseline MMR progression across all days
  let lastRankedDay = null;
  for (let i = 0; i < days.length; ) {
    if (days[i].isPureCal) {
      let j = i;
      while (j + 1 < days.length && days[j + 1].isPureCal) {
        j++;
      }

      const nextRankedDay = j + 1 < days.length ? days[j + 1] : null;
      const calStartMmr = lastRankedDay ? lastRankedDay.endMmr : (nextRankedDay ? nextRankedDay.firstStartMmr : null);
      const calEndDay = nextRankedDay || days[j];
      const calEndMmr = nextRankedDay ? nextRankedDay.endMmr : calStartMmr;

      if (calStartMmr != null && calEndMmr != null) {
        const calGroup = { startDay: days[i], endDay: calEndDay, startMmr: calStartMmr, endMmr: calEndMmr };
        const msSpan = calEndDay.dayMs - days[i].dayMs;
        for (let k = i; k <= j; k++) {
          const frac = msSpan > 0 ? (days[k].dayMs - days[i].dayMs) / msSpan : 0;
          days[k].mmr = Math.round(calStartMmr + (calEndMmr - calStartMmr) * frac);
          days[k].calGroup = calGroup;
        }
        if (nextRankedDay) {
          nextRankedDay.mmr = nextRankedDay.endMmr;
          nextRankedDay.calEndGroup = calGroup;
          lastRankedDay = nextRankedDay;
          i = j + 2;
        } else {
          i = j + 1;
        }
      } else {
        i = j + 1;
      }
    } else {
      days[i].mmr = days[i].endMmr;
      lastRankedDay = days[i];
      i++;
    }
  }

  return days.filter(d => d.mmr != null);
}

function renderMmrChart() {
  if (!cachedDailyTimeline) {
    cachedDailyTimeline = buildDailyTimeline();
  }
  const allDays = cachedDailyTimeline;
  if (allDays.length === 0) return;

  const svgEl = document.getElementById("mmr-svg");
  const svgRect = svgEl ? svgEl.getBoundingClientRect() : null;
  if (svgRect && svgRect.width > 0 && svgRect.height > 0) {
    chartViewW = Number(svgRect.width.toFixed(2));
    chartViewH = Number(svgRect.height.toFixed(2));
    svgEl.setAttribute("viewBox", `0 0 ${chartViewW} ${chartViewH}`);
  }

  const plotW = chartViewW - PAD_L - PAD_R;
  const plotH = chartViewH - PAD_T - PAD_B;

  const allWindow = getPresetDateWindow("ALL", allDays);

  let visibleDays;
  let presetStartKey = null;
  let presetEndKey = null;

  if (activeChartRange === "CUSTOM") {
    const startMs = customStartDayMs != null ? customStartDayMs : allDays[0].dayMs;
    const endMs = customEndDayMs != null ? customEndDayMs : allWindow.endMs;
    const lo = Math.min(startMs, endMs);
    const hi = Math.max(startMs, endMs);
    visibleDays = allDays.filter(d => d.dayMs >= lo && d.dayMs <= hi).map(d => ({ ...d }));
  } else {
    const w = getPresetDateWindow(activeChartRange, allDays);
    presetStartKey = w.startKey;
    presetEndKey = w.endKey;
    visibleDays = allDays.filter(d => d.dayMs >= w.startMs && d.dayMs <= w.endMs).map(d => ({ ...d }));
  }

  document.querySelectorAll(".chart-range-btn").forEach(b => {
    b.classList.toggle("active", (b.dataset.range || "ALL") === activeChartRange);
  });
  document.getElementById("chart-custom-range")?.classList.toggle("active", activeChartRange === "CUSTOM");

  const startInput = document.getElementById("chart-date-start");
  const endInput = document.getElementById("chart-date-end");
  if (startInput && endInput) {
    const minKey = presetStartKey && presetStartKey < allDays[0].key ? presetStartKey : allDays[0].key;
    const maxKey = allWindow.endKey;
    startInput.min = minKey;
    startInput.max = maxKey;
    endInput.min = minKey;
    endInput.max = maxKey;
    if (activeChartRange !== "CUSTOM") {
      startInput.value = presetStartKey;
      endInput.value = presetEndKey;
      syncSegmentedDateFromPicker(startInput);
      syncSegmentedDateFromPicker(endInput);
    }
  }

  if (visibleDays.length === 0) {
    chartPoints = [];
    chartIdleGaps = [];
    chartPeriodChunks = [];
    chartYBounds = null;

    document.getElementById("chart-peak-mmr").textContent = "—";
    document.getElementById("chart-min-mmr").textContent = "—";
    const netEl = document.getElementById("chart-net-change");
    netEl.textContent = "—";
    netEl.className = "pill-value val-highlight";

    document.getElementById("svg-grid-lines").innerHTML = "";
    const gridLabelsGroup = document.getElementById("svg-grid-labels");
    gridLabelsGroup.innerHTML = "";
    const periodsGroup = document.getElementById("svg-chart-periods");
    if (periodsGroup) periodsGroup.innerHTML = "";
    document.getElementById("svg-chart-area").setAttribute("d", "");
    document.getElementById("svg-chart-segments").innerHTML = "";
    document.getElementById("svg-chart-volume").innerHTML = "";
    document.getElementById("svg-chart-dots").innerHTML = "";

    const msg = document.createElementNS("http://www.w3.org/2000/svg", "text");
    msg.setAttribute("class", "svg-empty-msg");
    msg.setAttribute("x", (chartViewW / 2).toFixed(1));
    msg.setAttribute("y", (chartViewH / 2).toFixed(1));
    msg.textContent = "No matches in selected date range";
    gridLabelsGroup.appendChild(msg);
    return;
  }

  const nodes = visibleDays;

  // Assign X coordinates using soft-log idle gap spacing
  const stepWeights = [0];
  for (let i = 1; i < nodes.length; i++) {
    const gapDays = Math.max(1, Math.round((nodes[i].dayMs - nodes[i - 1].dayMs) / 86400000));
    stepWeights.push(gapDays === 1 ? 1.0 : getIdleGapWeight(gapDays));
  }
  const totalWeight = stepWeights.reduce((sum, w) => sum + w, 0) || 1;

  let accWeight = 0;
  for (let i = 0; i < nodes.length; i++) {
    accWeight += stepWeights[i];
    nodes[i].x = nodes.length === 1 ? PAD_L + plotW / 2 : PAD_L + (accWeight / totalWeight) * plotW;
  }

  // Keep calibration day points collinear along the straight calibration line in screen X-space
  const origFirstMmr = nodes[0].mmr;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.isPureCal && n.calGroup) {
      const foundStart = nodes.find(nd => nd.dayMs === n.calGroup.startDay.dayMs);
      const startNode = foundStart || nodes[0];
      const endNode = nodes.find(nd => nd.dayMs === n.calGroup.endDay.dayMs) || nodes[nodes.length - 1];
      const startMmr = foundStart ? n.calGroup.startMmr : origFirstMmr;
      const endMmr = n.calGroup.endMmr;
      const xSpan = endNode.x - startNode.x;
      const frac = xSpan > 0 ? (n.x - startNode.x) / xSpan : 0;
      n.mmr = Math.round(startMmr + (endMmr - startMmr) * frac);
    }
  }

  // Build continuous line segments between consecutive nodes
  const segments = [];
  for (let i = 1; i < nodes.length; i++) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    const gapDays = Math.round((curr.dayMs - prev.dayMs) / 86400000);

    let type = `active-${curr.outcome || "draw"}`;
    if (gapDays > 1) {
      type = "idle";
    } else if (prev.isPureCal && (curr.isPureCal || (curr.calEndGroup && prev.calGroup === curr.calEndGroup))) {
      type = "cal";
    }

    segments.push({
      x1: prev.x,
      m1: prev.mmr,
      x2: curr.x,
      m2: curr.mmr,
      type,
      trueStartMs: prev.dayMs,
      trueEndMs: curr.dayMs,
      unplayedDays: Math.max(1, gapDays - 1)
    });
  }

  chartPoints = visibleDays;
  chartIdleGaps = [];
  chartPeriodChunks = [];

  // Build Year chunks, Month chunks, or Daily mode based on range/span
  const periodMode = getChartPeriodMode(visibleDays);
  const isYearMode = periodMode === "year";
  const isMonthMode = periodMode === "month";
  const allDayIndexByMs = new Map(allDays.map((d, idx) => [d.dayMs, idx]));

  if (isYearMode || isMonthMode) {
    const groupMap = new Map();
    for (const d of visibleDays) {
      const pKey = isYearMode ? String(d.year) : `${d.year}-${String(d.month + 1).padStart(2, "0")}`;
      if (!groupMap.has(pKey)) {
        groupMap.set(pKey, {
          key: pKey,
          year: d.year,
          month: d.month,
          label: isYearMode ? String(d.year) : `${MONTH_ABBR[d.month]} '${String(d.year).slice(-2)}`,
          days: []
        });
      }
      groupMap.get(pKey).days.push(d);
    }

    const groups = Array.from(groupMap.values());
    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const g = groups[gIdx];
      const firstD = g.days[0];
      const lastD = g.days[g.days.length - 1];

      let x1, x2;
      if (isYearMode) {
        x1 = gIdx === 0 ? PAD_L : interpolateXAtMs(nodes, new Date(g.year, 0, 1).getTime());
        x2 = gIdx === groups.length - 1 ? PAD_L + plotW : interpolateXAtMs(nodes, new Date(groups[gIdx + 1].year, 0, 1).getTime());
      } else {
        const firstNodeIdx = nodes.findIndex(nd => nd.dayMs === firstD.dayMs);
        const prevNode = firstNodeIdx > 0 ? nodes[firstNodeIdx - 1] : null;
        const prevGapDays = prevNode ? Math.round((firstD.dayMs - prevNode.dayMs) / 86400000) : 0;

        if (gIdx === 0) {
          x1 = PAD_L;
        } else if (prevGapDays > 1) {
          x1 = firstD.x;
        } else {
          x1 = interpolateXAtMs(nodes, new Date(g.year, g.month, 1).getTime());
        }

        if (gIdx === groups.length - 1) {
          x2 = PAD_L + plotW;
        } else {
          const nextFirstD = groups[gIdx + 1].days[0];
          const nextGapDays = Math.round((nextFirstD.dayMs - lastD.dayMs) / 86400000);
          x2 = nextGapDays > 1
            ? lastD.x
            : interpolateXAtMs(nodes, new Date(groups[gIdx + 1].year, groups[gIdx + 1].month, 1).getTime());
        }

        if (x2 - x1 < 6) {
          const mid = (x1 + x2) / 2;
          x1 = Math.max(PAD_L, mid - 3);
          x2 = Math.min(PAD_L + plotW, mid + 3);
        }
      }

      const firstAllIdx = allDayIndexByMs.get(firstD.dayMs) ?? -1;
      const prePeriodDay = firstAllIdx > 0 ? allDays[firstAllIdx - 1] : null;
      const periodStartMmr = prePeriodDay ? prePeriodDay.mmr : (firstD.firstStartMmr ?? firstD.mmr);
      const periodEndMmr = lastD.mmr;
      const periodWins = g.days.reduce((sum, d) => sum + d.wins, 0);
      const periodLosses = g.days.reduce((sum, d) => sum + d.losses, 0);
      const periodGames = g.days.reduce((sum, d) => sum + d.totalGames, 0);

      const rawStartDate = isYearMode ? new Date(g.year, 0, 1) : new Date(g.year, g.month, 1);
      const rawEndDate = isYearMode ? new Date(g.year, 11, 31) : new Date(g.year, g.month + 1, 0);
      const periodStartMs = Math.max(allDays[0].dayMs, rawStartDate.getTime());
      const periodEndMs = Math.min(allWindow.endMs, rawEndDate.getTime());

      chartPeriodChunks.push({
        label: g.label,
        x1,
        x2,
        startKey: formatDateInputKey(new Date(periodStartMs)),
        endKey: formatDateInputKey(new Date(periodEndMs)),
        startMmr: periodStartMmr,
        endMmr: periodEndMmr,
        netGain: periodEndMmr - periodStartMmr,
        wins: periodWins,
        losses: periodLosses,
        totalGames: periodGames,
        winrate: periodGames > 0 ? ((periodWins / periodGames) * 100).toFixed(1) : "0.0",
        labelEl: null
      });
    }
  }

  const mmrValues = nodes.map(n => n.mmr);
  const minMmr = Math.min(...mmrValues);
  const maxMmr = Math.max(...mmrValues);
  const startMmr = nodes[0].mmr;
  const endMmr = nodes[nodes.length - 1].mmr;
  const netGain = endMmr - startMmr;

  // Header Summary Pills
  document.getElementById("chart-peak-mmr").textContent = numberFormatter.format(maxMmr);
  document.getElementById("chart-min-mmr").textContent = numberFormatter.format(minMmr);

  const netEl = document.getElementById("chart-net-change");
  netEl.textContent = (netGain >= 0 ? `+${numberFormatter.format(netGain)}` : numberFormatter.format(netGain)) + " MMR";
  netEl.className = `pill-value ${netGain >= 0 ? "val-positive" : "val-negative"}`;

  // Dynamic Y-axis step so zoomed ranges stay legible
  const rawSpan = Math.max(1, maxMmr - minMmr);
  const step = rawSpan <= 600 ? 100 : (rawSpan <= 1400 ? 250 : 500);
  const yMin = Math.max(0, Math.floor((minMmr - step * 0.3) / step) * step);
  const yMax = Math.ceil((maxMmr + step * 0.3) / step) * step;
  const ySpan = Math.max(step, yMax - yMin);
  const toY = mmr => PAD_T + (1 - (mmr - yMin) / ySpan) * plotH;

  // Draw Grid Lines & Labels
  const gridLinesGroup = document.getElementById("svg-grid-lines");
  const gridLabelsGroup = document.getElementById("svg-grid-labels");
  gridLinesGroup.innerHTML = "";
  gridLabelsGroup.innerHTML = "";

  for (let val = yMin; val <= yMax; val += step) {
    const yPos = toY(val);

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "svg-grid-line");
    line.setAttribute("x1", PAD_L);
    line.setAttribute("y1", yPos);
    line.setAttribute("x2", chartViewW - PAD_R);
    line.setAttribute("y2", yPos);
    gridLinesGroup.appendChild(line);

    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("class", "svg-grid-text");
    text.setAttribute("x", PAD_L - 8);
    text.setAttribute("y", yPos + 3.5);
    text.textContent = val;
    gridLabelsGroup.appendChild(text);
  }

  // Assign Y coordinates to day points
  visibleDays.forEach(d => {
    d.y = toY(d.mmr);
  });

  // Render subtle area fill & colored line segments
  const segGroup = document.getElementById("svg-chart-segments");
  segGroup.innerHTML = "";
  const segFragment = document.createDocumentFragment();

  const baselineY = PAD_T + plotH;
  const plotRight = chartViewW - PAD_R;
  chartYBounds = { baselineY, plotRight };

  const idleHighlightEl = document.getElementById("svg-idle-highlight");
  if (idleHighlightEl) {
    idleHighlightEl.setAttribute("y", PAD_T);
    idleHighlightEl.setAttribute("height", Math.max(0, plotH));
  }
  const dragZoomEl = document.getElementById("svg-drag-zoom");
  if (dragZoomEl) {
    dragZoomEl.setAttribute("y", PAD_T);
    dragZoomEl.setAttribute("height", Math.max(0, plotH));
  }
  const crosshairVEl = document.getElementById("svg-crosshair-v");
  if (crosshairVEl) {
    crosshairVEl.setAttribute("y1", PAD_T);
    crosshairVEl.setAttribute("y2", baselineY);
  }

  // Render Year / Month divider lines and axis labels
  const periodsGroup = document.getElementById("svg-chart-periods");
  if (periodsGroup) {
    periodsGroup.innerHTML = "";
    if (chartPeriodChunks.length > 0) {
      const pFrag = document.createDocumentFragment();
      for (const chunk of chartPeriodChunks) {
        if (chunk.x1 > PAD_L + 1) {
          const divLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
          divLine.setAttribute("class", "svg-period-divider");
          divLine.setAttribute("x1", chunk.x1.toFixed(1));
          divLine.setAttribute("y1", PAD_T);
          divLine.setAttribute("x2", chunk.x1.toFixed(1));
          divLine.setAttribute("y2", baselineY.toFixed(1));
          pFrag.appendChild(divLine);
        }

        if (chunk.x2 - chunk.x1 >= 22) {
          const labelEl = document.createElementNS("http://www.w3.org/2000/svg", "text");
          labelEl.setAttribute("class", "svg-period-label");
          labelEl.setAttribute("x", ((chunk.x1 + chunk.x2) / 2).toFixed(1));
          labelEl.setAttribute("y", (baselineY + 18).toFixed(1));
          labelEl.textContent = chunk.label;
          chunk.labelEl = labelEl;
          pFrag.appendChild(labelEl);
        }
      }
      periodsGroup.appendChild(pFrag);
    }
  }

  let areaD = "";

  if (segments.length > 0) {
    areaD = `M ${segments[0].x1.toFixed(1)} ${toY(segments[0].m1).toFixed(1)}`;
    for (const seg of segments) {
      const y1 = toY(seg.m1);
      const y2 = toY(seg.m2);
      areaD += ` L ${seg.x2.toFixed(1)} ${y2.toFixed(1)}`;

      const lineEl = document.createElementNS("http://www.w3.org/2000/svg", "line");
      lineEl.setAttribute("class", `svg-chart-seg svg-seg-${seg.type}`);
      lineEl.setAttribute("x1", seg.x1.toFixed(1));
      lineEl.setAttribute("y1", y1.toFixed(1));
      lineEl.setAttribute("x2", seg.x2.toFixed(1));
      lineEl.setAttribute("y2", y2.toFixed(1));
      segFragment.appendChild(lineEl);

      if (seg.type === "idle") {
        chartIdleGaps.push({
          x1: seg.x1,
          y1,
          x2: seg.x2,
          y2,
          startMs: seg.trueStartMs,
          endMs: seg.trueEndMs,
          unplayedDays: seg.unplayedDays,
          el: lineEl
        });
      }
    }
    areaD += ` L ${segments[segments.length - 1].x2.toFixed(1)} ${baselineY.toFixed(1)} L ${segments[0].x1.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  }
  segGroup.appendChild(segFragment);
  document.getElementById("svg-chart-area").setAttribute("d", areaD);

  // Render daily volume lines from bottom X-axis (longer = more matches played that day)
  const volGroup = document.getElementById("svg-chart-volume");
  volGroup.innerHTML = "";
  const volFragment = document.createDocumentFragment();

  const maxGames = Math.max(1, ...visibleDays.map(d => d.totalGames));
  const maxBarH = plotH * 0.22;

  for (const d of visibleDays) {
    const barH = Math.max(4, (d.totalGames / maxGames) * maxBarH);
    const dayGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    dayGroup.setAttribute("class", "svg-vol-day");
    const xStr = d.x.toFixed(1);
    const matches = d.matches || [];
    const sliceH = barH / Math.max(1, matches.length);

    for (let i = 0; i < matches.length; ) {
      const isWin = Boolean(matches[i].gc && matches[i].gc.win);
      let end = i;
      while (end + 1 < matches.length && Boolean(matches[end + 1].gc && matches[end + 1].gc.win) === isWin) {
        end++;
      }
      const segEl = document.createElementNS("http://www.w3.org/2000/svg", "line");
      segEl.setAttribute("class", `svg-vol-seg svg-vol-${isWin ? "win" : "loss"}`);
      segEl.setAttribute("x1", xStr);
      segEl.setAttribute("y1", (baselineY - i * sliceH).toFixed(2));
      segEl.setAttribute("x2", xStr);
      segEl.setAttribute("y2", (baselineY - (end + 1) * sliceH).toFixed(2));
      dayGroup.appendChild(segEl);
      i = end + 1;
    }

    d.volEl = dayGroup;
    volFragment.appendChild(dayGroup);
  }
  volGroup.appendChild(volFragment);

  // Render crisp aspect-compensated day dots (Green = net win, Red = net loss, Blue = draw)
  const dotsGroup = document.getElementById("svg-chart-dots");
  dotsGroup.innerHTML = "";
  const dotsFragment = document.createDocumentFragment();

  const { scaleX, scaleY } = getSvgPixelScales();
  const dotRx = (2.6 / scaleX).toFixed(2);
  const dotRy = (2.6 / scaleY).toFixed(2);

  for (const d of visibleDays) {
    const dotEl = document.createElementNS("http://www.w3.org/2000/svg", "ellipse");
    const dotTone = d.hasCal ? "cal" : d.outcome;
    dotEl.setAttribute("class", `svg-day-dot svg-dot-${dotTone}`);
    dotEl.setAttribute("cx", d.x.toFixed(1));
    dotEl.setAttribute("cy", d.y.toFixed(1));
    dotEl.setAttribute("rx", dotRx);
    dotEl.setAttribute("ry", dotRy);
    dotsFragment.appendChild(dotEl);
  }
  dotsGroup.appendChild(dotsFragment);
}

/* ==========================================================================
   3. Various Interesting Stats Component
   ========================================================================== */
function renderStats() {
  if (!allMatches || allMatches.length === 0) return;

  const total = allMatches.length;
  const wins = allMatches.filter(m => m.gc && m.gc.win).length;
  const losses = total - wins;
  const winrate = ((wins / total) * 100).toFixed(1);

  document.getElementById("stat-record").textContent = `${wins}W - ${losses}L`;
  document.getElementById("stat-winrate").textContent = `${winrate}%`;
  document.getElementById("stat-winrate-bar").style.width = `${winrate}%`;

  // Streaks Calculation
  const chronological = [...allMatches].reverse();
  let maxStreak = 0;
  let curWinStreak = 0;

  for (const m of chronological) {
    if (m.gc.win) {
      curWinStreak++;
      if (curWinStreak > maxStreak) maxStreak = curWinStreak;
    } else {
      curWinStreak = 0;
    }
  }

  // Active current streak from newest match downwards
  const latestResult = allMatches[0].gc.win;
  let activeStreakCount = 0;
  for (const m of allMatches) {
    if (m.gc.win === latestResult) activeStreakCount++;
    else break;
  }

  document.getElementById("stat-max-streak").textContent = `${maxStreak}W`;
  document.getElementById("stat-current-streak").textContent = `${activeStreakCount}${latestResult ? "W" : "L"}`;
  document.getElementById("stat-current-streak").className = `streak-val ${latestResult ? "val-positive" : "val-muted"}`;
  document.getElementById("stat-streak-badge").textContent = latestResult ? "Winning" : "Reset";

  // Combat & Economy Averages
  const opendotaMatches = allMatches.filter(m => m.opendota && m.opendota.duration != null);
  const count = opendotaMatches.length || 1;

  let totalKills = 0;
  let totalDeaths = 0;
  let totalAssists = 0;
  let totalGpm = 0;
  let totalXpm = 0;
  let totalDuration = 0;

  for (const m of opendotaMatches) {
    totalKills += m.opendota.kills || 0;
    totalDeaths += m.opendota.deaths || 0;
    totalAssists += m.opendota.assists || 0;
    totalGpm += m.opendota.gold_per_min || 0;
    totalXpm += m.opendota.xp_per_min || 0;
    totalDuration += m.opendota.duration || 0;
  }

  const avgK = (totalKills / count).toFixed(1);
  const avgD = (totalDeaths / count).toFixed(1);
  const avgA = (totalAssists / count).toFixed(1);
  const kdaRatio = ((totalKills + totalAssists) / Math.max(1, totalDeaths)).toFixed(2);
  const avgGpm = Math.round(totalGpm / count);
  const avgXpm = Math.round(totalXpm / count);
  const avgDurationMin = Math.round(totalDuration / count / 60);

  document.getElementById("stat-avg-kda").textContent = `${avgK} / ${avgD} / ${avgA}`;
  document.getElementById("stat-kda-ratio").textContent = kdaRatio;
  document.getElementById("stat-avg-gpmxpm").textContent = `${avgGpm} / ${avgXpm}`;
  document.getElementById("stat-avg-duration").textContent = `${avgDurationMin}m`;

  // Top Played Heroes
  renderTopHeroes();
}

function renderTopHeroes() {
  const heroCounts = {};
  for (const m of allMatches) {
    const hid = m.gc.hero_id;
    if (!heroCounts[hid]) {
      heroCounts[hid] = { heroId: hid, games: 0, wins: 0 };
    }
    heroCounts[hid].games++;
    if (m.gc.win) heroCounts[hid].wins++;
  }

  const sortedHeroes = Object.values(heroCounts)
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);

  const container = document.getElementById("top-heroes-grid");
  container.innerHTML = "";

  for (const h of sortedHeroes) {
    const hero = heroesMap[h.heroId] || { localized_name: `Hero ${h.heroId}`, img: "" };
    const heroImgUrl = hero.img ? `${STEAM_CDN}${hero.img}` : "";
    const wr = ((h.wins / h.games) * 100).toFixed(1);
    const isPositive = Number(wr) >= 50;

    const card = document.createElement("div");
    card.className = "hero-stat-card";
    card.innerHTML = `
      <img class="hero-card-img" src="${heroImgUrl}" alt="${hero.localized_name}" loading="lazy" decoding="async">
      <div class="hero-card-info">
        <span class="hero-card-name">${hero.localized_name}</span>
        <div class="hero-card-metrics">
          <span>${h.games} games</span>
          <span>&bull;</span>
          <span class="hero-card-winrate ${isPositive ? "positive" : "negative"}">${wr}% WR</span>
        </div>
      </div>
    `;
    container.appendChild(card);
  }
}

/* ==========================================================================
   Chart Interactions & Tooltips
   ========================================================================== */
function setupChartEventListeners() {
  const chartWrapper = document.getElementById("chart-container");
  const crosshairV = document.getElementById("svg-crosshair-v");
  const activeDot = document.getElementById("svg-active-dot");
  const idleHighlight = document.getElementById("svg-idle-highlight");
  const dragZoomRect = document.getElementById("svg-drag-zoom");
  const tooltip = document.getElementById("chart-tooltip");
  let activeHoveredGap = null;
  let activeHoveredPeriod = null;
  let activeHoveredDay = null;
  let frozenDay = null;
  let zoomHistory = [];
  let dragState = null;
  let suppressNextClick = false;

  function setFrozenState(day) {
    frozenDay = day;
    const isFrozen = Boolean(day);
    crosshairV?.classList.toggle("frozen", isFrozen);
    tooltip?.classList.toggle("frozen", isFrozen);
  }

  function clearIdleHighlight() {
    if (activeHoveredGap?.el) {
      activeHoveredGap.el.classList.remove("hovered");
    }
    activeHoveredGap = null;
  }

  function clearActiveDayHighlight() {
    activeDot.classList.add("hidden");
    if (activeHoveredDay?.volEl) {
      activeHoveredDay.volEl.classList.remove("active");
    }
    activeHoveredDay = null;
  }

  function clearPeriodHighlight() {
    idleHighlight?.classList.add("hidden");
    idleHighlight?.classList.remove("period");
    if (activeHoveredPeriod?.labelEl) {
      activeHoveredPeriod.labelEl.classList.remove("active");
    }
    activeHoveredPeriod = null;
    chartWrapper.style.cursor = "";
  }

  function clearAllChunkHighlights() {
    clearIdleHighlight();
    clearPeriodHighlight();
  }

  function hideCrosshairs() {
    crosshairV?.classList.add("hidden");
  }

  // Time Range Selector Tabs & Custom Date Inputs
  const startInput = document.getElementById("chart-date-start");
  const endInput = document.getElementById("chart-date-end");

  function showChartTooltip(html) {
    if (!tooltip) return;
    tooltip.innerHTML = html;
    tooltip.classList.remove("hidden");
  }

  function showIdleChartTooltip() {
    showChartTooltip(`
      <div class="chart-tip-card chart-tip-idle">
        <div class="chart-tip-top">
          <span class="chart-tip-label">Hover for details</span>
        </div>
        <div class="chart-tip-sub">
          <span>Drag to select range</span>
          <span class="chart-tip-sep">&bull;</span>
          <span>Double-click to reset</span>
        </div>
      </div>
    `);
  }

  function resetChartHoverUi() {
    setFrozenState(null);
    hideCrosshairs();
    clearActiveDayHighlight();
    clearAllChunkHighlights();
    showIdleChartTooltip();
  }

  showIdleChartTooltip();

  document.querySelectorAll(".chart-range-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const range = btn.dataset.range || "ALL";
      if (range === activeChartRange) return;

      zoomHistory = [];
      activeChartRange = range;
      document.querySelectorAll(".chart-range-btn").forEach(b => b.classList.toggle("active", b === btn));

      resetChartHoverUi();
      renderMmrChart();
    });
  });

  function pushZoomHistory() {
    if (!startInput || !endInput) return;
    zoomHistory.push({
      range: activeChartRange,
      startKey: startInput.value,
      endKey: endInput.value
    });
    if (zoomHistory.length > 20) zoomHistory.shift();
  }

  function applyZoomWindow(startKey, endKey) {
    if (!startInput || !endInput) return;
    startInput.value = startKey;
    endInput.value = endKey;
    syncSegmentedDateFromPicker(startInput);
    syncSegmentedDateFromPicker(endInput);
    handleCustomDateChange(true);
  }

  function stepOutOrResetZoom(resetAll) {
    if (resetAll || zoomHistory.length === 0) {
      zoomHistory = [];
      if (activeChartRange !== "ALL") {
        activeChartRange = "ALL";
        resetChartHoverUi();
        renderMmrChart();
      }
      return;
    }
    const prev = zoomHistory.pop();
    if (prev.range && prev.range !== "CUSTOM") {
      activeChartRange = prev.range;
      resetChartHoverUi();
      renderMmrChart();
    } else if (prev.startKey && prev.endKey) {
      applyZoomWindow(prev.startKey, prev.endKey);
    }
  }

  const handleCustomDateChange = (changedStart) => {
    if (!startInput || !endInput) return;
    let sMs = parseLocalDateInput(startInput.value);
    let eMs = parseLocalDateInput(endInput.value);
    if (sMs != null && eMs != null && sMs > eMs) {
      if (changedStart) {
        endInput.value = startInput.value;
        syncSegmentedDateFromPicker(endInput);
        eMs = sMs;
      } else {
        startInput.value = endInput.value;
        syncSegmentedDateFromPicker(startInput);
        sMs = eMs;
      }
    }
    customStartDayMs = sMs;
    customEndDayMs = eMs;

    let matchedPreset = null;
    if (cachedDailyTimeline && cachedDailyTimeline.length > 0) {
      for (const preset of ["1M", "3M", "6M", "1Y", "ALL"]) {
        const w = getPresetDateWindow(preset, cachedDailyTimeline);
        if (startInput.value === w.startKey && endInput.value === w.endKey) {
          matchedPreset = preset;
          break;
        }
      }
    }
    activeChartRange = matchedPreset || "CUSTOM";
    resetChartHoverUi();
    renderMmrChart();
  };

  function setupSegmentedDateGroup(groupId, onDateCommit) {
    const groupEl = document.getElementById(groupId);
    if (!groupEl) return;
    const picker = groupEl.querySelector(".date-native-picker");
    const dayEl = groupEl.querySelector('[data-part="day"]');
    const monthEl = groupEl.querySelector('[data-part="month"]');
    const yearEl = groupEl.querySelector('[data-part="year"]');
    const calBtn = groupEl.querySelector(".date-cal-btn");
    const segs = [dayEl, monthEl, yearEl];
    if (!picker || segs.some(s => !s)) return;

    const clampAndCommit = (targetDate, keepFocusSeg) => {
      let ms = targetDate.getTime();
      const minMs = parseLocalDateInput(picker.min);
      const maxMs = parseLocalDateInput(picker.max);
      if (minMs != null && ms < minMs) ms = minMs;
      if (maxMs != null && ms > maxMs) ms = maxMs;

      const finalKey = formatDateInputKey(new Date(ms));
      if (picker.value !== finalKey) {
        picker.value = finalKey;
        syncSegmentedDateFromPicker(picker);
        onDateCommit();
      } else {
        syncSegmentedDateFromPicker(picker);
      }
      if (keepFocusSeg && document.activeElement === keepFocusSeg) {
        keepFocusSeg.select();
      }
    };

    const commitFromTyped = (restoreOnIncomplete, keepFocusSeg) => {
      const yStr = yearEl.value.trim();
      const d = parseInt(dayEl.value, 10);
      const m = parseInt(monthEl.value, 10);
      const y = parseInt(yStr, 10);
      if (Number.isNaN(d) || Number.isNaN(m) || Number.isNaN(y) || yStr.length < 4) {
        if (restoreOnIncomplete) syncSegmentedDateFromPicker(picker);
        return false;
      }
      const clampedM = Math.max(1, Math.min(12, m));
      const maxD = new Date(y, clampedM, 0).getDate();
      const clampedD = Math.max(1, Math.min(maxD, d));
      clampAndCommit(new Date(y, clampedM - 1, clampedD), keepFocusSeg);
      return true;
    };

    const stepSegment = (segEl, dir) => {
      if (dayEl.value && monthEl.value && yearEl.value.length === 4) {
        commitFromTyped(false, null);
      }
      const baseMs = parseLocalDateInput(picker.value) ?? Date.now();
      const cur = new Date(baseMs);
      const part = segEl.dataset.part;
      let next;
      if (part === "day") {
        next = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + dir);
      } else if (part === "month") {
        next = subtractCalendarMonths(cur, -dir);
      } else {
        next = subtractCalendarMonths(cur, -dir * 12);
      }
      clampAndCommit(next, segEl);
    };

    segs.forEach((seg, idx) => {
      let justFocused = false;
      seg._stepDateSegment = (dir) => stepSegment(seg, dir);

      seg.addEventListener("focus", () => {
        justFocused = true;
        seg.select();
      });

      seg.addEventListener("mouseup", (e) => {
        if (justFocused) {
          e.preventDefault();
          justFocused = false;
          seg.select();
        }
      });

      seg.addEventListener("keydown", (e) => {
        justFocused = false;
        if (e.key === "ArrowUp") {
          e.preventDefault();
          stepSegment(seg, 1);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          stepSegment(seg, -1);
        } else if (e.key === "Escape") {
          e.preventDefault();
          seg.blur();
        } else if (e.key === "ArrowLeft") {
          const allSelected = seg.selectionStart === 0 && seg.selectionEnd === seg.value.length;
          if ((seg.selectionStart === 0 || allSelected) && idx > 0) {
            e.preventDefault();
            segs[idx - 1].focus();
            segs[idx - 1].select();
          }
        } else if (e.key === "ArrowRight" || e.key === "/") {
          const allSelected = seg.selectionStart === 0 && seg.selectionEnd === seg.value.length;
          if ((e.key === "/" || seg.selectionEnd === seg.value.length || allSelected) && idx < segs.length - 1) {
            e.preventDefault();
            commitFromTyped(false, null);
            segs[idx + 1].focus();
            segs[idx + 1].select();
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          commitFromTyped(true, seg);
        }
      });

      seg.addEventListener("input", () => {
        const digits = seg.value.replace(/\D/g, "");
        if (seg.value !== digits) seg.value = digits;
        if (digits.length === seg.maxLength) {
          const nextSeg = idx < segs.length - 1 ? segs[idx + 1] : null;
          commitFromTyped(false, nextSeg ? null : seg);
          if (nextSeg) {
            nextSeg.focus();
            nextSeg.select();
          }
        }
      });

      seg.addEventListener("blur", () => {
        justFocused = false;
        commitFromTyped(true, null);
      });
    });

    let isPickerOpen = false;
    let sawPointerDown = false;
    let focusResetTimer = null;

    const resetPickerOpen = () => {
      clearTimeout(focusResetTimer);
      isPickerOpen = false;
    };

    calBtn?.addEventListener("pointerdown", () => {
      sawPointerDown = true;
    });

    calBtn?.addEventListener("click", () => {
      const hadPointerDown = sawPointerDown;
      sawPointerDown = false;
      clearTimeout(focusResetTimer);

      if (!hadPointerDown || isPickerOpen) {
        isPickerOpen = false;
        return;
      }

      if (typeof picker.showPicker === "function") {
        try {
          picker.showPicker();
          isPickerOpen = true;
        } catch {
          isPickerOpen = false;
        }
      } else {
        picker.focus();
        picker.click();
        isPickerOpen = true;
      }
    });

    document.addEventListener("pointerdown", (e) => {
      if (isPickerOpen && calBtn && !calBtn.contains(e.target)) {
        resetPickerOpen();
      }
    });

    window.addEventListener("focus", () => {
      if (!isPickerOpen) return;
      clearTimeout(focusResetTimer);
      focusResetTimer = setTimeout(() => {
        isPickerOpen = false;
      }, 100);
    });

    document.addEventListener("focusin", (e) => {
      if (isPickerOpen && e.target !== calBtn && e.target !== picker) {
        resetPickerOpen();
      }
    });

    picker.addEventListener("change", () => {
      resetPickerOpen();
      syncSegmentedDateFromPicker(picker);
      onDateCommit();
    });
  }

  setupSegmentedDateGroup("chart-date-start-group", () => handleCustomDateChange(true));
  setupSegmentedDateGroup("chart-date-end-group", () => handleCustomDateChange(false));

  // Scroll anywhere on the page while a date segment stays focused
  let dateWheelAcc = 0;
  let dateWheelResetTimer = null;
  document.addEventListener("wheel", (e) => {
    const active = document.activeElement;
    if (!active || !active.classList?.contains("date-seg") || typeof active._stepDateSegment !== "function") {
      return;
    }
    e.preventDefault();
    dateWheelAcc += e.deltaY;
    clearTimeout(dateWheelResetTimer);
    dateWheelResetTimer = setTimeout(() => { dateWheelAcc = 0; }, 180);

    if (Math.abs(dateWheelAcc) >= 35) {
      const dir = dateWheelAcc < 0 ? 1 : -1;
      dateWheelAcc = 0;
      active._stepDateSegment(dir);
    }
  }, { passive: false });

  function getDragSelection(state) {
    const plotRight = chartYBounds ? chartYBounds.plotRight : chartViewW - PAD_R;
    let xLo = Math.min(state.startX, state.currX);
    let xHi = Math.max(state.startX, state.currX);
    if (xLo <= PAD_L + 5) xLo = PAD_L;
    if (xHi >= plotRight - 5) xHi = plotRight;
    const spanned = chartPoints.filter(p => p.x >= xLo - 3 && p.x <= xHi + 3);
    return { xLo, xHi, spanned };
  }

  chartWrapper.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || !chartPoints || chartPoints.length < 2) return;
    const svgEl = document.getElementById("mmr-svg");
    const rect = (svgEl || chartWrapper).getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * chartViewW;
    const svgY = ((e.clientY - rect.top) / rect.height) * chartViewH;
    const baselineY = chartYBounds ? chartYBounds.baselineY : chartViewH - PAD_B;
    const plotRight = chartYBounds ? chartYBounds.plotRight : chartViewW - PAD_R;
    if (svgY >= baselineY) return;

    e.preventDefault();
    const cx = Math.max(PAD_L, Math.min(svgX, plotRight));
    dragState = { startX: cx, currX: cx, startClientX: e.clientX, active: false };
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragState) return;
    const svgEl = document.getElementById("mmr-svg");
    const rect = (svgEl || chartWrapper).getBoundingClientRect();
    const plotRight = chartYBounds ? chartYBounds.plotRight : chartViewW - PAD_R;
    const svgX = ((e.clientX - rect.left) / rect.width) * chartViewW;
    dragState.currX = Math.max(PAD_L, Math.min(svgX, plotRight));

    if (!dragState.active && Math.abs(e.clientX - dragState.startClientX) >= 8) {
      dragState.active = true;
      resetChartHoverUi();
    }
    if (!dragState.active || !dragZoomRect) return;

    const { xLo, xHi, spanned } = getDragSelection(dragState);
    dragZoomRect.setAttribute("x", xLo.toFixed(1));
    dragZoomRect.setAttribute("width", Math.max(2, xHi - xLo).toFixed(1));
    dragZoomRect.classList.remove("hidden");

    if (spanned.length > 0) {
      const s = spanned[0];
      const f = spanned[spanned.length - 1];
      showChartTooltip(`
        <div class="chart-tip-card">
          <div class="chart-tip-top">
            <span class="chart-tip-mmr">Zoom Selection</span>
            <span class="chart-tip-label">${spanned.length} ${spanned.length === 1 ? "day" : "days"}</span>
          </div>
          <div class="chart-tip-sub">
            <span>${formatDate(s.unixTime)} &rarr; ${formatDate(f.unixTime)}</span>
          </div>
        </div>
      `);
    } else {
      showIdleChartTooltip();
    }
  });

  window.addEventListener("mouseup", () => {
    if (!dragState) return;
    const wasActive = dragState.active;
    const { spanned } = getDragSelection(dragState);
    dragState = null;
    dragZoomRect?.classList.add("hidden");

    if (!wasActive) return;
    suppressNextClick = true;
    setTimeout(() => { suppressNextClick = false; }, 0);

    if (spanned.length >= 1) {
      const sKey = spanned[0].key;
      const eKey = spanned[spanned.length - 1].key;
      if (!startInput || (sKey !== startInput.value || eKey !== endInput.value)) {
        pushZoomHistory();
        applyZoomWindow(sKey, eKey);
      }
    } else {
      showIdleChartTooltip();
    }
  });

  function updateChartHoverAt(clientX, clientY) {
    if (!chartPoints || chartPoints.length === 0) return;

    const svgEl = document.getElementById("mmr-svg");
    const rect = (svgEl || chartWrapper).getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * chartViewW;
    const svgY = ((clientY - rect.top) / rect.height) * chartViewH;

    const periodMode = getChartPeriodMode(chartPoints);
    const isYearMode = periodMode === "year";
    const isMonthMode = periodMode === "month";
    const baselineY = chartYBounds ? chartYBounds.baselineY : chartViewH - PAD_B;
    const plotRight = chartYBounds ? chartYBounds.plotRight : chartViewW - PAD_R;

    // Hovering along the X-axis strip under the graph triggers Year/Month period highlighting
    if (svgY >= baselineY) {
      hideCrosshairs();
      clearActiveDayHighlight();
      clearIdleHighlight();

      if (isYearMode || isMonthMode) {
        let hoveredChunk = null;
        for (const chunk of chartPeriodChunks) {
          if (svgX >= chunk.x1 && svgX <= chunk.x2) {
            hoveredChunk = chunk;
            break;
          }
        }
        if (!hoveredChunk && chartPeriodChunks.length > 0) {
          hoveredChunk = svgX < chartPeriodChunks[0].x1
            ? chartPeriodChunks[0]
            : chartPeriodChunks[chartPeriodChunks.length - 1];
        }

        if (hoveredChunk) {
          if (activeHoveredPeriod !== hoveredChunk) {
            clearPeriodHighlight();
            idleHighlight.classList.add("period");
            idleHighlight.setAttribute("x", hoveredChunk.x1.toFixed(1));
            idleHighlight.setAttribute("width", Math.max(1, hoveredChunk.x2 - hoveredChunk.x1).toFixed(1));
            idleHighlight.classList.remove("hidden");
            if (hoveredChunk.labelEl) hoveredChunk.labelEl.classList.add("active");
            activeHoveredPeriod = hoveredChunk;
            chartWrapper.style.cursor = "pointer";
          }

          const net = hoveredChunk.netGain;
          const netStr = net > 0 ? `+${numberFormatter.format(net)}` : numberFormatter.format(net);
          const netClass = net > 0 ? "val-positive" : (net < 0 ? "val-negative" : "chart-tip-neutral");
          const gamesLabel = hoveredChunk.totalGames === 1 ? "1 Game" : `${hoveredChunk.totalGames} Games`;
          const wrClass = Number(hoveredChunk.winrate) >= 50 ? "val-positive" : "val-negative";

          showChartTooltip(`
            <div class="chart-tip-card">
              <div class="chart-tip-top">
                <span class="chart-tip-label">${hoveredChunk.label}</span>
                <div class="chart-tip-mmr-row">
                  <span class="chart-tip-mmr">${numberFormatter.format(hoveredChunk.startMmr)} &rarr; ${numberFormatter.format(hoveredChunk.endMmr)}</span>
                  <span class="chart-tip-delta ${netClass}">(${netStr})</span>
                </div>
              </div>
              <div class="chart-tip-sub">
                <span>${gamesLabel}</span>
                <span class="chart-tip-sep">&bull;</span>
                <span>${hoveredChunk.wins}W - ${hoveredChunk.losses}L</span>
                <span class="chart-tip-sep">&bull;</span>
                <span class="${wrClass}">${hoveredChunk.winrate}% WR</span>
              </div>
            </div>
          `);
        }
      } else {
        clearPeriodHighlight();
        showIdleChartTooltip();
      }
      return;
    }

    clearPeriodHighlight();

    // Update vertical full-height crosshair at cursor X
    const cx = Math.max(PAD_L, Math.min(svgX, plotRight));
    if (crosshairV) {
      crosshairV.setAttribute("x1", cx.toFixed(1));
      crosshairV.setAttribute("x2", cx.toFixed(1));
      crosshairV.classList.remove("hidden");
    }

    // Check break lines when the vertical crosshair passes horizontally across [gap.x1, gap.x2]
    let hoveredGap = null;
    for (const gap of chartIdleGaps) {
      const margin = Math.min(2.2, (gap.x2 - gap.x1) * 0.18);
      if (svgX > gap.x1 + margin && svgX < gap.x2 - margin) {
        hoveredGap = gap;
        break;
      }
    }

    if (hoveredGap) {
      clearActiveDayHighlight();
      if (activeHoveredGap !== hoveredGap) {
        clearIdleHighlight();
        hoveredGap.el.classList.add("hovered");
        activeHoveredGap = hoveredGap;
      }

      const durLabel = formatGapDuration(hoveredGap.unplayedDays);

      showChartTooltip(`
        <div class="chart-tip-card">
          <div class="chart-tip-top">
            <span class="chart-tip-mmr">Break</span>
            <span class="chart-tip-label">${durLabel}</span>
          </div>
          <div class="chart-tip-sub">
            <span>${formatDate(hoveredGap.startMs / 1000)} &rarr; ${formatDate(hoveredGap.endMs / 1000)}</span>
          </div>
        </div>
      `);
      return;
    }

    clearIdleHighlight();

    // Find nearest played day along X
    let nearest = chartPoints[0];
    let minDiff = Math.abs(chartPoints[0].x - svgX);

    for (let i = 1; i < chartPoints.length; i++) {
      const diff = Math.abs(chartPoints[i].x - svgX);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = chartPoints[i];
      }
    }

    // Color active dot to match calibration status or day outcome (win / loss / draw)
    const outcomeColors = { win: "#34d399", loss: "#f87171", draw: "#cbd5e1" };
    activeDot.style.stroke = nearest.hasCal ? "#d4a72c" : (outcomeColors[nearest.outcome] || "#cbd5e1");

    const { scaleX, scaleY } = getSvgPixelScales();
    activeDot.setAttribute("rx", (4.5 / scaleX).toFixed(2));
    activeDot.setAttribute("ry", (4.5 / scaleY).toFixed(2));
    activeDot.setAttribute("cx", nearest.x);
    activeDot.setAttribute("cy", nearest.y);
    activeDot.classList.remove("hidden");

    if (activeHoveredDay !== nearest) {
      if (activeHoveredDay?.volEl) {
        activeHoveredDay.volEl.classList.remove("active");
      }
      if (nearest.volEl) {
        nearest.volEl.classList.add("active");
      }
      activeHoveredDay = nearest;
    }

    // Daily Tooltip content
    let primaryLineHtml;
    if (nearest.isPureCal) {
      primaryLineHtml = `<span class="chart-tip-mmr calibration-text">Calibration</span>`;
    } else {
      const ch = nearest.dailyNetChange || 0;
      const changeStr = ch > 0 ? `+${ch}` : `${ch}`;
      const changeClass = ch > 0 ? "val-positive" : (ch < 0 ? "val-negative" : "chart-tip-neutral");
      primaryLineHtml = `<span class="chart-tip-mmr">${numberFormatter.format(nearest.mmr)} MMR</span><span class="chart-tip-delta ${changeClass}">${changeStr}</span>`;
    }

    const gamesLabel = nearest.totalGames === 1 ? "1 Game" : `${nearest.totalGames} Games`;
    const recordClass = nearest.outcome === "win" ? "val-positive" : (nearest.outcome === "loss" ? "val-negative" : "chart-tip-neutral");

    showChartTooltip(`
      <div class="chart-tip-card">
        <div class="chart-tip-top">
          <div class="chart-tip-mmr-row">${primaryLineHtml}</div>
          <span class="chart-tip-label">${formatDate(nearest.unixTime)}</span>
        </div>
        <div class="chart-tip-sub">
          <span>${gamesLabel}</span>
          <span class="chart-tip-sep">&bull;</span>
          <span class="${recordClass}">${nearest.wins}W - ${nearest.losses}L</span>
        </div>
      </div>
    `);
  }

  chartWrapper.addEventListener("mousemove", (e) => {
    if (dragState?.active || frozenDay) return;
    updateChartHoverAt(e.clientX, e.clientY);
  });

  chartWrapper.addEventListener("click", (e) => {
    if (suppressNextClick) return;
    if (activeHoveredPeriod) {
      pushZoomHistory();
      applyZoomWindow(activeHoveredPeriod.startKey, activeHoveredPeriod.endKey);
      return;
    }
    const svgEl = document.getElementById("mmr-svg");
    const rect = (svgEl || chartWrapper).getBoundingClientRect();
    const svgY = ((e.clientY - rect.top) / rect.height) * chartViewH;
    const baselineY = chartYBounds ? chartYBounds.baselineY : chartViewH - PAD_B;
    if (svgY >= baselineY) return;

    if (frozenDay) {
      setFrozenState(null);
      updateChartHoverAt(e.clientX, e.clientY);
    } else if (activeHoveredDay) {
      setFrozenState(activeHoveredDay);
      if (crosshairV) {
        crosshairV.setAttribute("x1", activeHoveredDay.x.toFixed(1));
        crosshairV.setAttribute("x2", activeHoveredDay.x.toFixed(1));
      }
    }
  });

  chartWrapper.addEventListener("dblclick", (e) => {
    const svgEl = document.getElementById("mmr-svg");
    const rect = (svgEl || chartWrapper).getBoundingClientRect();
    const svgY = ((e.clientY - rect.top) / rect.height) * chartViewH;
    const baselineY = chartYBounds ? chartYBounds.baselineY : chartViewH - PAD_B;
    if (svgY < baselineY) {
      if (frozenDay) {
        setFrozenState(null);
      }
      if (activeChartRange === "ALL") {
        updateChartHoverAt(e.clientX, e.clientY);
      } else {
        stepOutOrResetZoom(true);
      }
    }
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "Escape" && frozenDay) {
      e.preventDefault();
      setFrozenState(null);
      if (!chartWrapper.matches(":hover")) {
        resetChartHoverUi();
      }
      return;
    }
    if ((e.key === "Escape" || e.key === "Backspace") && (chartWrapper.matches(":hover") || zoomHistory.length > 0)) {
      if (zoomHistory.length > 0 || activeChartRange !== "ALL") {
        e.preventDefault();
        stepOutOrResetZoom(false);
      }
    }
  });

  chartWrapper.addEventListener("mouseleave", () => {
    if (dragState?.active || frozenDay) return;
    resetChartHoverUi();
  });

  let resizeTimer = null;
  const handleChartResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const svgEl = document.getElementById("mmr-svg");
      const r = svgEl ? svgEl.getBoundingClientRect() : null;
      if (!r || r.width <= 0 || r.height <= 0) return;
      const nextW = Number(r.width.toFixed(2));
      const nextH = Number(r.height.toFixed(2));
      if (Math.abs(nextW - chartViewW) < 0.5 && Math.abs(nextH - chartViewH) < 0.5) return;

      resetChartHoverUi();
      renderMmrChart();
    }, 100);
  };

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(handleChartResize).observe(chartWrapper);
  } else {
    window.addEventListener("resize", handleChartResize);
  }
}

function formatDate(unixTime) {
  const d = new Date(unixTime * 1000);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}




/* ==========================================================================
   Match History Table Functions
   ========================================================================== */
function renderTable() {
  const tbody = document.getElementById("matches-body");
  tbody.innerHTML = "";

  const totalMatches = allMatches.length;
  const totalPages = Math.ceil(totalMatches / PAGE_SIZE) || 1;
  
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageMatches = allMatches.slice(start, start + PAGE_SIZE);

  const fragment = document.createDocumentFragment();

  for (const m of pageMatches) {
    const tr = document.createElement("tr");
    tr.className = m.gc.win ? "win" : "loss";

    // Date & Time (User browser locale/zone)
    const dateObj = new Date(m.gc.unix_time * 1000);
    const dateStr = formatTimestampDate(dateObj); // e.g. 31/10/2026
    const timeStr = dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

    // Hero Topbar Portrait
    const hero = heroesMap[m.gc.hero_id] || { localized_name: "Unknown", img: "", icon: "" };
    const heroImgUrl = hero.img ? `${STEAM_CDN}${hero.img}` : "";

    // End MMR & Change
    let mmrDisplay = "";

    if (m.gc.is_calibration || m.gc.start_mmr === null) {
      mmrDisplay = `<span class="calibration-text">Calibration</span>`;
    } else {
      const endMmr = m.gc.start_mmr + (m.gc.rank_change || 0);
      let changeDisplay = "";

      if (m.gc.rank_change > 0) {
        changeDisplay = `<span class="val-positive">+${m.gc.rank_change}</span>`;
      } else if (m.gc.rank_change < 0) {
        changeDisplay = `<span class="val-negative">${m.gc.rank_change}</span>`;
      } else {
        changeDisplay = `<span class="val-neutral">0</span>`;
      }

      mmrDisplay = `<div class="mmr-cell"><span class="mmr-val">${endMmr}</span><span class="mmr-change">${changeDisplay}</span></div>`;
    }

    const durationStr = formatDuration(m.opendota?.duration);
    const draftHtml = buildDraftGrid(m.opendota?.players, m.gc.hero_id, m.gc.match_id);
    const lvlHtml = m.opendota?.level != null
      ? `<span class="lvl-badge">${m.opendota.level}</span>`
      : "—";
    const lhdnStr = (m.opendota?.last_hits != null && m.opendota?.denies != null)
      ? `${m.opendota.last_hits}/${m.opendota.denies}`
      : "—";

    const gpmxpmStr = (m.opendota?.gold_per_min != null && m.opendota?.xp_per_min != null)
      ? `${m.opendota.gold_per_min}/${m.opendota.xp_per_min}`
      : "—";

    const myPlayer = m.opendota?.players?.find(p => p.hero_id === m.gc.hero_id);

    // Endgame inventory (6 main items + 3 backpack items), neutral item & Aghs/Shard
    const itemsHtml = buildTableItemsHtml(myPlayer?.items, myPlayer?.backpack);
    const neutralHtml = buildTableNeutralHtml(myPlayer?.neutral_item);
    const aghsHtml = buildTableAghsHtml(myPlayer);

    // Kill Participation (KP) = (my Kills + my Assists) / My team's score
    let kpStr = "—";
    let kpTooltipAttr = "";
    if (m.opendota && m.opendota.kills != null && m.opendota.assists != null && myPlayer) {
      const teamScore = myPlayer.isRadiant ? m.opendota.radiant_score : m.opendota.dire_score;
      if (teamScore != null && teamScore > 0) {
        const personalKp = m.opendota.kills + m.opendota.assists;
        const kpRatio = personalKp / teamScore;
        const kpPercent = Math.round(kpRatio * 100);
        kpStr = `${kpPercent}%`;
        kpTooltipAttr = `data-tooltip="${personalKp}/${teamScore}"`;
      } else if (teamScore === 0) {
        kpStr = "0%";
        kpTooltipAttr = `data-tooltip="0/0"`;
      }
    }
    const kpHtml = kpTooltipAttr ? `<span ${kpTooltipAttr}>${kpStr}</span>` : kpStr;

    // KDA & Dynamic Ratio Line
    const kVal = m.opendota?.kills;
    const dVal = m.opendota?.deaths;
    const aVal = m.opendota?.assists;
    const hasKda = kVal != null && dVal != null && aVal != null;
    let barSegmentsHtml = "";
    if (hasKda) {
      const totalKda = kVal + dVal + aVal;
      if (totalKda > 0) {
        const kPct = ((kVal / totalKda) * 100).toFixed(1);
        const dPct = ((dVal / totalKda) * 100).toFixed(1);
        const aPct = (100 - parseFloat(kPct) - parseFloat(dPct)).toFixed(1);
        if (kVal > 0) barSegmentsHtml += `<div class="kda-bar-k" style="width:${kPct}%;"></div>`;
        if (dVal > 0) barSegmentsHtml += `<div class="kda-bar-d" style="width:${dPct}%;"></div>`;
        if (aVal > 0) barSegmentsHtml += `<div class="kda-bar-a" style="width:${aPct}%;"></div>`;
      }
    }
    const kdaHtml = `
      <div class="kda-cell">
        <div class="kda-values">
          <span class="kda-k">${kVal ?? "—"}</span>
          <span class="kda-d">${dVal ?? "—"}</span>
          <span class="kda-a">${aVal ?? "—"}</span>
        </div>
        <div class="kda-bar">${barSegmentsHtml}</div>
      </div>
    `;

    tr.innerHTML = `
      <td class="col-timestamp group-end">${dateStr} ${timeStr}</td>
      <td class="col-hero group-end">
        <img class="hero-portrait" src="${heroImgUrl}" alt="${hero.localized_name}" 
             data-tooltip="${hero.localized_name}" loading="lazy" decoding="async">
      </td>
      <td class="col-mmr group-end">${mmrDisplay}</td>
      <td class="col-duration group-end">${durationStr}</td>
      <td class="col-draft group-end">${draftHtml}</td>
      <td class="col-lvl group-end">${lvlHtml}</td>
      <td class="col-kda group-end">${kdaHtml}</td>
      <td class="col-kp group-end">${kpHtml}</td>
      <td class="col-lhdn group-end">${lhdnStr}</td>
      <td class="col-net group-end">${m.opendota?.net_worth != null ? numberFormatter.format(m.opendota.net_worth) : "—"}</td>
      <td class="col-gpmxpm group-end">${gpmxpmStr}</td>
      <td class="col-items">${itemsHtml}</td>
      <td class="col-neutral">${neutralHtml}</td>
      <td class="col-aghs group-end">${aghsHtml}</td>
      <td class="col-match">
        <div class="match-cell">
          <span class="copy-id" data-mid="${m.gc.match_id}" data-tooltip="Click to copy">${m.gc.match_id}<span class="copied-toast hidden">Copied!</span></span>
          <a class="external-link" href="https://www.opendota.com/matches/${m.gc.match_id}" target="_blank" rel="noopener" data-tooltip="View on OpenDota">↗</a>
        </div>
      </td>
    `;

    fragment.appendChild(tr);
  }

  tbody.appendChild(fragment);
  updatePaginationUI(totalPages, totalMatches);
}

function updatePaginationUI(totalPages, totalMatches) {
  document.querySelectorAll(".page-num-input").forEach(el => {
    el.value = currentPage;
    el.max = totalPages;
  });

  document.querySelectorAll(".total-pages-display").forEach(el => {
    el.textContent = totalPages;
  });

  const isFirst = currentPage <= 1;
  const isLast = currentPage >= totalPages;

  document.querySelectorAll(".btn-first").forEach(btn => btn.disabled = isFirst);
  document.querySelectorAll(".btn-prev").forEach(btn => btn.disabled = isFirst);
  document.querySelectorAll(".btn-next").forEach(btn => btn.disabled = isLast);
  document.querySelectorAll(".btn-last").forEach(btn => btn.disabled = isLast);

  if (totalMatches != null) {
    const formatted = numberFormatter.format(totalMatches);
    document.querySelectorAll(".total-entries-count").forEach(el => {
      el.textContent = formatted;
    });
  }
}

function formatTimestampDate(dateObj) {
  const day = String(dateObj.getDate()).padStart(2, "0");
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const year = dateObj.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatDuration(seconds) {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mStr = m.toString().padStart(2, "0");
  const sStr = s.toString().padStart(2, "0");
  return h > 0 ? `${h}:${mStr}:${sStr}` : `${m}:${sStr}`;
}

function buildTableItemsHtml(mainItems, backpackItems) {
  const main = Array.isArray(mainItems) ? mainItems : [];
  const backpack = Array.isArray(backpackItems) ? backpackItems : [];

  let html = `<div class="table-items-container">`;

  // 6 Main inventory items (39x28px, 2px gap)
  html += `<div class="table-items-main">`;
  for (let i = 0; i < 6; i++) {
    const itemId = main[i];
    if (!itemId || itemId === 0) {
      html += `<div class="table-item-slot empty"></div>`;
    } else {
      const item = itemsMap[itemId] || { name: `Item #${itemId}`, img: "" };
      const iconUrl = item.img ? `${STEAM_CDN}${item.img}` : "";
      html += `
        <div class="table-item-slot" data-tooltip="${item.name}">
          ${iconUrl ? `<img class="item-img" src="${iconUrl}" alt="${item.name}" loading="lazy" decoding="async">` : ""}
        </div>
      `;
    }
  }
  html += `</div>`;

  // 3 Backpack items (26x19px, 2px gap)
  html += `<div class="table-items-backpack">`;
  for (let i = 0; i < 3; i++) {
    const itemId = backpack[i];
    if (!itemId || itemId === 0) {
      html += `<div class="table-item-slot backpack empty"></div>`;
    } else {
      const item = itemsMap[itemId] || { name: `Item #${itemId}`, img: "" };
      const iconUrl = item.img ? `${STEAM_CDN}${item.img}` : "";
      html += `
        <div class="table-item-slot backpack" data-tooltip="${item.name}">
          ${iconUrl ? `<img class="item-img" src="${iconUrl}" alt="${item.name}" loading="lazy" decoding="async">` : ""}
        </div>
      `;
    }
  }
  html += `</div>`;

  html += `</div>`;
  return html;
}

function buildTableNeutralHtml(neutralItemId) {
  if (!neutralItemId || neutralItemId === 0) {
    return `<div class="table-neutral-slot empty"></div>`;
  }
  const item = itemsMap[neutralItemId] || { name: `Item #${neutralItemId}`, img: "" };
  const iconUrl = item.img ? `${STEAM_CDN}${item.img}` : "";
  return `
    <div class="table-neutral-slot" data-tooltip="${item.name}">
      ${iconUrl ? `<img class="item-img" src="${iconUrl}" alt="${item.name}" loading="lazy" decoding="async">` : ""}
    </div>
  `;
}

function buildTableAghsHtml(player) {
  const hasAghs = player?.aghanims_scepter === 1;
  const hasShard = player?.aghanims_shard === 1;

  const scepterImg = hasAghs ? "assets/aghanims/scepter_1.png" : "assets/aghanims/scepter_0.png";
  const scepterTooltip = "Aghanim's Blessing";

  const shardImg = hasShard ? "assets/aghanims/shard_1.png" : "assets/aghanims/shard_0.png";
  const shardTooltip = "Aghanim's Shard";

  return `
    <div class="inv-aghs-stack">
      <div class="upgrade-slot scepter ${hasAghs ? 'lit' : 'unlit'}" data-tooltip="${scepterTooltip}">
        <img src="${scepterImg}" alt="${scepterTooltip}" loading="lazy" decoding="async">
      </div>
      <div class="upgrade-slot shard ${hasShard ? 'lit' : 'unlit'}" data-tooltip="${shardTooltip}">
        <img src="${shardImg}" alt="${shardTooltip}" loading="lazy" decoding="async">
      </div>
    </div>
  `;
}

function buildDraftGrid(players, myHeroId, matchId) {
  if (!players || players.length === 0) return "—";

  const dire = players.filter(p => !p.isRadiant);
  const radiant = players.filter(p => p.isRadiant);
  const ordered = [...dire, ...radiant];

  let html = `<div class="draft-grid">`;
  for (const p of ordered) {
    const hero = heroesMap[p.hero_id] || { localized_name: `Hero ${p.hero_id}`, icon: "" };
    const iconUrl = hero.icon ? `${STEAM_CDN}${hero.icon}` : "";
    const isSelf = p.hero_id === myHeroId;

    html += `
      <img class="draft-icon ${isSelf ? 'self' : ''}" 
           src="${iconUrl}" 
           data-draft-match="${matchId}"
           data-draft-hero="${p.hero_id}"
           loading="lazy" 
           decoding="async" 
           alt="${hero.localized_name}">
    `;
  }
  html += `</div>`;
  return html;
}

function buildPlayerCardHtml(matchId, heroId) {
  const match = matchesMap.get(matchId);
  if (!match || !match.opendota?.players) return "";

  const p = match.opendota.players.find(pl => pl.hero_id === heroId);
  if (!p) return "";

  const hero = heroesMap[p.hero_id] || { localized_name: `Hero #${p.hero_id}`, img: "" };
  const heroImgUrl = hero.img ? `${STEAM_CDN}${hero.img}` : "";
  const faction = p.isRadiant ? "Radiant" : "Dire";
  const accHtml = p.account_id
    ? `<span class="player-card-acc copy-acc-id" data-account-id="${p.account_id}" data-tooltip="Click to copy">ID: ${p.account_id}<span class="copied-toast hidden">Copied!</span></span>`
    : `<span class="player-card-acc anonymous">Anonymous</span>`;

  // 6 main inventory items
  const mainItems = Array.isArray(p.items) ? p.items : [];
  let mainItemsHtml = "";
  for (let i = 0; i < 6; i++) {
    mainItemsHtml += renderItemSlot(mainItems[i]);
  }

  // 3 backpack items (~33% smaller)
  const backpack = Array.isArray(p.backpack) ? p.backpack : [];
  let backpackHtml = "";
  for (let i = 0; i < 3; i++) {
    backpackHtml += renderItemSlot(backpack[i], true);
  }

  // 1 neutral item (circular, no cyan border)
  const neutralHtml = renderItemSlot(p.neutral_item, false, true);

  // Aghanim's Scepter & Shard (Stacked to the right of neutral item)
  const hasAghs = p.aghanims_scepter === 1;
  const hasShard = p.aghanims_shard === 1;
  const hasMoonshard = p.moonshard === 1;

  const scepterImg = hasAghs ? "assets/aghanims/scepter_1.png" : "assets/aghanims/scepter_0.png";
  const scepterTooltip = "Aghanim's Blessing";

  const shardImg = hasShard ? "assets/aghanims/shard_1.png" : "assets/aghanims/shard_0.png";
  const shardTooltip = "Aghanim's Shard";

  const aghsStackHtml = `
    <div class="inv-aghs-stack">
      <div class="upgrade-slot scepter ${hasAghs ? 'lit' : 'unlit'}" data-tooltip="${scepterTooltip}">
        <img src="${scepterImg}" alt="Aghanim's Scepter">
      </div>
      <div class="upgrade-slot shard ${hasShard ? 'lit' : 'unlit'}" data-tooltip="${shardTooltip}">
        <img src="${shardImg}" alt="Aghanim's Shard">
      </div>
    </div>
  `;

  // Optional Moon Shard buff in backpack row (0px box expansion)
  let moonshardHtml = "";
  if (hasMoonshard && itemsMap[247]?.img) {
    moonshardHtml = `
      <div class="buff-slot moonshard" data-tooltip="Moon Shard (Consumed Buff)">
        <img src="${STEAM_CDN}${itemsMap[247].img}" alt="Moon Shard">
      </div>
    `;
  }

  return `
    <div class="player-card">
      <div class="player-card-header">
        ${heroImgUrl ? `<img class="player-card-hero-img" src="${heroImgUrl}" alt="${hero.localized_name}">` : ""}
        <div class="player-card-info">
          <div class="player-card-hero-name">${hero.localized_name}</div>
          <div class="player-card-sub">
            <span class="player-card-faction ${faction.toLowerCase()}">${faction}</span>
            ${accHtml}
          </div>
        </div>
      </div>
      <div class="player-card-body">
        <div class="inv-main-area">
          <div class="inv-main-grid">${mainItemsHtml}</div>
          <div class="inv-neutral-box">${neutralHtml}</div>
          ${aghsStackHtml}
        </div>
        <div class="inv-sub-area">
          <div class="inv-backpack-grid">${backpackHtml}</div>
          ${moonshardHtml}
        </div>
      </div>
    </div>
  `;
}

function renderItemSlot(itemId, isBackpack = false, isNeutral = false) {
  const slotClasses = ["item-slot"];
  if (isBackpack) slotClasses.push("backpack");
  if (isNeutral) slotClasses.push("neutral");

  if (!itemId || itemId === 0) {
    slotClasses.push("empty");
    return `<div class="${slotClasses.join(" ")}"></div>`;
  }

  const item = itemsMap[itemId] || { name: `Item #${itemId}`, img: "" };
  const iconUrl = item.img ? `${STEAM_CDN}${item.img}` : "";

  return `
    <div class="${slotClasses.join(" ")}" data-tooltip="${item.name}">
      ${iconUrl ? `<img class="item-img" src="${iconUrl}" alt="${item.name}">` : ""}
    </div>
  `;
}

function setupTableEventListeners() {
  const table = document.getElementById("matches-table");
  const tooltip = document.getElementById("tooltip");
  const popover = document.getElementById("player-card-popover");

  const HOVER_INTENT_DELAY = 160; // ms: ignores quick swipes across the grid
  let popoverHideTimer = null;
  let popoverOpenTimer = null;
  let activeDraftHero = null;

  function showPopover(target, mid, hid) {
    clearTimeout(popoverHideTimer);
    clearTimeout(popoverOpenTimer);

    activeDraftHero = hid;

    const cardHtml = buildPlayerCardHtml(mid, hid);
    if (!cardHtml) return;

    popover.innerHTML = cardHtml;
    popover.classList.remove("hidden");

    // Position anchored to target icon
    const iconRect = target.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const grid = target.closest(".draft-grid");
    const pad = 6;

    // Check if target is in the top or bottom half of the 2x5 grid
    let preferAbove = false;
    if (grid) {
      const gridRect = grid.getBoundingClientRect();
      const gridCenterY = gridRect.top + gridRect.height / 2;
      preferAbove = (iconRect.top + iconRect.height / 2) < gridCenterY;
    }

    // Horizontal centering & clamping
    let left = iconRect.left + (iconRect.width / 2) - (popRect.width / 2);
    if (left + popRect.width > window.innerWidth - 12) {
      left = window.innerWidth - popRect.width - 12;
    }
    if (left < 12) {
      left = 12;
    }

    // Vertical positioning:
    // Top row opens ABOVE so travel path doesn't cross the bottom row!
    // Bottom row opens BELOW so travel path doesn't cross the top row!
    let top;
    if (preferAbove) {
      top = iconRect.top - popRect.height - pad;
      // If not enough room above, flip below
      if (top < 12) {
        top = iconRect.bottom + pad;
      }
    } else {
      top = iconRect.bottom + pad;
      // If not enough room below, flip above
      if (top + popRect.height > window.innerHeight - 12) {
        top = iconRect.top - popRect.height - pad;
      }
    }

    // Viewport bounds clamp
    if (top < 12) top = 12;
    if (top + popRect.height > window.innerHeight - 12) {
      top = window.innerHeight - popRect.height - 12;
    }

    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  }

  function schedulePopoverHide() {
    clearTimeout(popoverHideTimer);
    clearTimeout(popoverOpenTimer);
    if (!popover.classList.contains("hidden")) {
      popoverHideTimer = setTimeout(() => {
        popover.classList.add("hidden");
        activeDraftHero = null;
      }, 500); // 500ms grace period
    }
  }

  // Popover mouseenter / mouseleave for persistence
  popover.addEventListener("mouseenter", () => {
    clearTimeout(popoverHideTimer);
    clearTimeout(popoverOpenTimer);
  });

  popover.addEventListener("mouseleave", () => {
    schedulePopoverHide();
  });

  // Delegated Copy ID handler (Profile ID, Player Card ID, and Match ID)
  document.addEventListener("click", (e) => {
    const copyTarget = e.target.closest(".copy-acc-id, .copy-id");
    if (!copyTarget) return;

    const textToCopy = copyTarget.dataset.accountId || copyTarget.dataset.mid;
    if (!textToCopy) return;

    navigator.clipboard.writeText(textToCopy).then(() => {
      // Hide hover tooltip so it doesn't collide with the "Copied!" toast
      tooltip.classList.add("hidden");

      const toast = copyTarget.querySelector(".copied-toast");
      if (toast) {
        toast.classList.remove("hidden");
        clearTimeout(copyTarget._toastTimer);
        copyTarget._toastTimer = setTimeout(() => {
          toast.classList.add("hidden");
        }, 1200);
      }
    });
  });

  // Pagination navigation clicks (synced across top and bottom controls)
  document.querySelectorAll(".btn-first").forEach(btn => {
    btn.addEventListener("click", () => {
      if (currentPage > 1) {
        currentPage = 1;
        renderTable();
        scrollToTable();
      }
    });
  });

  document.querySelectorAll(".btn-prev").forEach(btn => {
    btn.addEventListener("click", () => {
      if (currentPage > 1) {
        currentPage--;
        renderTable();
        scrollToTable();
      }
    });
  });

  document.querySelectorAll(".btn-next").forEach(btn => {
    btn.addEventListener("click", () => {
      const totalPages = Math.ceil(allMatches.length / PAGE_SIZE) || 1;
      if (currentPage < totalPages) {
        currentPage++;
        renderTable();
        scrollToTable();
      }
    });
  });

  document.querySelectorAll(".btn-last").forEach(btn => {
    btn.addEventListener("click", () => {
      const totalPages = Math.ceil(allMatches.length / PAGE_SIZE) || 1;
      if (currentPage < totalPages) {
        currentPage = totalPages;
        renderTable();
        scrollToTable();
      }
    });
  });

  // Direct page number jump (enter number to jump, synced across toolbars)
  const handlePageJump = (rawVal) => {
    const totalPages = Math.ceil(allMatches.length / PAGE_SIZE) || 1;
    const val = parseInt(String(rawVal).trim(), 10);
    if (!isNaN(val)) {
      const clamped = Math.max(1, Math.min(val, totalPages));
      if (clamped !== currentPage) {
        currentPage = clamped;
        renderTable();
        scrollToTable();
        return;
      }
    }
    updatePaginationUI(totalPages, allMatches.length);
  };

  document.querySelectorAll(".page-num-input").forEach(input => {
    let isSelecting = false;

    input.addEventListener("focus", () => {
      isSelecting = true;
      setTimeout(() => {
        input.select();
        isSelecting = false;
      }, 0);
    });

    input.addEventListener("mouseup", (e) => {
      if (isSelecting) {
        e.preventDefault();
      }
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handlePageJump(input.value);
        input.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        input.value = currentPage;
        input.blur();
      }
    });

    input.addEventListener("blur", () => {
      handlePageJump(input.value);
    });
  });

  // Draft Grid Hover Events (Table)
  table.addEventListener("mouseover", (e) => {
    const draftTarget = e.target.closest(".draft-icon");
    if (draftTarget && draftTarget.dataset.draftMatch) {
      clearTimeout(popoverHideTimer);
      const mid = Number(draftTarget.dataset.draftMatch);
      const hid = Number(draftTarget.dataset.draftHero);

      // If already showing this hero and card is visible, do nothing
      if (activeDraftHero === hid && !popover.classList.contains("hidden")) {
        return;
      }

      // Always require hover intent delay before opening or switching
      clearTimeout(popoverOpenTimer);
      popoverOpenTimer = setTimeout(() => {
        showPopover(draftTarget, mid, hid);
      }, HOVER_INTENT_DELAY);
    }
  });

  table.addEventListener("mouseout", (e) => {
    const draftTarget = e.target.closest(".draft-icon");
    if (draftTarget) {
      clearTimeout(popoverOpenTimer);
      schedulePopoverHide();
    }
  });

  // Global Tooltip for all [data-tooltip] elements (Hero portraits, items, buffs, copy buttons)
  document.addEventListener("mouseover", (e) => {
    const target = e.target.closest("[data-tooltip]");
    if (target) {
      // If the "Copied!" toast is actively showing, suppress the hover tooltip
      const activeToast = target.querySelector(".copied-toast:not(.hidden)");
      if (activeToast) return;

      tooltip.textContent = target.dataset.tooltip;
      tooltip.classList.remove("hidden");
    }
  });

  document.addEventListener("mousemove", (e) => {
    if (!tooltip.classList.contains("hidden")) {
      tooltip.style.left = `${e.clientX + 10}px`;
      tooltip.style.top = `${e.clientY + 12}px`;
    }
  });

  document.addEventListener("mouseout", (e) => {
    const target = e.target.closest("[data-tooltip]");
    if (target) {
      tooltip.classList.add("hidden");
    }
  });
}




document.addEventListener("DOMContentLoaded", init);
