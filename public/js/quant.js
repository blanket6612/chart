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
            badgeStyle: "bg-zinc-900 text-zinc-200 border-zinc-700"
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
            badgeStyle: "bg-emerald-950/50 text-emerald-300 border-emerald-700/70"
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
        badgeStyle: "bg-zinc-900 text-amber-300 border-zinc-700"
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
            badgeStyle: "bg-teal-950/60 text-teal-200 border-teal-700/70"
        };
    }

    return {
        evalTimeMs: nowMs,
        nextSettleMs,
        remHrs,
        remMins,
        isFinalHourImmediate: false,
        badgeText: `24/7 연속 · 17시 정산 -${remHrs}h ${String(remMins).padStart(2, '0')}m`,
        badgeStyle: "bg-zinc-900 text-amber-300 border-zinc-700"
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
        return { delta: 0, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0, vomma: 0 };
    }
    let discQ = Math.exp(-q * T);
    if (iv <= 0.001) {
        let intrinsicDelta = isCall ? (S > K ? discQ : 0) : (S < K ? -discQ : 0);
        return { delta: intrinsicDelta, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0, vomma: 0 };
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

    let vomma = (iv >= 0.01) ? (vega * d1 * d2) / (iv * 100.0) : 0;

    return { delta, gamma, theta, vega, vanna, charm, vomma };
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
        return { delta: 0, bsDelta: 0, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0, vomma: 0 };
    }
    if (iv <= 0.001) {
        const bsD = isCall ? (F > K ? 1 : 0) : (F < K ? -1 : 0);
        const invD = (isInverse && useInvDeltaAdj)
            ? (isCall ? (F > K ? K / F : 0) : (F < K ? -K / F : 0))
            : bsD;
        return { delta: invD, bsDelta: bsD, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0, vomma: 0 };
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
    const vomma = (iv >= 0.01) ? (vega * d1 * d2) / (iv * 100.0) : 0;

    return { delta, bsDelta, gamma, theta, vega, vanna, charm, vomma };
}

// ================= 누락 IV 선형 보간기 및 총분산(Total-Variance) ATM IV =================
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
        const cleanIdx = [];
        const broadIdx = [];
        for (let i = 0; i < arr.length; i++) {
            const ivVal = arr[i].iv;
            if (ivVal > 0.005 && ivVal < 5.0) {
                broadIdx.push(i);
                if (ivVal < 4.5 && arr[i].isCleanQuote !== false) {
                    cleanIdx.push(i);
                }
            }
        }
        const validIdx = cleanIdx.length >= 3 ? cleanIdx : broadIdx;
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

// Cboe 총분산(Total Variance = σ²·T) 선형 보간 기반 고정 만기 ATM IV (US 주식·ETF)
function computeUsFixedTenorAtmIv(parsedList, expMap, spotRef, evalTimeMs, targetDays = 30) {
    if (!spotRef || spotRef <= 0) return 0;
    const candidates = Object.values(expMap)
        .map(e => ({ ...e, dteDays: (e.dt.getTime() - evalTimeMs) / 86400000 }))
        .filter(e => e.dteDays >= 0.2 && e.dteDays <= Math.max(90, targetDays * 3))
        .sort((a, b) => a.dteDays - b.dteDays);

    if (candidates.length === 0) return 0;

    const getExpAtmIv = (expStr) => {
        const band = parsedList.filter(o =>
            o.expStr === expStr && !o.ivInterpolated && o.iv > 0.005 && o.iv < 4.5 &&
            Math.abs(o.strike - spotRef) / spotRef <= 0.06
        );
        const cleanBand = band.filter(o => o.isCleanQuote !== false);
        const pool = cleanBand.length >= 2 ? cleanBand : band;
        if (pool.length === 0) return 0;

        const nearCalls = pool.filter(o => o.isCall).sort((a, b) => Math.abs(a.strike - spotRef) - Math.abs(b.strike - spotRef)).slice(0, 2);
        const nearPuts = pool.filter(o => !o.isCall).sort((a, b) => Math.abs(a.strike - spotRef) - Math.abs(b.strike - spotRef)).slice(0, 2);

        const cAvg = nearCalls.length > 0 ? nearCalls.reduce((a, o) => a + o.iv, 0) / nearCalls.length : 0;
        const pAvg = nearPuts.length > 0 ? nearPuts.reduce((a, o) => a + o.iv, 0) / nearPuts.length : 0;

        if (cAvg > 0 && pAvg > 0) return (cAvg + pAvg) * 50.0;
        return Math.max(cAvg, pAvg) * 100.0;
    };

    let lower = null, upper = null;
    for (const c of candidates) {
        if (c.dteDays <= targetDays) lower = c;
        if (c.dteDays >= targetDays && !upper) upper = c;
    }

    if (lower && upper && lower.expStr !== upper.expStr) {
        const iv1 = getExpAtmIv(lower.expStr);
        const iv2 = getExpAtmIv(upper.expStr);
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
    return closest ? getExpAtmIv(closest.expStr) : 0;
}

function computeAtmIv30(parsedList, expMap, spotRef, evalTimeMs) {
    return computeUsFixedTenorAtmIv(parsedList, expMap, spotRef, evalTimeMs, 30);
}

// US 거래일 기준 기대변동폭 연율화 잔존기간 (T / 252; 1일 ≈ IV / 15.87)
function calcUsExpectedMoveYears(expInfo, clockState) {
    if (clockState.isRegularOpen && clockState.nyNow) {
        const closeTodayMs = getNYTimeUTC(clockState.nyNow.yyyy, clockState.nyNow.mm, clockState.nyNow.dd, 16, 0).getTime();
        const remTodayFrac = Math.max(0.06, Math.min(1.0, (closeTodayMs - clockState.evalTimeMs) / (390 * 60000)));
        const tradingDays = expInfo.dte === 0 ? remTodayFrac : (expInfo.dte - 1 + remTodayFrac);
        return Math.max(0.06, tradingDays) / 252.0;
    }
    const tradingDays = Math.max(1.0, expInfo.dte);
    return tradingDays / 252.0;
}

// DVOL |Δ|<0.05 절삭 + VIX v5.0 양방향 유효호가 필터링 기반 25D 스큐·버터플라이 및 ±1σ 기대변동폭 산출
function computeTierSurfaceAndExpectedMove(options, refPrice, spotRef, T_em_years, isCrypto) {
    const getD = (o) => isCrypto ? (o.bsDelta ?? o.delta ?? 0) : (o.delta ?? 0);

    const broadCandidates = options.filter(o => {
        const absD = Math.abs(getD(o));
        return !o.ivInterpolated && o.iv > 0.005 && o.iv < 4.5 &&
            absD >= 0.05 && absD <= 0.95 &&
            (o.oi > 0 || o.vol > 0 || o.hasTwoSidedQuote);
    });

    const cleanCalls = broadCandidates.filter(o => o.isCall && o.isCleanQuote !== false);
    const cleanPuts = broadCandidates.filter(o => !o.isCall && o.isCleanQuote !== false);
    const useClean = cleanCalls.length >= 4 && cleanPuts.length >= 4;

    const surfaceCalls = useClean ? cleanCalls : broadCandidates.filter(o => o.isCall);
    const surfacePuts = useClean ? cleanPuts : broadCandidates.filter(o => !o.isCall);

    // ATM IV 추출 (0.35 <= |Δ| <= 0.65 우선, 없으면 refPrice 최근접 보완)
    const atmPool = [...surfaceCalls, ...surfacePuts].filter(o => {
        const absD = Math.abs(getD(o));
        return absD >= 0.35 && absD <= 0.65;
    });
    const pickAtm = (arr) => arr
        .sort((a, b) => Math.abs(a.strike - refPrice) - Math.abs(b.strike - refPrice))
        .slice(0, 2);

    let nearCalls = pickAtm(atmPool.filter(o => o.isCall));
    let nearPuts = pickAtm(atmPool.filter(o => !o.isCall));

    if (nearCalls.length === 0 && nearPuts.length === 0) {
        const fallbackAll = options.filter(o => o.iv > 0.005 && o.iv < 4.5 && !o.ivInterpolated);
        nearCalls = pickAtm(fallbackAll.filter(o => o.isCall));
        nearPuts = pickAtm(fallbackAll.filter(o => !o.isCall));
    }
    const weightedAvg = (arr) => {
        if (arr.length === 0) return 0;
        let num = 0, den = 0;
        arr.forEach(o => {
            const distPct = Math.abs(o.strike - refPrice) / Math.max(refPrice, 1e-6);
            const w = 1.0 / (distPct + 0.005);
            num += o.iv * w;
            den += w;
        });
        return den > 0 ? num / den : 0;
    };
    const cAtm = weightedAvg(nearCalls);
    const pAtm = weightedAvg(nearPuts);
    const atmIvDec = (cAtm > 0 && pAtm > 0) ? (cAtm + pAtm) * 0.5 : Math.max(cAtm, pAtm);
    const tierAtmIvPct = atmIvDec * 100.0;

    // 델타 브래킷 선형 보간 (25Δ Call IV / 25Δ Put IV)
    const interpIvAtTargetDelta = (sideOpts, targetAbsDelta = 0.25) => {
        const filtered = sideOpts
            .map(o => ({ absD: Math.abs(getD(o)), iv: o.iv }))
            .filter(x => x.absD >= 0.05 && x.absD <= 0.52)
            .sort((a, b) => a.absD - b.absD);
        if (filtered.length === 0) return 0;

        let lo = null, hi = null;
        for (const x of filtered) {
            if (x.absD <= targetAbsDelta) lo = x;
            if (x.absD >= targetAbsDelta && !hi) hi = x;
        }
        if (lo && hi && Math.abs(hi.absD - lo.absD) > 1e-5) {
            const w = (targetAbsDelta - lo.absD) / (hi.absD - lo.absD);
            return lo.iv + w * (hi.iv - lo.iv);
        }
        const reasonable = filtered.filter(x => x.absD >= 0.08 && x.absD <= 0.45);
        if (reasonable.length > 0) {
            return reasonable.reduce((p, c) => Math.abs(c.absD - targetAbsDelta) < Math.abs(p.absD - targetAbsDelta) ? c : p).iv;
        }
        return 0;
    };

    const call25Iv = interpIvAtTargetDelta(surfaceCalls, 0.25);
    const put25Iv = interpIvAtTargetDelta(surfacePuts, 0.25);

    const hasValid25d = call25Iv > 0 && put25Iv > 0;
    const skew25d = hasValid25d ? (put25Iv - call25Iv) * 100.0 : 0;
    const bf25d = (hasValid25d && atmIvDec > 0) ? (0.5 * (put25Iv + call25Iv) - atmIvDec) * 100.0 : 0;

    // 기대 변동폭 (로그정규 비대칭 ±1σ 경계 S * exp(±σ√T) & 50% 중위 변동폭 0.6782σ)
    const sigmaMove = (atmIvDec > 0 && T_em_years > 0) ? (atmIvDec * Math.sqrt(T_em_years)) : 0;
    const em1SigmaUsd = spotRef * sigmaMove;
    const em1SigmaPct = sigmaMove * 100.0;
    const emLow1Sigma = sigmaMove > 0 ? spotRef * Math.exp(-sigmaMove) : spotRef;
    const emHigh1Sigma = sigmaMove > 0 ? spotRef * Math.exp(sigmaMove) : spotRef;
    const em50PctUsd = em1SigmaUsd * 0.6782;

    return {
        tierAtmIvPct,
        atmIvDec,
        call25IvPct: call25Iv * 100.0,
        put25IvPct: put25Iv * 100.0,
        hasValid25d,
        skew25d,
        bf25d,
        sigmaMove,
        em1SigmaUsd,
        em1SigmaPct,
        emLow1Sigma,
        emHigh1Sigma,
        em50PctUsd,
        usedCleanQuotes: useClean
    };
}

// ================= 상대 변동성(IVR·IVP) · 실현변동성(RV·Parkinson) · 6대 레짐 판별기 =================
function computeIvrAndIvp(currentVal, seriesArr) {
    if (!currentVal || currentVal <= 0 || !Array.isArray(seriesArr)) {
        return { ivr: null, ivp: null, low: 0, high: 0, isSpikeDistorted: false };
    }
    const clean = seriesArr.filter(v => typeof v === 'number' && isFinite(v) && v > 0);
    if (clean.length < 15) {
        return { ivr: null, ivp: null, low: 0, high: 0, isSpikeDistorted: false };
    }
    const low = Math.min(...clean, currentVal);
    const high = Math.max(...clean, currentVal);
    const ivr = high > low ? Math.max(0, Math.min(100, ((currentVal - low) / (high - low)) * 100)) : 50;
    const belowCount = clean.filter(v => v < currentVal).length;
    const ivp = (belowCount / clean.length) * 100;
    const isSpikeDistorted = (Math.abs(ivp - ivr) >= 20) && (ivp >= 60 || ivr <= 35);
    return { ivr, ivp, low, high, sampleDays: clean.length, isSpikeDistorted };
}

function computeRealizedVolPct(closesArr, windowReturns = 30, annualFactor = 365) {
    if (!Array.isArray(closesArr) || closesArr.length < windowReturns + 1) return null;
    const slice = closesArr.slice(-(windowReturns + 1));
    const rets = [];
    for (let i = 1; i < slice.length; i++) {
        if (slice[i - 1] > 0 && slice[i] > 0) {
            rets.push(Math.log(slice[i] / slice[i - 1]));
        }
    }
    if (rets.length < Math.max(5, Math.floor(windowReturns * 0.7))) return null;
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const variance = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / Math.max(1, rets.length - 1);
    return Math.sqrt(variance * annualFactor) * 100.0;
}

function computeParkinsonVolPct(barsArr, windowBars = 30, annualFactor = 365) {
    if (!Array.isArray(barsArr) || barsArr.length < windowBars) return null;
    const slice = barsArr.slice(-windowBars);
    let sumSq = 0;
    let valid = 0;
    for (const b of slice) {
        if (b && b.high > 0 && b.low > 0 && b.high >= b.low) {
            const hl = Math.log(b.high / b.low);
            sumSq += hl * hl;
            valid++;
        }
    }
    if (valid < Math.max(5, Math.floor(windowBars * 0.7))) return null;
    const factor = 1.0 / (4.0 * Math.log(2) * valid);
    return Math.sqrt(factor * sumSq * annualFactor) * 100.0;
}

function classifyMarketRegime(ctx) {
    const {
        isCrypto, spotRef, fwdRef, zeroGammaPrice, netG, netVanna, skew25d,
        tierAtmIv, iv30, isBackwardation, isNegativeVrp, dealerModeSqueeze,
        topPWall, topCWall, tierGexSharePct, isOpexImminent, snapDeltaIv, fundingOverheated
    } = ctx;

    const callSkewThresh = isCrypto ? -2.0 : -1.5;
    const isCallSkewInverted = skew25d <= callSkewThresh;
    const nearFlipTol = isCrypto ? 0.006 : 0.0045;
    const isNearFlip = zeroGammaPrice > 0 && spotRef > 0 && (Math.abs(spotRef - zeroGammaPrice) / spotRef) <= nearFlipTol;
    const belowPutWall = topPWall > 0 && spotRef > 0 && spotRef < topPWall * 0.997;
    const nearOrAboveCallWall = topCWall > 0 && spotRef > 0 && spotRef >= topCWall * 0.985;
    const isEventVolElevated = netG >= 0 && tierAtmIv > 0 && iv30 > 0 && (tierAtmIv - iv30) >= (isCrypto ? 3.5 : 2.5);
    const isVolCrushing = snapDeltaIv !== null && !isNaN(snapDeltaIv) && snapDeltaIv <= -1.0;

    let code = "COMPRESSION_PIN";
    let title = "변동성 압축 · 피닝";
    let detail = isCrypto && fwdRef > 0 ? `Fwd ${fmtCryptoPrice(fwdRef, ctx.coin)} · 역추세 완충 헤징 우위` : "역추세 완충 헤징 우위";
    let bannerClass = "bg-emerald-950/35 border-emerald-700/60 text-emerald-300";
    let dotClass = "bg-emerald-400";

    if (netG < 0 && (isBackwardation || isNegativeVrp || belowPutWall)) {
        code = "ACUTE_STRESS_CASCADE";
        title = "급성 스트레스 · 청산 연쇄 경보";
        detail = isBackwardation ? "SHORT Γ + 기간구조 백워데이션" : (isNegativeVrp ? "SHORT Γ + RV>IV 역전" : "SHORT Γ + Put Wall 하회");
        bannerClass = "bg-rose-950/65 border-rose-600/80 text-rose-200";
        dotClass = "bg-rose-400 animate-ping";
    } else if (isCallSkewInverted && (netG < 0 || dealerModeSqueeze || nearOrAboveCallWall)) {
        code = "UPSIDE_CALL_SQUEEZE";
        title = "상방 콜 감마 스퀴즈";
        detail = "콜 스큐 역전 · C-Wall 돌파 가속 주의";
        bannerClass = "bg-amber-950/50 border-amber-500/70 text-amber-200";
        dotClass = "bg-amber-400 animate-pulse";
    } else if (isNearFlip) {
        code = "GAMMA_FLIP_ZONE";
        title = "전이 구간 · 감마 플립";
        detail = "Flip ±0.5% 내 휩소 · 돌파 확인 필수";
        bannerClass = "bg-amber-950/35 border-amber-600/65 text-amber-300";
        dotClass = "bg-amber-400";
    } else if (netVanna > 0 && (isVolCrushing || isEventVolElevated)) {
        code = "POST_EVENT_VANNA_DRIFT";
        title = isVolCrushing ? "반나-참 랠리 (Vol Crush)" : "반나 대기 (이벤트 IV 고조)";
        detail = isVolCrushing ? "IV 급락 · 딜러 숏풋 환매수 유입" : "이벤트 후 IV 하락 시 +Vanna 환매수";
        bannerClass = "bg-sky-950/40 border-sky-600/65 text-sky-200";
        dotClass = "bg-sky-400";
    } else if (netG < 0) {
        code = "NEGATIVE_GAMMA_TREND";
        title = "숏 감마 · 추세 증폭";
        detail = isCrypto && fwdRef > 0 ? `Fwd ${fmtCryptoPrice(fwdRef, ctx.coin)} · 돌파 시 추격 헤징 가세` : "돌파 시 추격 헤징 가세";
        bannerClass = "bg-rose-950/35 border-rose-700/60 text-rose-300";
        dotClass = "bg-rose-400";
    }

    const pills = [];
    if (isCallSkewInverted && code !== "UPSIDE_CALL_SQUEEZE") {
        pills.push(`<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>25Δ 콜스큐 역전</span>`);
    }
    if (isNegativeVrp && code !== "ACUTE_STRESS_CASCADE") {
        pills.push(`<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RV&gt;IV 역전</span>`);
    }
    if (isOpexImminent && tierGexSharePct >= 48) {
        pills.push(`<span class="status-pill status-pill-teal"><span class="status-pill-dot bg-teal-300"></span>감마 ${Math.round(tierGexSharePct)}% 집중 · 언피닝 주의</span>`);
    }
    if (isCrypto && netG < 0 && fundingOverheated) {
        pills.push(`<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>펀딩 과열</span>`);
    }

    return {
        code,
        title,
        detail,
        bannerClass,
        dotClass,
        pillsHtml: pills.join('')
    };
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
