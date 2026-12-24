// ================= Binance 무기한 선물 연동 (US 주식 · IBIT/ETHA 기초자산 · BTC/ETH 공용) =================
function getTargetBinancePair() {
    if (activeMarketSection === "btc") return { pair: "BTCUSDT", label: "BTCUSDT PERP", etfUnderlying: null };
    if (activeMarketSection === "eth") return { pair: "ETHUSDT", label: "ETHUSDT PERP", etfUnderlying: null };

    const mappedCoin = ETF_CRYPTO_UNDERLYING_MAP[currentSymbol] || null;
    if (mappedCoin) {
        return {
            pair: `${mappedCoin}USDT`,
            label: `${mappedCoin}USDT (${currentSymbol} 기초)`,
            etfUnderlying: mappedCoin
        };
    }
    return {
        pair: `${currentSymbol}USDT`,
        label: `${currentSymbol}USDT PERP`,
        etfUnderlying: null
    };
}

function getEffectiveSpot() {
    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        const st = cryptoState[coin];
        return st.indexSpot > 0 ? st.indexSpot : perpPrice;
    }
    const mappedCoin = ETF_CRYPTO_UNDERLYING_MAP[currentSymbol];
    if (!mappedCoin && priceRefMode === 'perp' && perpPrice > 0) return perpPrice;
    return cboeSpotPrice > 0 ? cboeSpotPrice : (!mappedCoin ? perpPrice : 0);
}

function updateBasisDisplay() {
    const basisEl = document.getElementById('val-basis');
    if (!basisEl) return;

    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        const idxSpot = cryptoState[coin].indexSpot;
        if (idxSpot > 0 && perpPrice > 0) {
            const basis = perpPrice - idxSpot;
            const basisPct = (basis / idxSpot) * 100;
            const sign = basis >= 0 ? "+" : "-";
            const digits = coin === "BTC" ? 1 : 2;
            basisEl.innerText = `${sign}$${Math.abs(basis).toFixed(digits)} (${basis >= 0 ? '+' : ''}${basisPct.toFixed(2)}%)`;
            basisEl.title = `Binance 무기한 선물 - Deribit ${coin} 현물 지수 베이시스`;
            basisEl.className = `text-xs font-num px-1.5 py-0.5 rounded font-semibold ${
                basisPct > 0.08 ? 'bg-rose-950/60 text-rose-300 border border-rose-700/60' :
                basisPct < -0.08 ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60' :
                'bg-zinc-800 text-zinc-200'
            }`;
        } else {
            basisEl.innerText = "BASIS --";
            basisEl.className = "text-xs font-num px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-semibold";
        }
        return;
    }

    // Track A: IBIT / ETHA 등 미국 크립토 현물 ETF 선택 시 내재 현물 환산 배수 표시
    const mappedCoin = ETF_CRYPTO_UNDERLYING_MAP[currentSymbol];
    if (mappedCoin) {
        if (cboeSpotPrice > 0 && perpPrice > 0) {
            const ratio = perpPrice / cboeSpotPrice;
            basisEl.innerText = `환산 ×${ratio.toFixed(1)}`;
            basisEl.title = `${currentSymbol} 행사가 × ${ratio.toFixed(2)} ≈ 내재 ${mappedCoin} 현물 가격`;
            basisEl.className = "text-xs font-num px-1.5 py-0.5 rounded font-semibold bg-amber-950/60 text-amber-300 border border-amber-700/60";
        } else {
            basisEl.innerText = `${mappedCoin} 연동`;
            basisEl.className = "text-xs font-num px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-semibold";
        }
        return;
    }

    if (cboeSpotPrice > 0 && perpPrice > 0) {
        const basis = perpPrice - cboeSpotPrice;
        const sign = basis >= 0 ? "+" : "-";
        basisEl.innerText = `${sign}$${Math.abs(basis).toFixed(2)}`;
        basisEl.title = "바이낸스 무기한 선물 대비 베이시스";
        basisEl.className = `text-xs font-num px-1.5 py-0.5 rounded font-semibold ${
            basis > 1.0 ? 'bg-rose-950/60 text-rose-300 border border-rose-700/60' :
            basis < -1.0 ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60' :
            'bg-zinc-800 text-zinc-200'
        }`;
    } else {
        basisEl.innerText = "BASIS --";
        basisEl.className = "text-xs font-num px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-semibold";
    }
}

function updatePerpUI(newPrice, fundingRate = null) {
    if (newPrice && newPrice > 0) {
        perpPrice = newPrice;
        const perpEl = document.getElementById('val-perp');
        if (perpEl) {
            perpEl.innerText = isCryptoSection()
                ? fmtCryptoPrice(perpPrice, getActiveCryptoCoin())
                : (ETF_CRYPTO_UNDERLYING_MAP[currentSymbol]
                    ? fmtCryptoPrice(perpPrice, ETF_CRYPTO_UNDERLYING_MAP[currentSymbol])
                    : fmtPrice(perpPrice));
        }

        const perpCard = document.getElementById('perp-card');
        if (perpCard) {
            perpCard.classList.remove('flash-perp');
            void perpCard.offsetWidth;
            perpCard.classList.add('flash-perp');
        }
        updateBasisDisplay();
    }
    if (fundingRate !== null && fundingRate !== undefined && !isNaN(fundingRate)) {
        perpFundingRate = fundingRate;
        const fundEl = document.getElementById('val-funding');
        if (fundEl) {
            const pct = (fundingRate * 100).toFixed(4);
            const isOverheated = Math.abs(fundingRate) >= 0.00025;
            fundEl.innerText = `F ${fundingRate >= 0 ? '+' : ''}${pct}%`;
            fundEl.className = `text-xs font-num ${
                isOverheated
                    ? (fundingRate > 0 ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold')
                    : (Math.abs(fundingRate) > 0.00005 ? 'text-zinc-300' : 'text-zinc-400')
            }`;
        }
    }
}

async function pollBinancePerpREST() {
    const { pair } = getTargetBinancePair();
    try {
        const res = await fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${pair}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Not listed");
        const d = await res.json();
        if (pair !== getTargetBinancePair().pair) return;
        if (d && d.markPrice) {
            updatePerpUI(parseFloat(d.markPrice), parseFloat(d.lastFundingRate));
        }
    } catch (e) {
        if (pair !== getTargetBinancePair().pair) return;
        if (perpPrice === 0) {
            const perpEl = document.getElementById('val-perp');
            if (perpEl) perpEl.innerHTML = `<span class="text-zinc-500 text-sm font-sans font-medium">미상장</span>`;
            const fundEl = document.getElementById('val-funding');
            if (fundEl) fundEl.innerText = "";
        }
    }
}

function connectBinanceWS() {
    const target = getTargetBinancePair();
    if (binanceWs && perpPairSymbol === target.pair && binanceWs.readyState <= 1) {
        document.getElementById('perp-source-label').innerText = target.label;
        updateBasisDisplay();
        return;
    }

    if (binanceWs) {
        binanceWs.onclose = null;
        binanceWs.close();
        binanceWs = null;
    }
    if (binanceRestTimer) clearInterval(binanceRestTimer);

    perpPrice = 0;
    perpFundingRate = null;
    perpPairSymbol = target.pair;
    const pairLower = target.pair.toLowerCase();
    document.getElementById('perp-source-label').innerText = target.label;
    document.getElementById('val-perp').innerText = "--";
    document.getElementById('val-funding').innerText = "";
    updateBasisDisplay();

    pollBinancePerpREST();
    binanceRestTimer = setInterval(pollBinancePerpREST, 10000);

    try {
        const streamUrl = `wss://fstream.binance.com/stream?streams=${pairLower}@aggTrade/${pairLower}@markPrice@1s`;
        binanceWs = new WebSocket(streamUrl);
        binanceWs.onmessage = (ev) => {
            try {
                if (target.pair !== getTargetBinancePair().pair) return;
                const msg = JSON.parse(ev.data);
                if (!msg || !msg.data) return;
                if (msg.stream.endsWith('@aggTrade')) {
                    updatePerpUI(parseFloat(msg.data.p), null);
                } else if (msg.stream.endsWith('@markPrice@1s')) {
                    const fRate = parseFloat(msg.data.r);
                    const pNow = perpPrice > 0 ? null : parseFloat(msg.data.p);
                    updatePerpUI(pNow, fRate);
                }
            } catch (err) {}
        };
    } catch (e) {}
}

function stopUsFeeds() {
    if (cboePollTimer) {
        clearTimeout(cboePollTimer);
        cboePollTimer = null;
    }
}

// ================= Cboe 옵션 체인 수신 =================
async function fetchWithCorsFallback(targetUrl) {
    const routes = [];
    if (customProxy && customProxy.trim().length > 0) {
        routes.push({ name: "Proxy", build: u => customProxy.trim() + encodeURIComponent(u) });
    }
    routes.push(
        { name: "Direct", build: u => u },
        { name: "CorsProxy", build: u => `https://corsproxy.io/?${encodeURIComponent(u)}` },
        { name: "AllOrigins", build: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
        { name: "CodeTabs", build: u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}` }
    );

    const ordered = [];
    if (preferredProxyIdx < routes.length) ordered.push({ idx: preferredProxyIdx, ...routes[preferredProxyIdx] });
    routes.forEach((r, idx) => { if (idx !== preferredProxyIdx) ordered.push({ idx, ...r }); });

    let sawHttpReject = false;
    for (const route of ordered) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 12000);
            const res = await fetch(route.build(targetUrl), { cache: "no-store", signal: controller.signal });
            clearTimeout(timeoutId);
            if (!res.ok) {
                if (route.name === "Proxy" || res.status === 404 || res.status === 403) {
                    sawHttpReject = true;
                    if (route.name === "Proxy") break;
                }
                throw new Error(`HTTP ${res.status}`);
            }
            const json = await res.json();
            if (json && json.data && Array.isArray(json.data.options)) {
                preferredProxyIdx = route.idx;
                return { json, routeName: route.name };
            }
        } catch (err) {}
    }
    const finalErr = new Error(sawHttpReject ? "INVALID_TICKER" : "CORS_BLOCKED");
    finalErr.code = sawHttpReject ? "INVALID_TICKER" : "CORS_BLOCKED";
    throw finalErr;
}

async function fetchCboeJsonGeneric(targetUrl, timeoutMs = 7500) {
    const routes = [];
    if (customProxy && customProxy.trim().length > 0) {
        routes.push({ name: "Proxy", build: u => customProxy.trim() + encodeURIComponent(u) });
    }
    routes.push(
        { name: "Direct", build: u => u },
        { name: "CorsProxy", build: u => `https://corsproxy.io/?${encodeURIComponent(u)}` },
        { name: "AllOrigins", build: u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
        { name: "CodeTabs", build: u => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}` }
    );

    const ordered = [];
    if (preferredProxyIdx < routes.length) ordered.push({ idx: preferredProxyIdx, ...routes[preferredProxyIdx] });
    routes.forEach((r, idx) => { if (idx !== preferredProxyIdx) ordered.push({ idx, ...r }); });

    for (const route of ordered) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
            const res = await fetch(route.build(targetUrl), { cache: "no-store", signal: controller.signal });
            clearTimeout(timeoutId);
            if (!res.ok) continue;
            const json = await res.json();
            if (json && json.data !== undefined) {
                return json;
            }
        } catch (err) {}
    }
    return null;
}

function parseCboeHistoricalBars(json) {
    const raw = json && json.data;
    if (!Array.isArray(raw)) return [];
    const byDate = new Map();
    raw.forEach(row => {
        const close = parseFloat(row.close) || 0;
        if (close <= 0) return;
        const dateKey = String(row.date || "");
        const bar = {
            date: dateKey,
            high: parseFloat(row.high) || 0,
            low: parseFloat(row.low) || 0,
            close
        };
        if (dateKey) byDate.set(dateKey, bar);
    });
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

// 티커 1년 일봉(RV10/RV30/Parkinson/52W HV 백분위) 및 _VIX 52주 IVR/IVP 비동기 수집
async function fetchUsVolHistoryContext(sym) {
    const cboeSym = CBOE_INDEX_SET.has(sym) ? `_${sym}` : sym;
    const now = Date.now();
    const tasks = [];

    const cachedSym = usVolHistoryCache[sym];
    if (!cachedSym || (now - cachedSym.fetchedAt) >= VOL_HISTORY_TTL_MS) {
        tasks.push(
            fetchCboeJsonGeneric(`https://cdn.cboe.com/api/global/delayed_quotes/charts/historical/${cboeSym}.json`, 7500)
                .then(json => {
                    const bars = parseCboeHistoricalBars(json);
                    if (bars.length < 25) return;
                    const closes = bars.map(b => b.close);
                    const rv10d = computeRealizedVolPct(closes, 10, 252);
                    const rv30d = computeRealizedVolPct(closes, 21, 252);
                    const parkinsonRv30d = computeParkinsonVolPct(bars, 21, 252);

                    // 최근 252거래일 롤링 21거래일 실현변동성(HV) 분포
                    const hvSeries = [];
                    const startIdx = Math.max(22, closes.length - 252);
                    for (let i = startIdx; i <= closes.length; i++) {
                        const hvVal = computeRealizedVolPct(closes.slice(0, i), 21, 252);
                        if (hvVal !== null && isFinite(hvVal) && hvVal > 0) hvSeries.push(hvVal);
                    }
                    const hvStats = (rv30d !== null && hvSeries.length >= 15)
                        ? computeIvrAndIvp(rv30d, hvSeries)
                        : { ivr: null, ivp: null, low: 0, high: 0, sampleDays: 0 };

                    usVolHistoryCache[sym] = {
                        rv10d,
                        rv30d,
                        parkinsonRv30d,
                        hv52wRank: hvStats.ivr,
                        hv52wPct: hvStats.ivp,
                        hv52wLow: hvStats.low,
                        hv52wHigh: hvStats.high,
                        sampleDays: hvStats.sampleDays || 0,
                        fetchedAt: Date.now()
                    };
                })
                .catch(() => {})
        );
    }

    if ((now - usVixBenchmarkCache.fetchedAt) >= VOL_HISTORY_TTL_MS) {
        tasks.push(
            fetchCboeJsonGeneric(`https://cdn.cboe.com/api/global/delayed_quotes/charts/historical/_VIX.json`, 7500)
                .then(json => {
                    const bars = parseCboeHistoricalBars(json);
                    if (bars.length < 25) return;
                    const closes = bars.slice(-252).map(b => b.close);
                    const spot = closes[closes.length - 1];
                    const stats = computeIvrAndIvp(spot, closes);
                    usVixBenchmarkCache.spot = spot;
                    usVixBenchmarkCache.ivr52w = stats.ivr;
                    usVixBenchmarkCache.ivp52w = stats.ivp;
                    usVixBenchmarkCache.low52w = stats.low;
                    usVixBenchmarkCache.high52w = stats.high;
                    usVixBenchmarkCache.sampleDays = stats.sampleDays || closes.length;
                    usVixBenchmarkCache.fetchedAt = Date.now();
                })
                .catch(() => {})
        );
    }

    if (tasks.length > 0) {
        await Promise.allSettled(tasks);
    }
}

async function fetchCboeChain(isManual = false) {
    if (isCryptoSection()) {
        if (typeof fetchCryptoOptionData === "function") {
            fetchCryptoOptionData(isManual);
        }
        return;
    }

    const reqSym = currentSymbol;
    setFeedStatus('loading', isManual ? '갱신 중...' : '수신 중...');
    const cboeSym = CBOE_INDEX_SET.has(reqSym) ? `_${reqSym}` : reqSym;
    const cboeUrl = `https://cdn.cboe.com/api/global/delayed_quotes/options/${cboeSym}.json`;

    try {
        const [{ json, routeName }] = await Promise.all([
            fetchWithCorsFallback(cboeUrl),
            fetchUsVolHistoryContext(reqSym).catch(() => null)
        ]);
        if (isCryptoSection() || currentSymbol !== reqSym) return;
        rawCboeChain = json;
        upsertWatchlistSymbol(reqSym, dividendYield);
        processFullChain(json);
        setFeedStatus('ok', `Cboe (${routeName})`);
        document.getElementById('val-update').innerText = new Date().toLocaleTimeString('en-GB', { hour12: false });
        resetPollCountdown(POLL_INTERVAL_MS, () => fetchCboeChain(false));
    } catch (err) {
        if (isCryptoSection() || currentSymbol !== reqSym) return;
        if (err && err.code === "INVALID_TICKER") {
            setFeedStatus('err', `티커 없음 (${reqSym})`);
            const sumRow0 = document.getElementById('sum-row-0dte');
            if (sumRow0) sumRow0.innerHTML = `<td colspan="9" class="py-2 px-2 text-rose-400 font-sans">Cboe에 '${reqSym}' 옵션 체인이 존재하지 않습니다. 티커 철자를 확인해 주세요.</td>`;
        } else {
            setFeedStatus('err', 'CORS 차단 (설정 확인)');
        }
    }
}

function resetPollCountdown(intervalMs = POLL_INTERVAL_MS, onExpire = null) {
    nextPollAt = Date.now() + intervalMs;
    if (cboePollTimer) clearTimeout(cboePollTimer);
    if (cryptoPollTimer) clearTimeout(cryptoPollTimer);

    const callback = onExpire || (() => {
        if (isCryptoSection()) fetchCryptoOptionData(false);
        else fetchCboeChain(false);
    });

    if (isCryptoSection()) {
        cryptoPollTimer = setTimeout(callback, intervalMs);
    } else {
        cboePollTimer = setTimeout(callback, intervalMs);
    }

    if (!countdownTimer) {
        countdownTimer = setInterval(() => {
            const rem = Math.max(0, Math.floor((nextPollAt - Date.now()) / 1000));
            const m = Math.floor(rem / 60);
            const s = String(rem % 60).padStart(2, '0');
            const cdEl = document.getElementById('val-countdown');
            if (cdEl) cdEl.innerText = `(${m}:${s})`;
        }, 1000);
    }
}
