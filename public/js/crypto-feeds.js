// ================= 크립토 24/7 멀티베뉴 피드 (Deribit + OKX + Bybit + 8h Flow Bridge) =================

async function fetchCryptoJson(targetUrl, timeoutMs = 11000) {
    const routes = [
        { name: "Direct", build: (u) => u }
    ];
    if (customProxy && customProxy.trim().length > 0) {
        routes.push({ name: "Worker", build: (u) => customProxy.trim() + encodeURIComponent(u) });
    }
    routes.push(
        { name: "CorsProxy", build: (u) => `https://corsproxy.io/?${encodeURIComponent(u)}` }
    );

    let lastErr = null;
    for (const r of routes) {
        try {
            const controller = new AbortController();
            const tid = setTimeout(() => controller.abort(), timeoutMs);
            const res = await fetch(r.build(targetUrl), { cache: "no-store", signal: controller.signal });
            clearTimeout(tid);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            return { json, routeName: r.name };
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error("CRYPTO_FETCH_FAILED");
}

// 8시간 롤링 체결 버퍼 적재 및 만료 정리
function ingestDeribitTradesToBuffer(coin, tradesArr) {
    if (!Array.isArray(tradesArr) || tradesArr.length === 0) return false;
    const st = cryptoState[coin];
    if (!st) return false;

    const cutoffMs = Date.now() - CRYPTO_8H_MS;
    let added = false;

    for (let i = 0; i < tradesArr.length; i++) {
        const tr = tradesArr[i];
        if (!tr || !tr.instrument_name || !tr.trade_id) continue;
        const ts = Number(tr.timestamp) || 0;
        if (ts < cutoffMs) continue;

        const parsed = parseDeribitInstrument(tr.instrument_name);
        if (!parsed || parsed.baseAsset !== coin) continue;

        if (!st.trades8hMap.has(tr.trade_id)) added = true;
        st.trades8hMap.set(tr.trade_id, {
            tradeId: tr.trade_id,
            instName: tr.instrument_name,
            expStr: parsed.expStr,
            strike: parsed.strike,
            isCall: parsed.isCall,
            isUsdc: parsed.isUsdc,
            isInverse: parsed.isInverse,
            timestamp: ts,
            amount: parseFloat(tr.amount) || 0,
            direction: tr.direction === "sell" ? "sell" : "buy",
            iv: parseFloat(tr.iv) || 0,
            price: parseFloat(tr.price) || 0,
            blockDelayed: tr.block_delayed ? Number(tr.block_delayed) : null,
            isBlock: Boolean(tr.block_delayed || tr.block_rfq_id || tr.block_trade_id)
        });
    }

    // 8시간 이전 오래된 체결 정리
    for (const [id, rec] of st.trades8hMap.entries()) {
        if (rec.timestamp < cutoffMs) {
            st.trades8hMap.delete(id);
        }
    }
    return added;
}

// 8시간 전 기준 현물가 조회 (Red Zone ±4% 급변 감지용)
async function fetchCrypto8hSpotAnchor(coin) {
    const st = cryptoState[coin];
    try {
        const res = await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${coin}USDT&interval=1h&limit=9`, { cache: "no-store" });
        if (res.ok) {
            const klines = await res.json();
            if (Array.isArray(klines) && klines.length >= 2) {
                const open8h = parseFloat(klines[0][1]);
                if (open8h > 0) {
                    st.spot8hAgo = open8h;
                    return;
                }
            }
        }
    } catch (e) {}

    // Binance klines 실패 시 Deribit TV 차트 폴백
    try {
        const now = Date.now();
        const url = `https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${coin}-PERPETUAL&start_timestamp=${now - 9 * 3600000}&end_timestamp=${now}&resolution=60`;
        const { json } = await fetchCryptoJson(url, 8000);
        const opens = json && json.result && json.result.open;
        if (Array.isArray(opens) && opens.length > 0 && opens[0] > 0) {
            st.spot8hAgo = parseFloat(opens[0]);
        }
    } catch (e) {}
}

// Deribit 30D DVOL 지수 백필 (4개 필수 인자 준수)
async function fetchDeribitDvolBackfill(coin) {
    const st = cryptoState[coin];
    const now = Date.now();
    const start = now - 4 * 3600 * 1000;
    const url = `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${coin}&start_timestamp=${start}&end_timestamp=${now}&resolution=3600`;
    try {
        const { json } = await fetchCryptoJson(url, 9000);
        const arr = json && json.result && json.result.data;
        if (Array.isArray(arr) && arr.length > 0) {
            const lastCandle = arr[arr.length - 1];
            const closeVal = parseFloat(lastCandle[4]);
            if (closeVal > 0) st.dvol30 = closeVal;
        }
    } catch (e) {}
}

// 52주 일봉 DVOL 히스토리(IVR/IVP) 및 30일·7일 실현변동성(RV/Parkinson) 백필 (30분 캐시)
function refreshCryptoIvrMetrics(coin) {
    const st = cryptoState[coin];
    const effDvol = st.dvol30 > 0 ? st.dvol30 : st.atmIv30Fallback;
    if (effDvol > 0 && Array.isArray(st.dvolHistory365) && st.dvolHistory365.length >= 15) {
        const stats = computeIvrAndIvp(effDvol, st.dvolHistory365);
        st.ivr52w = stats.ivr;
        st.ivp52w = stats.ivp;
        st.dvol52wLow = stats.low;
        st.dvol52wHigh = stats.high;
    }
}

async function fetchCryptoVolHistory(coin) {
    const st = cryptoState[coin];
    if (!st) return;
    if (Date.now() - st.volHistoryFetchedAt < VOL_HISTORY_TTL_MS && st.dvolHistory365.length > 30) {
        refreshCryptoIvrMetrics(coin);
        return;
    }

    const now = Date.now();
    const start365 = now - 365 * 86400 * 1000;
    const dvol1dUrl = `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${coin}&start_timestamp=${start365}&end_timestamp=${now}&resolution=1D`;
    const dvol12hUrl = `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=${coin}&start_timestamp=${start365}&end_timestamp=${now}&resolution=43200`;

    const fetchDvolSeries = async () => {
        try {
            const { json } = await fetchCryptoJson(dvol1dUrl, 10000);
            const arr = json && json.result && json.result.data;
            if (Array.isArray(arr) && arr.length >= 15) {
                return arr.map(c => parseFloat(c[4])).filter(v => isFinite(v) && v > 0);
            }
        } catch (e) {}
        try {
            const { json } = await fetchCryptoJson(dvol12hUrl, 10000);
            const arr = json && json.result && json.result.data;
            if (Array.isArray(arr) && arr.length >= 15) {
                const byDay = {};
                arr.forEach(c => {
                    const ts = Number(c[0]) || 0;
                    const v = parseFloat(c[4]);
                    if (ts > 0 && isFinite(v) && v > 0) {
                        const dayKey = new Date(ts).toISOString().slice(0, 10);
                        byDay[dayKey] = v;
                    }
                });
                return Object.keys(byDay).sort().map(k => byDay[k]);
            }
        } catch (e) {}
        return [];
    };

    const fetchDailyBars = async () => {
        try {
            const res = await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${coin}USDT&interval=1d&limit=40`, { cache: "no-store" });
            if (res.ok) {
                const kl = await res.json();
                if (Array.isArray(kl) && kl.length >= 15) {
                    return kl.map(k => ({
                        high: parseFloat(k[2]) || 0,
                        low: parseFloat(k[3]) || 0,
                        close: parseFloat(k[4]) || 0
                    })).filter(b => b.close > 0);
                }
            }
        } catch (e) {}
        try {
            const start45 = now - 45 * 86400 * 1000;
            const url = `https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${coin}-PERPETUAL&start_timestamp=${start45}&end_timestamp=${now}&resolution=1D`;
            const { json } = await fetchCryptoJson(url, 9000);
            const r = json && json.result;
            if (r && Array.isArray(r.close) && r.close.length >= 15) {
                return r.close.map((cl, idx) => ({
                    high: parseFloat((r.high && r.high[idx]) || cl) || 0,
                    low: parseFloat((r.low && r.low[idx]) || cl) || 0,
                    close: parseFloat(cl) || 0
                })).filter(b => b.close > 0);
            }
        } catch (e) {}
        return [];
    };

    const [dvolRes, barsRes] = await Promise.allSettled([fetchDvolSeries(), fetchDailyBars()]);
    let updated = false;

    if (dvolRes.status === "fulfilled" && Array.isArray(dvolRes.value) && dvolRes.value.length >= 15) {
        st.dvolHistory365 = dvolRes.value;
        refreshCryptoIvrMetrics(coin);
        updated = true;
    }

    if (barsRes.status === "fulfilled" && Array.isArray(barsRes.value) && barsRes.value.length >= 15) {
        const bars = barsRes.value;
        const closes = bars.map(b => b.close);
        st.rv7d = computeRealizedVolPct(closes, 7, 365);
        st.rv30d = computeRealizedVolPct(closes, 30, 365);
        st.parkinsonRv30d = computeParkinsonVolPct(bars, 30, 365);
        updated = true;
    }

    if (updated) {
        st.volHistoryFetchedAt = Date.now();
    }
}

// 최근 8시간 온스크린 체결 및 지연 공시 Block RFQ 백필
async function fetchDeribit8hTrades(coin) {
    const now = Date.now();
    const start = now - CRYPTO_8H_MS;
    const urls = [
        `https://www.deribit.com/api/v2/public/get_last_trades_by_currency_and_time?currency=${coin}&kind=option&start_timestamp=${start}&end_timestamp=${now}&count=1000&sorting=desc`,
        `https://www.deribit.com/api/v2/public/get_last_trades_by_currency_and_time?currency=USDC&kind=option&start_timestamp=${start}&end_timestamp=${now}&count=500&sorting=desc`
    ];

    await Promise.allSettled(urls.map(async (u) => {
        try {
            const { json } = await fetchCryptoJson(u, 10000);
            const trades = json && json.result && json.result.trades;
            if (Array.isArray(trades)) {
                ingestDeribitTradesToBuffer(coin, trades);
            }
        } catch (err) {}
    }));
}

// OKX + Bybit 실시간(0h 지연) 옵션 미결제약정 병렬 수집
async function fetchMultiVenueLiveOI(coin) {
    const st = cryptoState[coin];
    const okxUrl = `https://www.okx.com/api/v5/public/open-interest?instType=OPTION&instFamily=${coin}-USD`;
    const bybitUrl = `https://api.bybit.com/v5/market/tickers?category=option&baseCoin=${coin}`;

    const [okxRes, bybitRes] = await Promise.allSettled([
        fetchCryptoJson(okxUrl, 9000),
        fetchCryptoJson(bybitUrl, 9000)
    ]);

    if (okxRes.status === "fulfilled" && okxRes.value && okxRes.value.json && Array.isArray(okxRes.value.json.data)) {
        const nextOkx = {};
        let totalOkx = 0;
        const multFallback = coin === "BTC" ? 0.01 : 0.1;
        okxRes.value.json.data.forEach(item => {
            const p = parseOkxOptionInstId(item.instId);
            if (!p || p.baseAsset !== coin) return;
            const oiCoin = item.oiCcy !== undefined && item.oiCcy !== ""
                ? (parseFloat(item.oiCcy) || 0)
                : ((parseFloat(item.oi) || 0) * multFallback);
            if (oiCoin <= 0) return;
            const key = `${p.expStr}_${p.strike}_${p.isCall ? 'C' : 'P'}`;
            nextOkx[key] = (nextOkx[key] || 0) + oiCoin;
            totalOkx += oiCoin;
        });
        st.okxOiMap = nextOkx;
        st.venueStatus.okx = totalOkx > 0;
        if (st.okxBaselineTotal === null && totalOkx > 0) st.okxBaselineTotal = totalOkx;
    } else {
        st.venueStatus.okx = Object.keys(st.okxOiMap).length > 0;
    }

    if (bybitRes.status === "fulfilled" && bybitRes.value && bybitRes.value.json && bybitRes.value.json.result && Array.isArray(bybitRes.value.json.result.list)) {
        const nextBybit = {};
        let totalBybit = 0;
        bybitRes.value.json.result.list.forEach(item => {
            const p = parseBybitOptionSymbol(item.symbol);
            if (!p || p.baseAsset !== coin) return;
            const oiCoin = parseFloat(item.openInterest) || 0;
            if (oiCoin <= 0) return;
            const key = `${p.expStr}_${p.strike}_${p.isCall ? 'C' : 'P'}`;
            nextBybit[key] = (nextBybit[key] || 0) + oiCoin;
            totalBybit += oiCoin;
        });
        st.bybitOiMap = nextBybit;
        st.venueStatus.bybit = totalBybit > 0;
        if (st.bybitBaselineTotal === null && totalBybit > 0) st.bybitBaselineTotal = totalBybit;
    } else {
        st.venueStatus.bybit = Object.keys(st.bybitOiMap).length > 0;
    }
}

// 메인 크립토 옵션 데이터 일괄 수집
async function fetchCryptoOptionData(isManual = false) {
    if (!isCryptoSection()) return;
    const coin = getActiveCryptoCoin();
    const st = cryptoState[coin];

    setFeedStatus('loading', isManual ? `${coin} 체인 갱신 중...` : `${coin} 수신 중...`);

    const idxUrl = `https://www.deribit.com/api/v2/public/get_index_price?index_name=${coin.toLowerCase()}_usd`;
    const invUrl = `https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${coin}&kind=option`;
    const usdcUrl = `https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=USDC&kind=option`;

    try {
        const [idxRes, invRes, usdcRes] = await Promise.all([
            fetchCryptoJson(idxUrl, 10000).catch(() => null),
            fetchCryptoJson(invUrl, 13000),
            fetchCryptoJson(usdcUrl, 13000).catch(() => null),
            fetchDeribitDvolBackfill(coin),
            fetchCryptoVolHistory(coin).catch(() => null),
            fetchMultiVenueLiveOI(coin),
            fetchDeribit8hTrades(coin),
            fetchCrypto8hSpotAnchor(coin)
        ]);

        if (idxRes && idxRes.json && idxRes.json.result && idxRes.json.result.index_price) {
            st.indexSpot = parseFloat(idxRes.json.result.index_price);
        }

        if (!invRes || !invRes.json || !Array.isArray(invRes.json.result)) {
            throw new Error("DERIBIT_EMPTY_CHAIN");
        }

        st.deribitInverseRaw = invRes.json.result;
        st.venueStatus.deribit = true;
        st.venueRoute = invRes.routeName || "Direct";

        if (usdcRes && usdcRes.json && Array.isArray(usdcRes.json.result)) {
            st.deribitUsdcRaw = usdcRes.json.result;
            // BTC/ETH 양쪽 모두 공유 가능한 USDC 옵션 풀 캐시 동기화
            const otherCoin = coin === "BTC" ? "ETH" : "BTC";
            if (!cryptoState[otherCoin].deribitUsdcRaw) {
                cryptoState[otherCoin].deribitUsdcRaw = usdcRes.json.result;
            }
        }

        // index_price 응답 누락 시 estimated_delivery_price 폴백
        if (st.indexSpot <= 0 && st.deribitInverseRaw.length > 0) {
            const edp = parseFloat(st.deribitInverseRaw[0].estimated_delivery_price);
            if (edp > 0) st.indexSpot = edp;
        }

        st.lastUpdatedStr = new Date().toLocaleTimeString('en-GB', { hour12: false });

        if (isCryptoSection() && getActiveCryptoCoin() === coin) {
            processCryptoFullChain(coin);

            const activeVenues = ["Deribit"];
            if (st.venueStatus.okx) activeVenues.push("OKX");
            if (st.venueStatus.bybit) activeVenues.push("Bybit");
            setFeedStatus('ok', activeVenues.join('+'));
            document.getElementById('val-update').innerText = st.lastUpdatedStr;
            resetPollCountdown(CRYPTO_POLL_INTERVAL_MS, () => fetchCryptoOptionData(false));
        }
    } catch (err) {
        if (isCryptoSection() && getActiveCryptoCoin() === coin) {
            setFeedStatus('err', `${coin} API 오류`);
            const sumRow0 = document.getElementById('sum-row-0dte');
            if (sumRow0 && !st.deribitInverseRaw) {
                sumRow0.innerHTML = `<td colspan="9" class="py-2 px-2 text-rose-400 font-sans">Deribit ${coin} 옵션 체인 수신에 실패했습니다. 네트워크 또는 프록시 설정을 확인해 주세요.</td>`;
            }
        }
    }
}

// Deribit 실시간 WebSocket (지수 현물 · 실시간 DVOL · 8h 체결 브리지)
function connectDeribitWS(coin) {
    if (deribitWs && deribitWsCoin === coin && deribitWs.readyState <= 1) {
        return;
    }
    stopDeribitWS();

    deribitWsCoin = coin;
    const coinLower = coin.toLowerCase();

    try {
        deribitWs = new WebSocket("wss://www.deribit.com/ws/api/v2");

        deribitWs.onopen = () => {
            if (!deribitWs || deribitWs.readyState !== 1) return;
            deribitWs.send(JSON.stringify({
                jsonrpc: "2.0",
                id: 101,
                method: "public/set_heartbeat",
                params: { interval: 30 }
            }));
            deribitWs.send(JSON.stringify({
                jsonrpc: "2.0",
                id: 102,
                method: "public/subscribe",
                params: {
                    channels: [
                        `deribit_price_index.${coinLower}_usd`,
                        `deribit_volatility_index.${coinLower}_usd`,
                        `trades.option.${coin}.100ms`,
                        `trades.option.USDC.100ms`
                    ]
                }
            }));
        };

        deribitWs.onmessage = (ev) => {
            try {
                const msg = JSON.parse(ev.data);
                if (!msg) return;

                if (msg.method === "heartbeat" && msg.params && msg.params.type === "test_request") {
                    if (deribitWs && deribitWs.readyState === 1) {
                        deribitWs.send(JSON.stringify({ jsonrpc: "2.0", id: 999, method: "public/test", params: {} }));
                    }
                    return;
                }

                if (msg.method !== "subscription" || !msg.params) return;
                const ch = msg.params.channel || "";
                const data = msg.params.data;
                if (!data) return;

                const st = cryptoState[coin];

                if (ch.startsWith("deribit_price_index.")) {
                    const price = parseFloat(data.price);
                    if (price > 0) {
                        st.indexSpot = price;
                        if (isCryptoSection() && getActiveCryptoCoin() === coin) {
                            updateCryptoLiveSpotHeader(coin);
                        }
                    }
                } else if (ch.startsWith("deribit_volatility_index.")) {
                    const vol = parseFloat(data.volatility);
                    if (vol > 0) {
                        st.dvol30 = vol;
                        refreshCryptoIvrMetrics(coin);
                        if (isCryptoSection() && getActiveCryptoCoin() === coin) {
                            updateCryptoLiveDvolHeader(coin);
                        }
                    }
                } else if (ch.startsWith("trades.option.") && Array.isArray(data)) {
                    const hasNew = ingestDeribitTradesToBuffer(coin, data);
                    if (hasNew && isCryptoSection() && getActiveCryptoCoin() === coin && st.deribitInverseRaw) {
                        if (!cryptoTradeRedrawTimer) {
                            cryptoTradeRedrawTimer = setTimeout(() => {
                                cryptoTradeRedrawTimer = null;
                                if (isCryptoSection() && getActiveCryptoCoin() === coin && st.deribitInverseRaw) {
                                    processCryptoFullChain(coin);
                                }
                            }, 2000);
                        }
                    }
                }
            } catch (e) {}
        };

        deribitWs.onclose = () => {
            if (isCryptoSection() && getActiveCryptoCoin() === coin) {
                if (deribitWsReconnectTimer) clearTimeout(deribitWsReconnectTimer);
                deribitWsReconnectTimer = setTimeout(() => {
                    if (isCryptoSection() && getActiveCryptoCoin() === coin) {
                        connectDeribitWS(coin);
                    }
                }, 4000);
            }
        };
    } catch (e) {}
}

function stopDeribitWS() {
    if (deribitWsReconnectTimer) {
        clearTimeout(deribitWsReconnectTimer);
        deribitWsReconnectTimer = null;
    }
    if (cryptoTradeRedrawTimer) {
        clearTimeout(cryptoTradeRedrawTimer);
        cryptoTradeRedrawTimer = null;
    }
    if (deribitWs) {
        deribitWs.onclose = null;
        deribitWs.close();
        deribitWs = null;
    }
    deribitWsCoin = null;
}

function stopCryptoFeeds() {
    if (cryptoPollTimer) {
        clearTimeout(cryptoPollTimer);
        cryptoPollTimer = null;
    }
    stopDeribitWS();
}
