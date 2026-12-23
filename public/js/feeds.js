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
            basisEl.className = `text-[10px] font-num px-1.5 py-0.2 rounded font-medium ${
                basisPct > 0.08 ? 'bg-rose-950/50 text-rose-400 border border-rose-800/50' :
                basisPct < -0.08 ? 'bg-emerald-950/50 text-emerald-400 border border-emerald-800/50' :
                'bg-zinc-800 text-zinc-300'
            }`;
        } else {
            basisEl.innerText = "BASIS --";
            basisEl.className = "text-[10px] font-num px-1 rounded bg-zinc-800/80 text-zinc-500";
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
            basisEl.className = "text-[10px] font-num px-1.5 py-0.2 rounded font-medium bg-amber-950/50 text-amber-300 border border-amber-800/50";
        } else {
            basisEl.innerText = `${mappedCoin} 연동`;
            basisEl.className = "text-[10px] font-num px-1 rounded bg-zinc-800/80 text-zinc-400";
        }
        return;
    }

    if (cboeSpotPrice > 0 && perpPrice > 0) {
        const basis = perpPrice - cboeSpotPrice;
        const sign = basis >= 0 ? "+" : "-";
        basisEl.innerText = `${sign}$${Math.abs(basis).toFixed(2)}`;
        basisEl.title = "바이낸스 무기한 선물 대비 베이시스";
        basisEl.className = `text-[10px] font-num px-1.5 py-0.2 rounded font-medium ${
            basis > 1.0 ? 'bg-rose-950/50 text-rose-400 border border-rose-800/50' :
            basis < -1.0 ? 'bg-emerald-950/50 text-emerald-400 border border-emerald-800/50' :
            'bg-zinc-800 text-zinc-300'
        }`;
    } else {
        basisEl.innerText = "BASIS --";
        basisEl.className = "text-[10px] font-num px-1 rounded bg-zinc-800/80 text-zinc-500";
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
            fundEl.className = `text-[10px] font-num ${
                isOverheated
                    ? (fundingRate > 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold')
                    : (Math.abs(fundingRate) > 0.00005 ? 'text-zinc-300' : 'text-zinc-500')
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
        const { json, routeName } = await fetchWithCorsFallback(cboeUrl);
        if (isCryptoSection() || currentSymbol !== reqSym) return;
        rawCboeChain = json;
        upsertWatchlistSymbol(reqSym, dividendYield);
        processFullChain(json);
        setFeedStatus('ok', `Cboe (${routeName})`);
        document.getElementById('val-update').innerText = new Date().toLocaleTimeString('ko-KR', { hour12: false });
        resetPollCountdown(POLL_INTERVAL_MS, () => fetchCboeChain(false));
    } catch (err) {
        if (isCryptoSection() || currentSymbol !== reqSym) return;
        if (err && err.code === "INVALID_TICKER") {
            setFeedStatus('err', `티커 없음 (${reqSym})`);
            const sumRow0 = document.getElementById('sum-row-0dte');
            if (sumRow0) sumRow0.innerHTML = `<td colspan="8" class="py-2 px-2 text-rose-400 font-sans">Cboe에 '${reqSym}' 옵션 체인이 존재하지 않습니다. 티커 철자를 확인해 주세요.</td>`;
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
