// ================= 미국 동부시간(ET) 세션 시계 & 영업일 헬퍼 =================
function toDateKey(yyyy, mm, dd) {
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function isUSTradingDayUTC(utcMs) {
    const dt = new Date(utcMs);
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) return false;
    const key = toDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    return !US_MARKET_HOLIDAYS.has(key);
}

function getNYParts(dateObj) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric', month: '2-digit', day: '2-digit',
        weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
    }).formatToParts(dateObj);
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    let hr = parseInt(map.hour, 10);
    if (hr === 24) hr = 0;
    return {
        yyyy: parseInt(map.year, 10),
        mm: parseInt(map.month, 10),
        dd: parseInt(map.day, 10),
        dow: wdMap[map.weekday] ?? 0,
        hour: hr,
        minute: parseInt(map.minute, 10),
        second: parseInt(map.second, 10)
    };
}

function getNYTimeUTC(yyyy, mm, dd, hourET = 16, minET = 0) {
    const probe = new Date(Date.UTC(yyyy, mm - 1, dd, 18, 0, 0));
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        timeZoneName: 'shortOffset'
    }).formatToParts(probe);
    const tzPart = parts.find(p => p.type === 'timeZoneName');
    let offsetHours = -5;
    if (tzPart && tzPart.value) {
        const m = tzPart.value.match(/GMT([+-]\d+)/);
        if (m) offsetHours = parseInt(m[1], 10);
    }
    return new Date(Date.UTC(yyyy, mm - 1, dd, hourET - offsetHours, minET, 0));
}

function getNYCloseUTC(yyyy, mm, dd) {
    return getNYTimeUTC(yyyy, mm, dd, 16, 0);
}

function getSessionClockState() {
    const now = new Date();
    const ny = getNYParts(now);
    const mins = ny.hour * 60 + ny.minute;
    const todayNoonUTC = Date.UTC(ny.yyyy, ny.mm - 1, ny.dd, 12, 0, 0);
    const isTodayTrading = isUSTradingDayUTC(todayNoonUTC);
    const isRegularOpen = isTodayTrading && mins >= (9 * 60 + 30) && mins <= (16 * 60 + 15);

    let anchorMs = todayNoonUTC;
    if (!isTodayTrading || mins > (16 * 60 + 15)) {
        anchorMs += 86400000;
        while (!isUSTradingDayUTC(anchorMs)) {
            anchorMs += 86400000;
        }
    }

    if (clockMode === 'realtime') {
        return {
            evalTimeMs: now.getTime(),
            isRegularOpen,
            nyNow: ny,
            anchorSessionNoonMs: anchorMs,
            badgeText: "실시간 시계",
            badgeStyle: "bg-zinc-900 text-zinc-300 border-zinc-700"
        };
    }

    if (isRegularOpen) {
        const delayedMs = now.getTime() - 15 * 60 * 1000;
        const openTodayMs = getNYTimeUTC(ny.yyyy, ny.mm, ny.dd, 9, 30).getTime();
        return {
            evalTimeMs: Math.max(openTodayMs, delayedMs),
            isRegularOpen: true,
            nyNow: ny,
            anchorSessionNoonMs: anchorMs,
            badgeText: "정규장 (15m 동기화)",
            badgeStyle: "bg-emerald-950/40 text-emerald-400 border-emerald-800/60"
        };
    }

    let prevSessionMs = todayNoonUTC;
    if (!isTodayTrading || mins < (9 * 60 + 30)) {
        prevSessionMs -= 86400000;
        while (!isUSTradingDayUTC(prevSessionMs)) {
            prevSessionMs -= 86400000;
        }
    }
    const prevDt = new Date(prevSessionMs);
    const cy = prevDt.getUTCFullYear();
    const cm = prevDt.getUTCMonth() + 1;
    const cd = prevDt.getUTCDate();
    const closeDt = getNYTimeUTC(cy, cm, cd, 16, 0);

    return {
        evalTimeMs: closeDt.getTime(),
        isRegularOpen: false,
        nyNow: ny,
        anchorSessionNoonMs: anchorMs,
        badgeText: `휴장 고정 (${cm}/${cd} 마감)`,
        badgeStyle: "bg-zinc-900 text-amber-400/90 border-zinc-800"
    };
}

function calcSessionDTE(anchorNoonMs, expY, expM, expD) {
    const expNoonMs = Date.UTC(expY, expM - 1, expD, 12, 0, 0);
    if (expNoonMs <= anchorNoonMs) return 0;
    let dte = 0;
    let cur = anchorNoonMs + 86400000;
    while (cur <= expNoonMs) {
        if (isUSTradingDayUTC(cur)) dte++;
        cur += 86400000;
    }
    return dte;
}

// ================= 크립토 24/7 연속 정산 시계 (08:00 UTC / 17:00 KST) =================
function getCryptoSettlementClockState(nowMs = Date.now()) {
    const dt = new Date(nowMs);
    const utcY = dt.getUTCFullYear();
    const utcM = dt.getUTCMonth();
    const utcD = dt.getUTCDate();
    const utcH = dt.getUTCHours();

    let nextSettleMs = Date.UTC(utcY, utcM, utcD, 8, 0, 0);
    if (nowMs >= nextSettleMs) {
        nextSettleMs += 86400000;
    }
    const remMs = Math.max(0, nextSettleMs - nowMs);
    const remHrs = Math.floor(remMs / 3600000);
    const remMins = Math.floor((remMs % 3600000) / 60000);

    // 07:00~08:00 UTC (16:00~17:00 KST): 데리빗 정산 1시간 전 Block RFQ 하드캡 즉시 공시 구간
    const isFinalHourImmediate = (utcH === 7);

    if (isFinalHourImmediate) {
        return {
            evalTimeMs: nowMs,
            nextSettleMs,
            remHrs,
            remMins,
            isFinalHourImmediate: true,
            badgeText: `16~17시 KST 블록 즉시공시 (정산 -${remMins}m)`,
            badgeStyle: "bg-teal-950/50 text-teal-300 border-teal-700/70"
        };
    }

    return {
        evalTimeMs: nowMs,
        nextSettleMs,
        remHrs,
        remMins,
        isFinalHourImmediate: false,
        badgeText: `24/7 연속 · 17시 정산 -${remHrs}h ${String(remMins).padStart(2, '0')}m`,
        badgeStyle: "bg-zinc-900 text-amber-300/90 border-zinc-700"
    };
}

// ================= 블랙-숄즈-머튼 (미국 주식) & Black-76 (크립토) 연산기 =================
function norm_pdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2.0 * Math.PI); }
function norm_cdf(x) {
    let sign = 1;
    if (x < 0) { sign = -1; x = -x; }
    let t = 1.0 / (1.0 + 0.3275911 * x);
    let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * norm_pdf(x);
    return sign === 1 ? y : 1.0 - y;
}

function getDealerMultiplier(isCall) {
    if (dealerMode === 'momentum') return -1.0;
    return isCall ? 1.0 : -1.0;
}

function getCryptoDealerMultiplier(isCall, modeOverride = null) {
    const m = modeOverride || cryptoDealerMode;
    if (m === 'squeeze') return -1.0;
    return isCall ? 1.0 : -1.0;
}

function calc_bsm_fast(S, K, T, r, q, iv, isCall) {
    if (S <= 0 || K <= 0 || T <= 0) return { delta: 0, gamma: 0 };
    let discQ = Math.exp(-q * T);
    if (iv <= 0.001) {
        let intrinsicDelta = isCall ? (S > K ? discQ : 0) : (S < K ? -discQ : 0);
        return { delta: intrinsicDelta, gamma: 0 };
    }
    let sqrtT = Math.sqrt(T);
    let d1 = (Math.log(S / K) + (r - q + 0.5 * iv * iv) * T) / (iv * sqrtT);
    let gamma = (discQ * norm_pdf(d1)) / (S * iv * sqrtT);
    let delta = isCall ? discQ * norm_cdf(d1) : discQ * (norm_cdf(d1) - 1.0);
    return { delta, gamma };
}

function calc_bsm_advanced(S, K, T, r, q, iv, isCall) {
    if (S <= 0 || K <= 0 || T <= 0) {
        return { delta: 0, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0 };
    }
    let discQ = Math.exp(-q * T);
    if (iv <= 0.001) {
        let intrinsicDelta = isCall ? (S > K ? discQ : 0) : (S < K ? -discQ : 0);
        return { delta: intrinsicDelta, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0 };
    }
    let discR = Math.exp(-r * T);
    let sqrtT = Math.sqrt(T);
    let d1 = (Math.log(S / K) + (r - q + 0.5 * iv * iv) * T) / (iv * sqrtT);
    let d2 = d1 - iv * sqrtT;
    let pdf1 = norm_pdf(d1);
    let cdf1 = norm_cdf(d1);
    let cdf2 = norm_cdf(d2);

    let gamma = (discQ * pdf1) / (S * iv * sqrtT);
    let delta = isCall ? discQ * cdf1 : discQ * (cdf1 - 1.0);
    let vega = (S * discQ * pdf1 * sqrtT) / 100.0;

    let thetaAnnual = isCall
        ? (-(S * discQ * pdf1 * iv) / (2 * sqrtT) - r * K * discR * cdf2 + q * S * discQ * cdf1)
        : (-(S * discQ * pdf1 * iv) / (2 * sqrtT) + r * K * discR * norm_cdf(-d2) - q * S * discQ * norm_cdf(-d1));
    let theta = thetaAnnual / 365.0;

    let vanna = (-discQ * pdf1 * d2 / iv) / 100.0;

    let charmCore = discQ * pdf1 * ((2 * (r - q) * T - d2 * iv * sqrtT) / (2 * T * iv * sqrtT));
    let charmAnnual = isCall
        ? (-q * discQ * cdf1 + charmCore)
        : (q * discQ * norm_cdf(-d1) + charmCore);
    let charm = -charmAnnual / 365.0;

    return { delta, gamma, theta, vega, vanna, charm };
}

// Black-76 선도가(F) 기반 크립토 옵션 연산기 (인버스 코인 담보 마진 델타 보정 지원)
function calc_black76_fast(F, K, T, iv, isCall, isInverse = true, useInvDeltaAdj = true) {
    if (F <= 0 || K <= 0 || T <= 0) return { delta: 0, gamma: 0, bsDelta: 0 };
    if (iv <= 0.001) {
        const bsD = isCall ? (F > K ? 1 : 0) : (F < K ? -1 : 0);
        const invD = (isInverse && useInvDeltaAdj)
            ? (isCall ? (F > K ? K / F : 0) : (F < K ? -K / F : 0))
            : bsD;
        return { delta: invD, gamma: 0, bsDelta: bsD };
    }
    const sqrtT = Math.sqrt(T);
    const d1 = (Math.log(F / K) + 0.5 * iv * iv * T) / (iv * sqrtT);
    const d2 = d1 - iv * sqrtT;
    const pdf1 = norm_pdf(d1);
    const cdf1 = norm_cdf(d1);
    const gamma = pdf1 / (F * iv * sqrtT);
    const bsDelta = isCall ? cdf1 : (cdf1 - 1.0);

    // 인버스 옵션 순 코인 델타: Δ_BS - (V_USD / F) = ±(K / F) * N(±d2)
    let delta = bsDelta;
    if (isInverse && useInvDeltaAdj) {
        delta = isCall ? ((K / F) * norm_cdf(d2)) : (-(K / F) * norm_cdf(-d2));
    }
    return { delta, gamma, bsDelta };
}

function calc_black76_advanced(F, K, T, iv, isCall, isInverse = true, useInvDeltaAdj = true) {
    if (F <= 0 || K <= 0 || T <= 0) {
        return { delta: 0, bsDelta: 0, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0 };
    }
    if (iv <= 0.001) {
        const bsD = isCall ? (F > K ? 1 : 0) : (F < K ? -1 : 0);
        const invD = (isInverse && useInvDeltaAdj)
            ? (isCall ? (F > K ? K / F : 0) : (F < K ? -K / F : 0))
            : bsD;
        return { delta: invD, bsDelta: bsD, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0 };
    }

    const sqrtT = Math.sqrt(T);
    const d1 = (Math.log(F / K) + 0.5 * iv * iv * T) / (iv * sqrtT);
    const d2 = d1 - iv * sqrtT;
    const pdf1 = norm_pdf(d1);
    const cdf1 = norm_cdf(d1);

    const gamma = pdf1 / (F * iv * sqrtT);
    const bsDelta = isCall ? cdf1 : (cdf1 - 1.0);
    const delta = (isInverse && useInvDeltaAdj)
        ? (isCall ? ((K / F) * norm_cdf(d2)) : (-(K / F) * norm_cdf(-d2)))
        : bsDelta;

    const vega = (F * pdf1 * sqrtT) / 100.0;
    const theta = -(F * pdf1 * iv) / (2.0 * sqrtT * 365.0);
    const vanna = (-pdf1 * d2 / iv) / 100.0;
    const charm = (pdf1 * d2) / (2.0 * T * 365.0);

    return { delta, bsDelta, gamma, theta, vega, vanna, charm };
}

// ================= 누락 IV 선형 보간기 및 ATM IV =================
function interpolateMissingIVs(optionsList, fallbackIvDec) {
    const groups = {};
    for (let i = 0; i < optionsList.length; i++) {
        const o = optionsList[i];
        const key = `${o.expStr}_${o.isCall ? 'C' : 'P'}`;
        if (!groups[key]) groups[key] = [];
        groups[key].push(o);
    }

    const defaultIv = fallbackIvDec > 0.01 ? fallbackIvDec : 0.22;

    Object.values(groups).forEach(arr => {
        arr.sort((a, b) => a.strike - b.strike);
        const validIdx = [];
        for (let i = 0; i < arr.length; i++) {
            if (arr[i].iv > 0.005) validIdx.push(i);
        }
        if (validIdx.length === 0) {
            arr.forEach(o => { if (o.oi > 0 || o.vol > 0) o.iv = defaultIv; });
            return;
        }
        let ptr = 0;
        for (let i = 0; i < arr.length; i++) {
            if (arr[i].iv > 0.005) continue;
            if (arr[i].oi <= 0 && arr[i].vol <= 0) continue;

            while (ptr < validIdx.length && validIdx[ptr] < i) ptr++;

            if (ptr === 0) {
                arr[i].iv = arr[validIdx[0]].iv;
            } else if (ptr >= validIdx.length) {
                arr[i].iv = arr[validIdx[validIdx.length - 1]].iv;
            } else {
                const left = arr[validIdx[ptr - 1]];
                const right = arr[validIdx[ptr]];
                const span = right.strike - left.strike;
                const w = span > 0 ? (arr[i].strike - left.strike) / span : 0.5;
                arr[i].iv = left.iv + w * (right.iv - left.iv);
            }
            arr[i].ivInterpolated = true;
        }
    });
}

function computeAtmIv30(parsedList, expMap, spotRef, evalTimeMs) {
    if (!spotRef || spotRef <= 0) return 0;
    const exps = Object.values(expMap)
        .map(e => ({ ...e, dte: (e.dt.getTime() - evalTimeMs) / (1000 * 3600 * 24) }))
        .filter(e => e.dte >= 5 && e.dte <= 75)
        .sort((a, b) => Math.abs(a.dte - 30) - Math.abs(b.dte - 30));

    if (exps.length === 0) return 0;
    const targetExp = exps[0].expStr;
    const nearAtm = parsedList
        .filter(o => o.expStr === targetExp && o.iv > 0.01 && Math.abs(o.strike - spotRef) / spotRef < 0.03)
        .sort((a, b) => Math.abs(a.strike - spotRef) - Math.abs(b.strike - spotRef))
        .slice(0, 4);

    if (nearAtm.length === 0) return 0;
    const avgIv = nearAtm.reduce((acc, o) => acc + o.iv, 0) / nearAtm.length;
    return avgIv * 100.0;
}

function computeCryptoAtmIvDays(parsedList, expMap, spotRef, evalTimeMs, targetDays = 7) {
    if (!spotRef || spotRef <= 0) return 0;
    const candidates = Object.values(expMap)
        .map(e => ({ ...e, dteDays: (e.dt.getTime() - evalTimeMs) / 86400000 }))
        .filter(e => e.dteDays >= 0.25 && e.dteDays <= Math.max(90, targetDays * 3))
        .sort((a, b) => a.dteDays - b.dteDays);

    if (candidates.length === 0) return 0;

    const getExpAtmIv = (expStr, fwdRef) => {
        const refP = fwdRef > 0 ? fwdRef : spotRef;
        const near = parsedList
            .filter(o => o.expStr === expStr && o.iv > 0.01 && !o.ivInterpolated)
            .sort((a, b) => Math.abs(a.strike - refP) - Math.abs(b.strike - refP))
            .slice(0, 4);
        if (near.length === 0) return 0;
        return (near.reduce((acc, o) => acc + o.iv, 0) / near.length) * 100.0;
    };

    let lower = null, upper = null;
    for (const c of candidates) {
        if (c.dteDays <= targetDays) lower = c;
        if (c.dteDays >= targetDays && !upper) upper = c;
    }

    if (lower && upper && lower.expStr !== upper.expStr) {
        const iv1 = getExpAtmIv(lower.expStr, lower.forwardPrice);
        const iv2 = getExpAtmIv(upper.expStr, upper.forwardPrice);
        if (iv1 > 0 && iv2 > 0) {
            const t1 = lower.dteDays, t2 = upper.dteDays;
            const var1 = iv1 * iv1 * t1;
            const var2 = iv2 * iv2 * t2;
            const w = (targetDays - t1) / (t2 - t1);
            const interpVar = (var1 + w * (var2 - var1)) / targetDays;
            return interpVar > 0 ? Math.sqrt(interpVar) : iv1;
        }
    }

    const closest = candidates.slice().sort((a, b) => Math.abs(a.dteDays - targetDays) - Math.abs(b.dteDays - targetDays))[0];
    return closest ? getExpAtmIv(closest.expStr, closest.forwardPrice) : 0;
}

// ================= 심볼 파서 (OCC / Deribit / OKX / Bybit) =================
function parseOccSymbol(occStr) {
    if (!occStr) return null;
    let clean = occStr.trim().replace(/\s+/g, '');
    let m = clean.match(/^([A-Z0-9._]+?)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
    if (!m) return null;
    let yyyy = 2000 + parseInt(m[2], 10);
    let mm = parseInt(m[3], 10);
    let dd = parseInt(m[4], 10);
    let expStr = toDateKey(yyyy, mm, dd);
    let isCall = (m[5] === 'C');
    let strike = parseInt(m[6], 10) / 1000.0;
    return { expStr, yyyy, mm, dd, isCall, strike };
}

function parseDeribitInstrument(instName) {
    if (!instName) return null;
    const m = instName.trim().match(/^([A-Z]+(?:_USDC)?)-(\d{1,2})([A-Z]{3})(\d{2})-([0-9d.]+)-(C|P)$/);
    if (!m) return null;
    const rawPrefix = m[1];
    const isUsdc = rawPrefix.endsWith("_USDC");
    const baseAsset = isUsdc ? rawPrefix.slice(0, -5) : rawPrefix;
    const dd = parseInt(m[2], 10);
    const mm = DERIBIT_MONTH_MAP[m[3]];
    if (!mm) return null;
    const yyyy = 2000 + parseInt(m[4], 10);
    const strike = parseFloat(m[5].replace('d', '.'));
    if (isNaN(strike) || strike <= 0) return null;
    const isCall = (m[6] === 'C');
    const expStr = toDateKey(yyyy, mm, dd);
    const expUtcMs = Date.UTC(yyyy, mm - 1, dd, 8, 0, 0);

    return {
        baseAsset,
        isInverse: !isUsdc,
        isUsdc,
        expStr,
        yyyy,
        mm,
        dd,
        expUtcMs,
        strike,
        isCall
    };
}

function parseOkxOptionInstId(instId) {
    if (!instId) return null;
    const m = instId.trim().match(/^(BTC|ETH)-USD-(\d{2})(\d{2})(\d{2})-(\d+(?:\.\d+)?)-(C|P)$/);
    if (!m) return null;
    const baseAsset = m[1];
    const yyyy = 2000 + parseInt(m[2], 10);
    const mm = parseInt(m[3], 10);
    const dd = parseInt(m[4], 10);
    const strike = parseFloat(m[5]);
    const isCall = (m[6] === 'C');
    const expStr = toDateKey(yyyy, mm, dd);
    return { baseAsset, expStr, yyyy, mm, dd, strike, isCall };
}

function parseBybitOptionSymbol(sym) {
    if (!sym) return null;
    const m = sym.trim().match(/^(BTC|ETH)-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:\.\d+)?)-(C|P)(?:-(USDT|USDC))?$/);
    if (!m) return null;
    const baseAsset = m[1];
    const dd = parseInt(m[2], 10);
    const mm = DERIBIT_MONTH_MAP[m[3]];
    if (!mm) return null;
    const yyyy = 2000 + parseInt(m[4], 10);
    const strike = parseFloat(m[5]);
    const isCall = (m[6] === 'C');
    const expStr = toDateKey(yyyy, mm, dd);
    return { baseAsset, expStr, yyyy, mm, dd, strike, isCall };
}

// ================= 4-Tier 만기 분류기 (미국 주식 3번째 금요일 / 크립토 마지막 금요일) =================
function getThirdFridayDay(yyyy, mm) {
    let firstDay = new Date(Date.UTC(yyyy, mm - 1, 1)).getUTCDay();
    let firstFriday = 1 + ((5 - firstDay + 7) % 7);
    return firstFriday + 14;
}

function isStandardMonthlyOpEx(yyyy, mm, dd) {
    const thirdFri = getThirdFridayDay(yyyy, mm);
    const friKey = toDateKey(yyyy, mm, thirdFri);
    if (US_MARKET_HOLIDAYS.has(friKey)) {
        return dd === (thirdFri - 1);
    }
    return dd === thirdFri;
}

function getLastFridayDay(yyyy, mm) {
    const lastDate = new Date(Date.UTC(yyyy, mm, 0));
    const lastDay = lastDate.getUTCDate();
    const dow = lastDate.getUTCDay();
    const diff = (dow - 5 + 7) % 7;
    return lastDay - diff;
}

function isCryptoMonthlyOpEx(yyyy, mm, dd) {
    return dd === getLastFridayDay(yyyy, mm);
}

function isCryptoQuarterlyOpEx(yyyy, mm, dd) {
    return (mm === 3 || mm === 6 || mm === 9 || mm === 12) && isCryptoMonthlyOpEx(yyyy, mm, dd);
}

function detectListingCadence(activeExps, anchorNoonMs) {
    const near = activeExps.filter(e => {
        const diffDays = (Date.UTC(e.yyyy, e.mm - 1, e.dd, 12, 0, 0) - anchorNoonMs) / 86400000;
        return diffDays >= 0 && diffDays <= 21;
    });
    let hasTueThu = false;
    let hasMonWed = false;

    near.forEach(e => {
        const dow = new Date(Date.UTC(e.yyyy, e.mm - 1, e.dd, 12, 0, 0)).getUTCDay();
        const nextFriKey = toDateKey(e.yyyy, e.mm, e.dd + 1);
        const isHolidayShiftedThu = (dow === 4 && US_MARKET_HOLIDAYS.has(nextFriKey));

        if (dow === 2 || (dow === 4 && !isHolidayShiftedThu)) hasTueThu = true;
        if (dow === 1 || dow === 3) hasMonWed = true;
    });

    if (hasTueThu) return { type: 'daily', badge: '주 5일 데일리', style: 'bg-zinc-900 text-[#eab308] border-zinc-700' };
    if (hasMonWed) return { type: 'triweekly', badge: '월·수·금 위클리', style: 'bg-zinc-900 text-[#eab308] border-zinc-700' };
    return { type: 'weekly', badge: '금요일 위클리', style: 'bg-zinc-900 text-[#eab308] border-zinc-700' };
}

function selectFourTiers(expMap, clockState) {
    const nowRealMs = Date.now();
    const dayNames = ['일','월','화','수','목','금','토'];

    let allExps = Object.values(expMap).sort((a, b) => a.dt.getTime() - b.dt.getTime());
    let activeExps = allExps.filter(e => e.dt.getTime() > nowRealMs - 1800 * 1000);
    if (activeExps.length === 0) activeExps = allExps;
    if (activeExps.length === 0) return null;

    const cadenceInfo = detectListingCadence(activeExps, clockState.anchorSessionNoonMs);

    const decorate = (e) => {
        const dowIdx = new Date(Date.UTC(e.yyyy, e.mm - 1, e.dd, 12, 0, 0)).getUTCDay();
        const dowKor = dayNames[dowIdx];
        const dte = calcSessionDTE(clockState.anchorSessionNoonMs, e.yyyy, e.mm, e.dd);
        const isMonthly = isStandardMonthlyOpEx(e.yyyy, e.mm, e.dd);

        let dteStr = "";
        if (dte === 0) {
            dteStr = clockState.isRegularOpen ? "당일 0DTE" : "개장시 0DTE";
        } else {
            dteStr = `${dte}DTE`;
        }
        return { ...e, dowKor, dte, isMonthly, desc: `${e.mm}/${e.dd}(${dowKor}) · ${dteStr}` };
    };

    const decoratedList = activeExps.map(decorate);
    const frontMonthly = decoratedList.find(e => e.isMonthly) || null;

    const exp0 = decoratedList[0];
    const exp1 = decoratedList.length > 1 ? decoratedList[1] : decoratedList[0];
    const usedSet = new Set([exp0.expStr, exp1.expStr]);

    const remainingMonthlies = decoratedList.filter(e => e.isMonthly && !usedSet.has(e.expStr) && e.dt.getTime() > exp0.dt.getTime());

    let expM = null;
    if (remainingMonthlies.length > 0) {
        expM = remainingMonthlies[0];
    } else {
        const fallbackAfter1 = decoratedList.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > exp1.dt.getTime());
        expM = fallbackAfter1.length > 0 ? fallbackAfter1[0] : exp1;
    }
    usedSet.add(expM.expStr);

    let expNM = null;
    const monthliesAfterM = remainingMonthlies.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > expM.dt.getTime());
    if (monthliesAfterM.length > 0) {
        expNM = monthliesAfterM[0];
    } else {
        const fallbackAfterM = decoratedList.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > expM.dt.getTime());
        expNM = fallbackAfterM.length > 0 ? fallbackAfterM[0] : expM;
    }

    const buildSlot0Label = (e) => {
        if (e.isMonthly) {
            if (e.dte === 0) return `당월물 · 0DTE (${e.mm}월 OpEx)`;
            if (cadenceInfo.type === 'weekly') return `당월물 · 당주 (${e.mm}월 OpEx · ${e.dte}DTE)`;
            return `당월물 · 최근접 (${e.mm}월 OpEx · ${e.dte}DTE)`;
        }
        if (e.dte === 0) return `최근접물 (0DTE)`;
        if (cadenceInfo.type === 'weekly') return `당주 위클리 (${e.dte}DTE)`;
        return `최근접물 (${e.dowKor}·${e.dte}DTE)`;
    };

    const buildSlot1Label = (e) => {
        if (e.isMonthly) {
            const isFront = !frontMonthly || frontMonthly.expStr === e.expStr;
            const mTitle = isFront ? '당월물' : '차월물';
            if (cadenceInfo.type === 'daily' && e.dte === 1) return `${mTitle} · 1DTE (${e.mm}월 OpEx)`;
            if (cadenceInfo.type === 'weekly') return `${mTitle} · 차주 (${e.mm}월 OpEx · ${e.dte}DTE)`;
            return `${mTitle} · 차근접 (${e.mm}월 OpEx · ${e.dte}DTE)`;
        }
        if (cadenceInfo.type === 'daily' && e.dte === 1) return `차근접물 (1DTE)`;
        if (cadenceInfo.type === 'weekly') return `차주 위클리 (${e.dte}DTE)`;
        return `차근접물 (${e.dowKor}·${e.dte}DTE)`;
    };

    const isFrontMonthlyAlreadyInShortSlots = frontMonthly && (frontMonthly.expStr === exp0.expStr || frontMonthly.expStr === exp1.expStr);

    const buildSlotMLabel = (e) => {
        if (!e.isMonthly) return `중기물 (${e.mm}/${e.dd} · ${e.dte}DTE)`;
        return isFrontMonthlyAlreadyInShortSlots
            ? `차월물 (${e.mm}월 OpEx)`
            : `당월물 (${e.mm}월 OpEx)`;
    };

    const buildSlotNMLabel = (e) => {
        if (!e.isMonthly) return `원월물 (${e.mm}/${e.dd} · ${e.dte}DTE)`;
        return isFrontMonthlyAlreadyInShortSlots
            ? `차차월물 (${e.mm}월 OpEx)`
            : `차월물 (${e.mm}월 OpEx)`;
    };

    return {
        cadenceInfo,
        exp0,
        exp1,
        expM,
        expNM,
        labels: {
            l0: buildSlot0Label(exp0),
            l1: buildSlot1Label(exp1),
            lM: buildSlotMLabel(expM),
            lNM: buildSlotNMLabel(expNM)
        }
    };
}

function selectCryptoFourTiers(expMap, nowMs = Date.now()) {
    const dayNames = ['일','월','화','수','목','금','토'];
    let allExps = Object.values(expMap).sort((a, b) => a.dt.getTime() - b.dt.getTime());
    let activeExps = allExps.filter(e => e.dt.getTime() > nowMs + 60 * 1000);
    if (activeExps.length === 0) activeExps = allExps;
    if (activeExps.length === 0) return null;

    const decorate = (e) => {
        const dowIdx = new Date(Date.UTC(e.yyyy, e.mm - 1, e.dd, 12, 0, 0)).getUTCDay();
        const dowKor = dayNames[dowIdx];
        const remHrs = Math.max(0, (e.dt.getTime() - nowMs) / 3600000);
        const dteFloat = remHrs / 24.0;
        const dte = remHrs <= 24 ? 0 : Math.round(dteFloat);
        const isMonthly = isCryptoMonthlyOpEx(e.yyyy, e.mm, e.dd);
        const isQuarterly = isCryptoQuarterlyOpEx(e.yyyy, e.mm, e.dd);

        const timeLabel = remHrs <= 36
            ? `${remHrs.toFixed(1)}h 남음`
            : `${dteFloat.toFixed(1)}일 (${dte}DTE)`;

        return {
            ...e,
            dowKor,
            remHrs,
            dte,
            isMonthly,
            isQuarterly,
            desc: `${e.mm}/${e.dd}(${dowKor}) 17:00 · ${timeLabel}`
        };
    };

    const decorated = activeExps.map(decorate);
    const frontMonthly = decorated.find(e => e.isMonthly) || null;

    const exp0 = decorated[0];
    const exp1 = decorated.length > 1 ? decorated[1] : decorated[0];
    const usedSet = new Set([exp0.expStr, exp1.expStr]);

    const remainingMonthlies = decorated.filter(e => e.isMonthly && !usedSet.has(e.expStr) && e.dt.getTime() > exp0.dt.getTime());
    let expM = null;
    if (remainingMonthlies.length > 0) {
        expM = remainingMonthlies[0];
    } else {
        const fb1 = decorated.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > exp1.dt.getTime());
        expM = fb1.length > 0 ? fb1[0] : exp1;
    }
    usedSet.add(expM.expStr);

    const monthliesAfterM = remainingMonthlies.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > expM.dt.getTime());
    let expNM = null;
    if (monthliesAfterM.length > 0) {
        expNM = monthliesAfterM[0];
    } else {
        const fbM = decorated.filter(e => !usedSet.has(e.expStr) && e.dt.getTime() > expM.dt.getTime());
        expNM = fbM.length > 0 ? fbM[0] : expM;
    }

    const opexTypeStr = (e) => e.isQuarterly ? `${e.mm}월 분기 OpEx` : `${e.mm}월 말일 OpEx`;
    const isFrontMonthlyInShort = frontMonthly && (frontMonthly.expStr === exp0.expStr || frontMonthly.expStr === exp1.expStr);

    const l0 = exp0.isMonthly
        ? `당월물 · 0DTE (${opexTypeStr(exp0)})`
        : (exp0.remHrs <= 26 ? `최근접 데일리 (0DTE)` : `최근접물 (${exp0.dowKor}·${exp0.dte}DTE)`);

    const l1 = exp1.isMonthly
        ? `${(!frontMonthly || frontMonthly.expStr === exp1.expStr) ? '당월물' : '차월물'} · 1DTE (${opexTypeStr(exp1)})`
        : (exp1.remHrs <= 52 ? `차근접 데일리 (1DTE)` : `차근접물 (${exp1.dowKor}·${exp1.dte}DTE)`);

    const lM = expM.isMonthly
        ? `${isFrontMonthlyInShort ? '차월물' : '당월 말일물'} (${opexTypeStr(expM)})`
        : `중기물 (${expM.mm}/${expM.dd} · ${expM.dte}DTE)`;

    const lNM = expNM.isMonthly
        ? `${isFrontMonthlyInShort ? '차차월·분기물' : '차월·분기물'} (${opexTypeStr(expNM)})`
        : `원월물 (${expNM.mm}/${expNM.dd} · ${expNM.dte}DTE)`;

    return {
        cadenceInfo: {
            type: 'crypto247',
            badge: '연중무휴 24/7 (17:00 KST 만기)',
            style: activeMarketSection === 'eth'
                ? 'bg-zinc-900 text-teal-300 border-teal-800/60'
                : 'bg-zinc-900 text-amber-400 border-amber-800/60'
        },
        exp0,
        exp1,
        expM,
        expNM,
        labels: { l0, l1, lM, lNM }
    };
}
