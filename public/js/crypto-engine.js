// ================= 크립토 24/7 멀티베뉴 체인 통합 및 Black-76 퀀트 엔진 =================

function updateCryptoLiveSpotHeader(coin) {
    const st = cryptoState[coin];
    const spotRef = st.indexSpot > 0 ? st.indexSpot : perpPrice;
    if (spotRef <= 0) return;

    document.getElementById('spot-label').innerText = `${coin} INDEX`;
    document.getElementById('val-spot').innerText = fmtCryptoPrice(spotRef, coin);

    const spotCard = document.getElementById('spot-card');
    if (spotCard) {
        spotCard.classList.remove('flash-spot');
        void spotCard.offsetWidth;
        spotCard.classList.add('flash-spot');
    }
    updateBasisDisplay();

    // 스냅샷 증감 또는 8시간 변화율 표시
    const snap = getSavedSnapshot();
    const diffEl = document.getElementById('snap-diff-spot');
    if (snap && snap.spotPrice > 0) {
        const dSpot = spotRef - snap.spotPrice;
        diffEl.innerText = `${dSpot >= 0 ? '+' : ''}${dSpot.toFixed(coin === 'BTC' ? 0 : 1)}`;
        diffEl.className = `text-xs font-num font-semibold ${dSpot >= 0 ? 'text-pos' : 'text-neg'}`;
    } else if (st.spot8hAgo > 0) {
        const chg8h = ((spotRef - st.spot8hAgo) / st.spot8hAgo) * 100;
        const isShock = Math.abs(chg8h) >= 4.0;
        diffEl.innerText = `8h ${chg8h >= 0 ? '+' : ''}${chg8h.toFixed(2)}%`;
        diffEl.className = `text-xs font-num font-semibold ${
            isShock
                ? 'px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-600/60'
                : (chg8h >= 0 ? 'text-pos' : 'text-neg')
        }`;
    }
}

function updateCryptoLiveDvolHeader(coin) {
    const st = cryptoState[coin];
    const effectiveDvol = st.dvol30 > 0 ? st.dvol30 : st.atmIv30Fallback;
    const ivLabelEl = document.getElementById('iv-label-text');
    if (ivLabelEl) ivLabelEl.innerText = `${coin} DVOL (30D)`;

    const valIvEl = document.getElementById('val-iv');
    if (valIvEl) valIvEl.innerText = effectiveDvol > 0 ? effectiveDvol.toFixed(1) + "%" : "--";

    const snap = getSavedSnapshot();
    const diffEl = document.getElementById('snap-diff-iv');
    if (!diffEl) return;

    if (snap && snap.iv30 > 0 && effectiveDvol > 0) {
        const dIv = effectiveDvol - snap.iv30;
        diffEl.innerText = `${dIv >= 0 ? '+' : ''}${dIv.toFixed(2)}%p`;
        diffEl.className = `text-xs font-num font-semibold ${dIv >= 0 ? 'text-neg' : 'text-pos'}`;
    } else if (st.atmIv7d > 0 && effectiveDvol > 0) {
        const spread = st.atmIv7d - effectiveDvol;
        const isBackw = spread > 1.0;
        diffEl.innerText = `7D ${st.atmIv7d.toFixed(1)}%${isBackw ? ' 역전' : ''}`;
        diffEl.className = `text-xs font-num font-semibold ${
            isBackw
                ? 'px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-600/60'
                : 'text-zinc-300'
        }`;
    } else {
        diffEl.innerText = "";
    }
}

// 최근 8시간 실체결 플로우 브리지 집계
function summarize8hTradesBridge(coin) {
    const st = cryptoState[coin];
    const cutoffMs = Date.now() - CRYPTO_8H_MS;
    const byKey = {}; // `${expStr}_${strike}_${C|P}` -> { buyVol, sellVol, netTaker, blockVol, blockCount }
    let totalBuy = 0;
    let totalSell = 0;
    let delayedBlockCount = 0;
    let delayedBlockVol = 0;
    let tradeCount = 0;

    for (const rec of st.trades8hMap.values()) {
        if (rec.timestamp < cutoffMs) continue;
        if (cryptoChainScope === "inverse" && rec.isUsdc) continue;
        if (cryptoChainScope === "usdc" && rec.isInverse) continue;

        tradeCount++;
        const key = `${rec.expStr}_${rec.strike}_${rec.isCall ? 'C' : 'P'}`;
        if (!byKey[key]) {
            byKey[key] = { buyVol: 0, sellVol: 0, netTaker: 0, blockVol: 0, blockCount: 0 };
        }
        if (rec.direction === "buy") {
            byKey[key].buyVol += rec.amount;
            byKey[key].netTaker += rec.amount;
            totalBuy += rec.amount;
        } else {
            byKey[key].sellVol += rec.amount;
            byKey[key].netTaker -= rec.amount;
            totalSell += rec.amount;
        }
        if (rec.blockDelayed || rec.isBlock) {
            byKey[key].blockVol += rec.amount;
            byKey[key].blockCount += 1;
            if (rec.blockDelayed) {
                delayedBlockCount += 1;
                delayedBlockVol += rec.amount;
            }
        }
    }

    return {
        byKey,
        tradeCount,
        totalBuy,
        totalSell,
        netTaker: totalBuy - totalSell,
        delayedBlockCount,
        delayedBlockVol
    };
}

// 상단 크립토 멀티베뉴 점유율 & 8시간 브리지 진단 패널 렌더링
function renderCryptoBridgeStrip(coin, venueTotals, flowSummary, spotRef, spot8hChgPct, isBackwardation, clockState) {
    const stripEl = document.getElementById('crypto-bridge-strip');
    if (!stripEl) return;

    const { deribitOi, okxOi, bybitOi, deribitDelayedVol24h } = venueTotals;
    const liveAuxOi = okxOi + bybitOi;
    const grandOi = Math.max(deribitOi + liveAuxOi, 1e-6);
    const deribitShare = ((deribitOi / grandOi) * 100).toFixed(1);
    const okxShare = ((okxOi / grandOi) * 100).toFixed(1);
    const bybitShare = ((bybitOi / grandOi) * 100).toFixed(1);

    const st = cryptoState[coin];
    const okxDelta = (st.okxBaselineTotal !== null && st.venueStatus.okx) ? (okxOi - st.okxBaselineTotal) : 0;
    const bybitDelta = (st.bybitBaselineTotal !== null && st.venueStatus.bybit) ? (bybitOi - st.bybitBaselineTotal) : 0;
    const liveAuxDelta = okxDelta + bybitDelta;

    const isRedShock = Math.abs(spot8hChgPct) >= 4.0;
    let zoneBadgeHtml = "";
    if (isRedShock) {
        zoneBadgeHtml = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>8h 현물 ${spot8hChgPct >= 0 ? '+' : ''}${spot8hChgPct.toFixed(1)}% 급변 · 단기 OI 단독 판독 주의</span>`;
    } else if (clockState.isFinalHourImmediate) {
        zoneBadgeHtml = `<span class="status-pill status-pill-teal"><span class="status-pill-dot bg-teal-300"></span>16~17시 KST 지연 Block RFQ 전량 공시 구간</span>`;
    } else {
        zoneBadgeHtml = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>T3·T4 거시 신뢰(85~95%) · T1·T2 8h 유량 보정 활성</span>`;
    }

    const netFlowCls = flowSummary.netTaker >= 0 ? "text-pos" : "text-neg";
    const auxDeltaStr = Math.abs(liveAuxDelta) >= 0.5
        ? ` <span class="${liveAuxDelta >= 0 ? 'text-pos' : 'text-neg'}">(세션 Δ ${fmtSignedCoin(liveAuxDelta)})</span>`
        : "";

    stripEl.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">
            <!-- 1. 멀티베뉴 OI 분포 (Deribit t-8h vs OKX·Bybit Live 0h) -->
            <div class="metric-cell p-3.5">
                <div class="flex items-center justify-between mb-2 gap-2">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">Multi-Venue OI Breakdown</span>
                    <span class="text-xs font-num text-zinc-300 font-medium">총 ${fmtCoinAmt(deribitOi + liveAuxOi)} ${coin} (${fmtLargeUSD((deribitOi + liveAuxOi) * spotRef)})</span>
                </div>
                <div class="w-full h-2 bg-zinc-900 rounded-full overflow-hidden flex mb-2.5">
                    <div style="width:${deribitShare}%" class="bg-amber-500" title="Deribit ${deribitShare}%"></div>
                    <div style="width:${okxShare}%" class="bg-teal-400" title="OKX Live ${okxShare}%"></div>
                    <div style="width:${bybitShare}%" class="bg-sky-400" title="Bybit Live ${bybitShare}%"></div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs font-num">
                    <span class="text-amber-300">Deribit(t−8h) <strong class="text-amber-200">${fmtCoinAmt(deribitOi)}</strong> (${deribitShare}%)</span>
                    <span class="text-teal-300">OKX·Bybit(실시간) <strong class="text-teal-200">${fmtCoinAmt(liveAuxOi)}</strong> (${(parseFloat(okxShare) + parseFloat(bybitShare)).toFixed(1)}%)${auxDeltaStr}</span>
                </div>
            </div>

            <!-- 2. 8시간 실체결 플로우 브리지 & 지연 Block RFQ -->
            <div class="metric-cell p-3.5">
                <div class="flex items-center justify-between mb-2 gap-2">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">8H Real-Time Flow Bridge</span>
                    <span class="text-xs font-num text-zinc-300 font-medium">최근 8h 체결 ${flowSummary.tradeCount.toLocaleString('en-US')}건</span>
                </div>
                <div class="flex items-baseline justify-between gap-2 flex-wrap">
                    <div class="font-num text-base font-bold ${netFlowCls}">
                        순 테이커 ${fmtSignedCoin(flowSummary.netTaker)} ${coin}
                    </div>
                    <div class="text-xs font-num text-zinc-300">
                        매수 <span class="text-pos font-semibold">${fmtCoinAmt(flowSummary.totalBuy)}</span> · 매도 <span class="text-neg font-semibold">${fmtCoinAmt(flowSummary.totalSell)}</span>
                    </div>
                </div>
                <div class="text-xs text-zinc-300 mt-1.5 flex items-center justify-between flex-wrap gap-1.5 font-num">
                    <span>24h 지연 블록: <strong class="text-white">${fmtCoinAmt(deribitDelayedVol24h)} ${coin}</strong></span>
                    <span>8h 공시 RFQ: <strong class="${flowSummary.delayedBlockCount > 0 ? 'text-amber-300' : 'text-zinc-200'}">${flowSummary.delayedBlockCount}건 (${fmtCoinAmt(flowSummary.delayedBlockVol)})</strong></span>
                </div>
            </div>

            <!-- 3. 시차 신뢰도 레짐 & 기간구조 진단 -->
            <div class="metric-cell p-3.5 flex flex-col justify-between gap-1.5">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">8H Lag Guard &amp; Term Structure</span>
                    <span class="text-xs font-num font-semibold ${isBackwardation ? 'text-rose-300' : 'text-zinc-300'}">
                        ${isBackwardation ? '7D > 30D 백워데이션' : '기간구조 정상 (Contango)'}
                    </span>
                </div>
                <div class="my-0.5">${zoneBadgeHtml}</div>
                <div class="text-xs text-zinc-300">
                    회전율 분자: <code class="text-white font-semibold">volume_realtime</code> 전용 · ${cryptoVenueMode === 'multi' ? 'GEX에 OKX·Bybit 실시간 OI 병합 중' : 'Deribit 단독 OI 연산 중'}
                </div>
            </div>
        </div>
    `;
}

function processCryptoFullChain(coin) {
    const st = cryptoState[coin];
    if (!st || !Array.isArray(st.deribitInverseRaw)) return;

    const clockState = getCryptoSettlementClockState();
    const clockBadge = document.getElementById('clock-mode-badge');
    if (clockBadge) {
        clockBadge.innerText = clockState.badgeText;
        clockBadge.className = `px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${clockState.badgeStyle}`;
    }

    updateCryptoLiveSpotHeader(coin);
    const spotRef = st.indexSpot > 0 ? st.indexSpot : perpPrice;
    if (spotRef <= 0) return;

    const spot8hChgPct = st.spot8hAgo > 0 ? ((spotRef - st.spot8hAgo) / st.spot8hAgo) * 100 : 0;

    // 1. Deribit Inverse + USDC 옵션 파싱
    const expMap = {};
    const parsedOptions = [];
    const contractMergeMap = {}; // `${expStr}_${strike}_${C|P}` 단위 통합
    let totalDeribitOi = 0;
    let totalDelayedVol24h = 0;

    const ingestDeribitList = (rawList, expectedUsdc) => {
        if (!Array.isArray(rawList)) return;
        for (let i = 0; i < rawList.length; i++) {
            const item = rawList[i];
            const p = parseDeribitInstrument(item.instrument_name);
            if (!p || p.baseAsset !== coin) continue;
            if (expectedUsdc && !p.isUsdc) continue;
            if (!expectedUsdc && p.isUsdc) continue;

            if (!expMap[p.expStr]) {
                expMap[p.expStr] = {
                    expStr: p.expStr,
                    yyyy: p.yyyy,
                    mm: p.mm,
                    dd: p.dd,
                    dt: new Date(p.expUtcMs),
                    forwardPrice: 0,
                    fwdSamples: 0
                };
            }

            const uPrice = parseFloat(item.underlying_price) || 0;
            if (uPrice > 0 && !p.isUsdc) {
                const eObj = expMap[p.expStr];
                eObj.forwardPrice = (eObj.forwardPrice * eObj.fwdSamples + uPrice) / (eObj.fwdSamples + 1);
                eObj.fwdSamples += 1;
            }

            const rawIv = parseFloat(item.mark_iv) || 0;
            const iv = rawIv > 0 ? rawIv / 100.0 : 0;
            const oi = parseFloat(item.open_interest) || 0;
            const volRt = (item.volume_realtime !== undefined && item.volume_realtime !== null)
                ? (parseFloat(item.volume_realtime) || 0)
                : (parseFloat(item.volume) || 0);
            const volDelayed = parseFloat(item.volume_delayed) || 0;
            const bidP = parseFloat(item.bid_price);
            const askP = parseFloat(item.ask_price);
            const hasTwoSided = isFinite(bidP) && isFinite(askP) && bidP > 0 && askP > 0;
            const relSpread = hasTwoSided ? ((askP - bidP) / Math.max(1e-6, (askP + bidP) * 0.5)) : 99;
            const isClean = hasTwoSided && relSpread <= 1.25;

            totalDeribitOi += oi;
            totalDelayedVol24h += volDelayed;

            const key = `${p.expStr}_${p.strike}_${p.isCall ? 'C' : 'P'}`;
            if (!contractMergeMap[key]) {
                contractMergeMap[key] = {
                    expStr: p.expStr,
                    strike: p.strike,
                    isCall: p.isCall,
                    deribitInverseOi: 0,
                    deribitUsdcOi: 0,
                    deribitOi: 0,
                    liveAuxOi: 0,
                    oi: 0,
                    vol: 0,
                    volDelayed: 0,
                    iv: 0,
                    ivWeight: 0,
                    hasTwoSidedQuote: false,
                    isCleanQuote: false,
                    ivInterpolated: false
                };
            }

            const rec = contractMergeMap[key];
            if (p.isInverse) rec.deribitInverseOi += oi;
            else rec.deribitUsdcOi += oi;
            rec.deribitOi += oi;
            rec.vol += volRt;
            rec.volDelayed += volDelayed;
            if (hasTwoSided) rec.hasTwoSidedQuote = true;
            if (isClean) rec.isCleanQuote = true;

            if (iv > 0.005) {
                const w = Math.max(oi + volRt, 1);
                rec.iv = (rec.iv * rec.ivWeight + iv * w) / (rec.ivWeight + w);
                rec.ivWeight += w;
            }
        }
    };

    if (cryptoChainScope !== "usdc") ingestDeribitList(st.deribitInverseRaw, false);
    if (cryptoChainScope !== "inverse") ingestDeribitList(st.deribitUsdcRaw, true);

    // 2. OKX + Bybit 실시간(0h) OI 오버레이 결합
    let totalOkxOi = 0;
    let totalBybitOi = 0;
    Object.values(st.okxOiMap).forEach(v => { totalOkxOi += v; });
    Object.values(st.bybitOiMap).forEach(v => { totalBybitOi += v; });

    const allAuxKeys = new Set([...Object.keys(st.okxOiMap), ...Object.keys(st.bybitOiMap)]);
    allAuxKeys.forEach(key => {
        const auxVal = (st.okxOiMap[key] || 0) + (st.bybitOiMap[key] || 0);
        if (auxVal <= 0) return;
        if (contractMergeMap[key]) {
            contractMergeMap[key].liveAuxOi += auxVal;
        } else {
            const parts = key.split('_');
            const expStr = parts[0];
            const strike = parseFloat(parts[1]);
            const isCall = parts[2] === 'C';
            if (expMap[expStr] && strike > 0) {
                contractMergeMap[key] = {
                    expStr,
                    strike,
                    isCall,
                    deribitInverseOi: 0,
                    deribitUsdcOi: 0,
                    deribitOi: 0,
                    liveAuxOi: auxVal,
                    oi: 0,
                    vol: 0,
                    volDelayed: 0,
                    iv: 0,
                    ivWeight: 0,
                    ivInterpolated: false
                };
            }
        }
    });

    Object.values(contractMergeMap).forEach(rec => {
        rec.oi = cryptoVenueMode === "multi"
            ? (rec.deribitOi + rec.liveAuxOi)
            : rec.deribitOi;
        parsedOptions.push(rec);
    });

    // 3. 7D ATM IV 및 30D DVOL 기간구조 산출
    st.atmIv7d = computeCryptoAtmIvDays(parsedOptions, expMap, spotRef, clockState.evalTimeMs, 7);
    st.atmIv30Fallback = computeCryptoAtmIvDays(parsedOptions, expMap, spotRef, clockState.evalTimeMs, 30);
    const effectiveDvol = st.dvol30 > 0 ? st.dvol30 : st.atmIv30Fallback;
    if (typeof refreshCryptoIvrMetrics === "function") refreshCryptoIvrMetrics(coin);
    const isBackwardation = st.atmIv7d > 0 && effectiveDvol > 0 && (st.atmIv7d - effectiveDvol) > 1.0;

    interpolateMissingIVs(parsedOptions, (effectiveDvol > 0 ? effectiveDvol : 52.0) / 100.0);
    updateCryptoLiveDvolHeader(coin);

    // 4. 8시간 실체결 플로우 브리지 집계 및 상단 진단 바 업데이트
    const flowSummary = summarize8hTradesBridge(coin);
    renderCryptoBridgeStrip(
        coin,
        { deribitOi: totalDeribitOi, okxOi: totalOkxOi, bybitOi: totalBybitOi, deribitDelayedVol24h: totalDelayedVol24h },
        flowSummary,
        spotRef,
        spot8hChgPct,
        isBackwardation,
        clockState
    );

    // 5. 4-Tier 만기 선정
    const selected = selectCryptoFourTiers(expMap, clockState.evalTimeMs);
    if (!selected) return;

    const cadEl = document.getElementById('cadence-badge');
    if (cadEl) {
        cadEl.innerText = selected.cadenceInfo.badge;
        cadEl.className = `px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${selected.cadenceInfo.style}`;
    }

    const { l0, l1, lM, lNM } = selected.labels;
    document.getElementById('tab-title-0dte').innerText = l0;
    document.getElementById('tab-title-1dte').innerText = l1;
    document.getElementById('tab-title-monthly').innerText = lM;
    document.getElementById('tab-title-nextmonth').innerText = lNM;

    document.getElementById('0dte-panel-title').innerText = `${coin} ${l0} 미시구조`;
    document.getElementById('1dte-panel-title').innerText = `${coin} ${l1} 미시구조`;
    document.getElementById('monthly-panel-title').innerText = `${coin} ${lM} 미시구조`;
    document.getElementById('nextmonth-panel-title').innerText = `${coin} ${lNM} 미시구조`;

    document.getElementById('tab-sub-0dte').innerText = `${selected.exp0.expStr} · ${selected.exp0.desc}`;
    document.getElementById('tab-sub-1dte').innerText = `${selected.exp1.expStr} · ${selected.exp1.desc}`;
    document.getElementById('tab-sub-monthly').innerText = `${selected.expM.expStr} · ${selected.expM.desc}`;
    document.getElementById('tab-sub-nextmonth').innerText = `${selected.expNM.expStr} · ${selected.expNM.desc}`;

    document.getElementById('0dte-expiry-badge').innerText = `${selected.exp0.expStr} · ${selected.exp0.desc}`;
    document.getElementById('1dte-expiry-badge').innerText = `${selected.exp1.expStr} · ${selected.exp1.desc}`;
    document.getElementById('monthly-expiry-badge').innerText = `${selected.expM.expStr} · ${selected.expM.desc}`;
    document.getElementById('nextmonth-expiry-badge').innerText = `${selected.expNM.expStr} · ${selected.expNM.desc}`;

    st.metrics = {};
    st.tierSummaries = {};
    latestMetrics = st.metrics;

    st.exportState = {
        isCrypto: true,
        capturedAt: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }),
        symbol: coin,
        cadence: selected.cadenceInfo.badge,
        sessionMode: clockState.badgeText,
        chainScope: cryptoChainScope,
        venueMode: cryptoVenueMode,
        dealerMode: cryptoDealerMode,
        inverseDeltaAdj: cryptoInverseDeltaAdj,
        indexSpot: spotRef,
        spot8hAgo: st.spot8hAgo,
        spot8hChgPct,
        dvol30: effectiveDvol,
        atmIv7d: st.atmIv7d,
        ivr52w: st.ivr52w !== null ? Number(st.ivr52w.toFixed(1)) : "",
        ivp52w: st.ivp52w !== null ? Number(st.ivp52w.toFixed(1)) : "",
        rvShortPct: st.rv7d !== null ? Number(st.rv7d.toFixed(2)) : "",
        rv30dPct: st.rv30d !== null ? Number(st.rv30d.toFixed(2)) : "",
        vrp30dPctP: (effectiveDvol > 0 && st.rv30d !== null) ? Number((effectiveDvol - st.rv30d).toFixed(2)) : "",
        termOrWingSpreadPctP: (effectiveDvol > 0 && st.atmIv30Fallback > 0) ? Number((effectiveDvol - st.atmIv30Fallback).toFixed(2)) : "",
        t1GexSharePct: 0,
        structuralGexUsd: 0,
        deribitTotalOi: totalDeribitOi,
        okxTotalOi: totalOkxOi,
        bybitTotalOi: totalBybitOi,
        tiers: []
    };
    latestExportState = st.exportState;

    const ctx = { coin, spotRef, spot8hChgPct, effectiveDvol, isBackwardation, clockState, flowByKey: flowSummary.byKey };
    runCryptoQuantEngine(parsedOptions, selected.exp0, ctx, "0dte", l0);
    runCryptoQuantEngine(parsedOptions, selected.exp1, ctx, "1dte", l1);
    runCryptoQuantEngine(parsedOptions, selected.expM, ctx, "monthly", lM);
    runCryptoQuantEngine(parsedOptions, selected.expNM, ctx, "nextmonth", lNM);

    finalizeCryptoCrossTierRegimes(coin, spotRef, effectiveDvol, isBackwardation);
    switchTab(currentActiveTab);
}

function finalizeCryptoCrossTierRegimes(coin, spotRef, effectiveDvol, isBackwardation) {
    const st = cryptoState[coin];
    if (!st) return;

    const isNegativeVrp = effectiveDvol > 0 && st.rv30d !== null && st.rv30d > effectiveDvol;
    const allSummaries = Object.values(st.tierSummaries);
    const totalAbsGex = allSummaries.reduce((acc, s) => acc + Math.abs(s.netG || 0), 0);
    const t1 = st.tierSummaries["0dte"];
    const t3 = st.tierSummaries["monthly"];
    const t4 = st.tierSummaries["nextmonth"];
    const t1SharePct = (t1 && totalAbsGex > 0) ? (Math.abs(t1.netG || 0) / totalAbsGex) * 100 : 0;
    const structuralGex = ((t3 ? t3.netG : 0) || 0) + ((t4 ? t4.netG : 0) || 0);

    if (st.exportState) {
        st.exportState.t1GexSharePct = Number(t1SharePct.toFixed(1));
        st.exportState.structuralGexUsd = Math.round(structuralGex);
    }

    const snap = getSavedSnapshot();
    const snapDeltaIv = (snap && snap.iv30 > 0 && effectiveDvol > 0) ? (effectiveDvol - snap.iv30) : null;
    const fundingOverheated = perpFundingRate !== null && !isNaN(perpFundingRate) && Math.abs(perpFundingRate) >= 0.00025;

    Object.entries(st.tierSummaries).forEach(([prefixId, s]) => {
        const sharePct = totalAbsGex > 0 ? (Math.abs(s.netG || 0) / totalAbsGex) * 100 : 0;
        s.tierGexSharePct = sharePct;

        const regime = classifyMarketRegime({
            isCrypto: true,
            coin,
            spotRef,
            fwdRef: s.fwd0,
            zeroGammaPrice: s.zeroGammaPrice,
            netG: s.netG,
            netVanna: s.netVanna,
            skew25d: s.skew,
            tierAtmIv: s.tierAtmIvPct,
            iv30: effectiveDvol,
            isBackwardation,
            isNegativeVrp,
            dealerModeSqueeze: cryptoDealerMode === "squeeze",
            topPWall: s.topPWall,
            topCWall: s.topCWall,
            tierGexSharePct: sharePct,
            isOpexImminent: s.dte <= 2,
            snapDeltaIv,
            fundingOverheated
        });

        const ngSubEl = document.getElementById(`${prefixId}-netgamma-sub`);
        if (ngSubEl) {
            const baseLabel = s.netG >= 0 ? "완충" : "스퀴즈";
            ngSubEl.innerText = `${baseLabel} · GEX 비중 ${sharePct.toFixed(0)}%`;
        }

        const regimeBanner = document.getElementById(`${prefixId}-regime-banner`);
        if (regimeBanner) {
            regimeBanner.className = `w-full md:w-auto px-3.5 py-1.5 rounded-md border text-xs md:text-[13px] font-semibold flex items-center justify-between gap-3 ${regime.bannerClass}`;
            regimeBanner.innerHTML = `
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="w-2 h-2 rounded-full ${regime.dotClass}"></span>
                    <span>${regime.title}</span>
                    <span class="text-zinc-300 font-normal hidden sm:inline">| ${regime.detail}</span>
                    ${regime.pillsHtml}
                </div>`;
        }

        if (st.exportState && Array.isArray(st.exportState.tiers)) {
            const tierRow = st.exportState.tiers.find(tr => tr.tierId === prefixId);
            if (tierRow) {
                tierRow.regime = regime.code;
                tierRow.tierGexSharePct = Number(sharePct.toFixed(1));
            }
        }
    });
}

function runCryptoQuantEngine(allOptions, expInfo, ctx, prefixId, tierLabel) {
    const { coin, spotRef, spot8hChgPct, isBackwardation, clockState, flowByKey } = ctx;
    const options = allOptions.filter(o => o.expStr === expInfo.expStr);
    if (options.length === 0 || spotRef <= 0) return;

    const fwd0 = expInfo.forwardPrice > 0 ? expInfo.forwardPrice : spotRef;
    const fwdRatio = fwd0 / spotRef;
    const T_years = Math.max((expInfo.dt.getTime() - clockState.evalTimeMs) / (1000 * 3600 * 24 * 365), 0.00006);

    const strikes = new Set();
    const callOiMap = {}, putOiMap = {};
    const callDeribitOiMap = {}, putDeribitOiMap = {};
    const callLiveAuxOiMap = {}, putLiveAuxOiMap = {};
    const callVolMap = {}, putVolMap = {};
    const callDelVolMap = {}, putDelVolMap = {};
    const callIvMap = {}, putIvMap = {};
    const strikeGexMap = {};

    // 1차 패스: 스트라이크 맵 구성 및 Black-76 델타(25D 스큐 측정용 표준 bsDelta 포함)
    options.forEach(opt => {
        strikes.add(opt.strike);
        const linearShare = opt.oi > 0 ? (opt.deribitUsdcOi + opt.liveAuxOi) / opt.oi : 0;
        const isMostlyInverse = linearShare < 0.5;
        const g = calc_black76_advanced(fwd0, opt.strike, T_years, opt.iv, opt.isCall, isMostlyInverse, cryptoInverseDeltaAdj);
        opt._greeks = g;
        opt.bsDelta = g.bsDelta;

        if (opt.isCall) {
            callOiMap[opt.strike] = (callOiMap[opt.strike] || 0) + opt.oi;
            callDeribitOiMap[opt.strike] = (callDeribitOiMap[opt.strike] || 0) + opt.deribitOi;
            callLiveAuxOiMap[opt.strike] = (callLiveAuxOiMap[opt.strike] || 0) + opt.liveAuxOi;
            callVolMap[opt.strike] = (callVolMap[opt.strike] || 0) + opt.vol;
            callDelVolMap[opt.strike] = (callDelVolMap[opt.strike] || 0) + opt.volDelayed;
            if (opt.iv > 0) callIvMap[opt.strike] = opt.iv;
        } else {
            putOiMap[opt.strike] = (putOiMap[opt.strike] || 0) + opt.oi;
            putDeribitOiMap[opt.strike] = (putDeribitOiMap[opt.strike] || 0) + opt.deribitOi;
            putLiveAuxOiMap[opt.strike] = (putLiveAuxOiMap[opt.strike] || 0) + opt.liveAuxOi;
            putVolMap[opt.strike] = (putVolMap[opt.strike] || 0) + opt.vol;
            putDelVolMap[opt.strike] = (putDelVolMap[opt.strike] || 0) + opt.volDelayed;
            if (opt.iv > 0) putIvMap[opt.strike] = opt.iv;
        }
    });

    // DVOL |Δ|<0.05 윙 절삭 + 양방향 호가 필터 기반 25D Skew(RR25), 25D Butterfly(BF25) 및 ±1σ 기대변동폭 산출
    const T_em_years = Math.max((expInfo.dt.getTime() - clockState.evalTimeMs) / (86400000 * 365), (1 / 24) / 365);
    const surface = computeTierSurfaceAndExpectedMove(options, fwd0, spotRef, T_em_years, true);
    const skew = surface.skew25d;
    const bf25 = surface.bf25d;
    const tierAtmIvPct = surface.tierAtmIvPct;
    const effectiveDealerMode = cryptoDealerMode === "squeeze" ? "squeeze" : "standard";

    const totalCallOi = Object.values(callOiMap).reduce((a, b) => a + b, 0);
    const totalPutOi = Object.values(putOiMap).reduce((a, b) => a + b, 0);
    const totalCallVol = Object.values(callVolMap).reduce((a, b) => a + b, 0);
    const totalPutVol = Object.values(putVolMap).reduce((a, b) => a + b, 0);
    const pcr = totalCallOi > 0 ? (totalPutOi / totalCallOi) : 0;
    const volPcr = totalCallVol > 0 ? (totalPutVol / totalCallVol) : 0;

    // 계층별 8h 시차 신뢰도 배지 (Green / Amber / Red Zone)
    const isShortTier = (prefixId === "0dte" || prefixId === "1dte");
    const isRedZone = isShortTier && Math.abs(spot8hChgPct) >= 4.0;
    const oiNoticeEl = document.getElementById(`${prefixId}-oi-lag-notice`);
    if (oiNoticeEl) {
        if (isRedZone) {
            oiNoticeEl.innerHTML = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RED · 8h 현물 급변(${spot8hChgPct >= 0 ? '+' : ''}${spot8hChgPct.toFixed(1)}%) · 우측 유량 우선</span>`;
        } else if (isShortTier) {
            oiNoticeEl.innerHTML = `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>단기 · Deribit(t−8h) + 실시간 OI 병기 (${coin})</span>`;
        } else {
            oiNoticeEl.innerHTML = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>거시 누적재고 신뢰구간 85~95% (${coin})</span>`;
        }
    }

    // Max Pain (USD 정산 손실 기준 합산)
    let minPain = Infinity, maxPainStrike = 0;
    strikes.forEach(K => {
        let pain = 0;
        for (let i = 0; i < options.length; i++) {
            const opt = options[i];
            if (opt.oi <= 0) continue;
            if (opt.isCall && K > opt.strike) pain += (K - opt.strike) * opt.oi;
            else if (!opt.isCall && K < opt.strike) pain += (opt.strike - K) * opt.oi;
        }
        if (pain < minPain) { minPain = pain; maxPainStrike = K; }
    });

    // 그릭스 합산 (승수 = 1 Coin)
    let netD = 0, netG = 0, netTheta = 0, netVega = 0, netVanna = 0, netCharm = 0, netVomma = 0;
    for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        if (opt.oi <= 0) continue;
        const g = opt._greeks;
        const dealerMult = getCryptoDealerMultiplier(opt.isCall, effectiveDealerMode);
        const optGex = (g.gamma * fwd0 * fwd0 * 0.01) * opt.oi * dealerMult;
        strikeGexMap[opt.strike] = (strikeGexMap[opt.strike] || 0) + optGex;

        netD += g.delta * opt.oi;
        netG += optGex;
        netTheta += g.theta * opt.oi;
        netVega += g.vega * opt.oi;
        netVanna += g.vanna * opt.oi * dealerMult;
        netCharm += g.charm * opt.oi * dealerMult;
        netVomma += g.vomma * opt.oi * dealerMult;
    }

    // Zero Gamma / Zero Delta 스캔 (±25% 구간, Black-76 선도가 비례 스캔)
    const scanRange = 0.25;
    const stepsCount = 160;
    const minPrice = spotRef * (1 - scanRange);
    const maxPrice = spotRef * (1 + scanRange);
    const step = (maxPrice - minPrice) / stepsCount;

    let prevGex = null, prevNetD = null, prevPrice = null;
    const gexCrossings = [], deltaCrossings = [];

    for (let sIdx = 0; sIdx <= stepsCount; sIdx++) {
        const simP = minPrice + sIdx * step;
        const simF = simP * fwdRatio;
        let simNetD = 0, simNetGex = 0;

        for (let i = 0; i < options.length; i++) {
            const opt = options[i];
            if (opt.oi <= 0) continue;
            const isMostlyInverse = ((opt.deribitUsdcOi + opt.liveAuxOi) / opt.oi) < 0.5;
            const sg = calc_black76_fast(simF, opt.strike, T_years, opt.iv, opt.isCall, isMostlyInverse, cryptoInverseDeltaAdj);
            simNetD += sg.delta * opt.oi;
            simNetGex += (sg.gamma * simF * simF * 0.01) * opt.oi * getCryptoDealerMultiplier(opt.isCall, effectiveDealerMode);
        }

        if (prevNetD !== null && ((prevNetD < 0 && simNetD >= 0) || (prevNetD > 0 && simNetD <= 0)) && Math.abs(prevNetD - simNetD) > 0) {
            const ratio = Math.abs(prevNetD) / (Math.abs(prevNetD) + Math.abs(simNetD));
            deltaCrossings.push(prevPrice + ratio * step);
        }
        if (prevGex !== null && ((prevGex < 0 && simNetGex >= 0) || (prevGex > 0 && simNetGex <= 0)) && Math.abs(prevGex - simNetGex) > 0) {
            const ratio = Math.abs(prevGex) / (Math.abs(prevGex) + Math.abs(simNetGex));
            gexCrossings.push(prevPrice + ratio * step);
        }
        prevGex = simNetGex;
        prevNetD = simNetD;
        prevPrice = simP;
    }

    const zeroDeltaPrice = deltaCrossings.length > 0
        ? deltaCrossings.reduce((p, c) => Math.abs(c - spotRef) < Math.abs(p - spotRef) ? c : p)
        : 0;
    const zeroGammaPrice = gexCrossings.length > 0
        ? gexCrossings.reduce((p, c) => Math.abs(c - spotRef) < Math.abs(p - spotRef) ? c : p)
        : 0;

    cryptoState[coin].metrics[expInfo.expStr] = {
        maxPainStrike, zeroGammaPrice, zeroDeltaPrice, netG, netD, skew, bf25, tierAtmIvPct, pcr, netVega, netTheta, netVanna, netCharm, netVomma
    };

    const sortedCalls = Object.entries(callOiMap).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const sortedPuts = Object.entries(putOiMap).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const topCWallStrike = sortedCalls.length > 0 ? parseFloat(sortedCalls[0][0]) : 0;
    const topPWallStrike = sortedPuts.length > 0 ? parseFloat(sortedPuts[0][0]) : 0;
    const tierCodeMap = { "0dte": "T1", "1dte": "T2", "monthly": "T3", "nextmonth": "T4" };

    cryptoState[coin].tierSummaries[prefixId] = {
        tierId: prefixId,
        tierCode: tierCodeMap[prefixId] || prefixId,
        expStr: expInfo.expStr,
        dte: expInfo.dte,
        fwd0,
        zeroGammaPrice,
        zeroDeltaPrice,
        netG,
        netVanna,
        skew,
        bf25,
        tierAtmIvPct,
        em1SigmaPct: surface.em1SigmaPct,
        emLow1Sigma: surface.emLow1Sigma,
        emHigh1Sigma: surface.emHigh1Sigma,
        topPWall: topPWallStrike,
        topCWall: topCWallStrike,
        tierGexSharePct: 0
    };

    // 1행 7대 핵심 지표 카드 업데이트 (딜러 헤징 축 우선 / Max Pain 보조)
    document.getElementById(`${prefixId}-maxpain`).innerText = fmtStrike(maxPainStrike);
    document.getElementById(`${prefixId}-zerodelta`).innerText = zeroDeltaPrice > 0 ? fmtCryptoPrice(zeroDeltaPrice, coin) : "범위 외";
    document.getElementById(`${prefixId}-zerogamma`).innerText = zeroGammaPrice > 0 ? fmtCryptoPrice(zeroGammaPrice, coin) : "범위 외";

    const zgSubEl = document.getElementById(`${prefixId}-zerogamma-sub`);
    if (zgSubEl) {
        if (zeroGammaPrice > 0 && spotRef > 0) {
            const dPct = ((zeroGammaPrice - spotRef) / spotRef) * 100;
            zgSubEl.innerText = `지수 대비 ${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}%`;
        } else {
            zgSubEl.innerText = "완충 / 추세가속 분기점";
        }
    }
    const zdSubEl = document.getElementById(`${prefixId}-zerodelta-sub`);
    if (zdSubEl) {
        if (zeroDeltaPrice > 0 && spotRef > 0) {
            const dPct = ((zeroDeltaPrice - spotRef) / spotRef) * 100;
            zdSubEl.innerText = `지수 대비 ${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}%`;
        } else {
            zdSubEl.innerText = "순 델타 중립 균형가";
        }
    }

    document.getElementById(`${prefixId}-pcr`).innerText = pcr.toFixed(2);
    document.getElementById(`${prefixId}-pcr-sub`).innerText = `OI ${pcr.toFixed(2)} · RT Vol ${volPcr.toFixed(2)}`;

    const skewEl = document.getElementById(`${prefixId}-skew`);
    skewEl.innerText = surface.hasValid25d ? `${skew > 0 ? "+" : ""}${skew.toFixed(2)}%p` : "--";
    skewEl.className = `text-xl font-bold font-num ${skew > 0 ? 'text-neg' : 'text-pos'}`;
    const skewSubEl = document.getElementById(`${prefixId}-skew-sub`);
    if (skewSubEl) {
        skewSubEl.innerText = surface.hasValid25d
            ? `P ${surface.put25IvPct.toFixed(1)}% − C ${surface.call25IvPct.toFixed(1)}%`
            : "25Δ Put - Call IV";
    }

    const ndEl = document.getElementById(`${prefixId}-netdelta`);
    const ndSubEl = document.getElementById(`${prefixId}-netdelta-sub`);
    ndEl.innerText = `${fmtSignedCoin(netD)} ${coin}`;
    ndEl.className = `text-xl font-bold font-num ${netD >= 0 ? 'text-pos' : 'text-neg'}`;
    ndSubEl.innerText = `${fmtLargeUSD(netD * spotRef)} (${cryptoInverseDeltaAdj ? '인버스보정' : 'Black-76'})`;

    const ngEl = document.getElementById(`${prefixId}-netgamma`);
    const ngSubEl = document.getElementById(`${prefixId}-netgamma-sub`);
    ngEl.innerText = fmtLargeUSD(netG);
    ngEl.className = `text-xl font-bold font-num ${netG >= 0 ? 'text-pos' : 'text-neg'}`;
    ngSubEl.innerText = netG >= 0 ? "변동성 완화 (완충)" : "추세 가속 (스퀴즈)";

    // 2행: 변동성 곡면(ATM IV · ±1σ · 25D BF) 및 1·2차 그릭스 (Vega · Theta · Vanna · Charm · Vomma)
    const tierIvEl = document.getElementById(`${prefixId}-tieriv`);
    if (tierIvEl) {
        tierIvEl.innerText = tierAtmIvPct > 0
            ? `${tierAtmIvPct.toFixed(1)}% (±${surface.em1SigmaPct.toFixed(1)}%)`
            : "--";
    }
    const emSubEl = document.getElementById(`${prefixId}-em1s-sub`);
    if (emSubEl) {
        emSubEl.innerText = surface.em1SigmaUsd > 0
            ? `${fmtCryptoPrice(surface.emLow1Sigma, coin)} ~ ${fmtCryptoPrice(surface.emHigh1Sigma, coin)}`
            : "기대변동 밴드 없음";
    }

    const bfEl = document.getElementById(`${prefixId}-bf25`);
    if (bfEl) {
        bfEl.innerText = (surface.hasValid25d && tierAtmIvPct > 0)
            ? `${bf25 >= 0 ? '+' : ''}${bf25.toFixed(2)}%p`
            : "--";
        bfEl.className = `text-sm font-bold font-num mt-0.5 ${bf25 >= 3.0 ? 'text-amber-300' : 'text-zinc-100'}`;
    }
    const bfSubEl = document.getElementById(`${prefixId}-bf25-sub`);
    if (bfSubEl) {
        bfSubEl.innerText = (surface.hasValid25d && tierAtmIvPct > 0)
            ? (bf25 >= 3.5 ? "양극단 테일 프리미엄 고조" : (bf25 >= 1.5 ? "완만한 스마일 곡률" : "평탄한 날개 구간"))
            : "0.5(P25+C25)−ATM";
    }

    document.getElementById(`${prefixId}-netvega`).innerText = fmtLargeUSD(netVega) + " /1%";
    document.getElementById(`${prefixId}-nettheta`).innerText = fmtLargeUSD(netTheta) + " /일";

    const vannaEl = document.getElementById(`${prefixId}-netvanna`);
    vannaEl.innerText = `${fmtSignedCoin(netVanna)} ${coin}/1%`;
    vannaEl.className = `text-sm font-bold font-num mt-0.5 ${netVanna >= 0 ? 'text-pos' : 'text-neg'}`;

    const charmEl = document.getElementById(`${prefixId}-netcharm`);
    charmEl.innerText = `${fmtSignedCoin(netCharm)} ${coin}/일`;
    charmEl.className = `text-sm font-bold font-num mt-0.5 ${netCharm >= 0 ? 'text-pos' : 'text-neg'}`;

    const vommaEl = document.getElementById(`${prefixId}-netvomma`);
    if (vommaEl) {
        vommaEl.innerText = fmtLargeUSD(netVomma) + " /1%²";
        vommaEl.className = `text-sm font-bold font-num mt-0.5 ${netVomma >= 0 ? 'text-sky-300' : 'text-rose-300'}`;
    }

    // 스냅샷 증감 배지 표시 (구버전 스냅샷 호환 undefined 가드)
    const snap = getSavedSnapshot();
    if (snap && snap.tiers && snap.tiers[expInfo.expStr]) {
        const prev = snap.tiers[expInfo.expStr];
        renderDiffBadge(`${prefixId}-diff-maxpain`, maxPainStrike - prev.maxPainStrike, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(0));
        renderDiffBadge(`${prefixId}-diff-zerogamma`, zeroGammaPrice - prev.zeroGammaPrice, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(1));
        renderDiffBadge(`${prefixId}-diff-zerodelta`, zeroDeltaPrice - prev.zeroDeltaPrice, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(1));
        renderDiffBadge(`${prefixId}-diff-netgamma`, netG - prev.netG, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-netdelta`, netD - prev.netD, fmtSignedCoin);
        renderDiffBadge(`${prefixId}-diff-skew`, skew - prev.skew, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        renderDiffBadge(`${prefixId}-diff-pcr`, pcr - prev.pcr, v => (v > 0 ? "+" : "") + v.toFixed(2), 'skew');
        if (prev.tierAtmIvPct !== undefined) renderDiffBadge(`${prefixId}-diff-tieriv`, tierAtmIvPct - prev.tierAtmIvPct, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        if (prev.bf25 !== undefined) renderDiffBadge(`${prefixId}-diff-bf25`, bf25 - prev.bf25, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        renderDiffBadge(`${prefixId}-diff-netvega`, netVega - prev.netVega, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-nettheta`, netTheta - prev.netTheta, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-netvanna`, netVanna - prev.netVanna, fmtSignedCoin);
        renderDiffBadge(`${prefixId}-diff-netcharm`, netCharm - prev.netCharm, fmtSignedCoin);
        if (prev.netVomma !== undefined) renderDiffBadge(`${prefixId}-diff-netvomma`, netVomma - prev.netVomma, fmtLargeUSD);
    } else {
        clearTierDiffBadges(prefixId);
    }

    const topCWallStr = sortedCalls.length > 0 ? `${fmtStrike(topCWallStrike)} (${fmtCoinAmt(sortedCalls[0][1])})` : "-";
    const topPWallStr = sortedPuts.length > 0 ? `${fmtStrike(topPWallStrike)} (${fmtCoinAmt(sortedPuts[0][1])})` : "-";

    const sumRow = document.getElementById(`sum-row-${prefixId}`);
    if (sumRow) {
        const zoneTag = isRedZone
            ? `<span class="status-pill status-pill-red" title="최근 8시간 내 현물 ±4% 이상 급변 · 단기 지연 OI 단독 판독 주의"><span class="status-pill-dot bg-rose-400"></span>8h 급변 · OI 주의</span>`
            : (isShortTier
                ? `<span class="status-pill status-pill-amber" title="단기 만기물은 회전이 빠르므로 우측 실시간 체결량(RT Vol) 및 8h 테이커 플로우를 병행 확인"><span class="status-pill-dot bg-amber-400"></span>단기 · 체결량 병행</span>`
                : `<span class="status-pill status-pill-green" title="누적 미결제약정이 두터워 8시간 시차 영향이 적은 거시 지지·저항 신뢰 구간 (85~95%)"><span class="status-pill-dot bg-emerald-400"></span>거시 매물대 신뢰</span>`);

        const ivEmStr = tierAtmIvPct > 0
            ? `<span class="text-white font-semibold">${tierAtmIvPct.toFixed(1)}%</span> <span class="text-xs text-zinc-400">(±${surface.em1SigmaPct.toFixed(1)}%)</span>`
            : '-';
        const skewBfStr = surface.hasValid25d
            ? `<span class="${skew > 0 ? 'text-neg' : 'text-pos'} font-semibold">${(skew > 0 ? "+" : "") + skew.toFixed(1)}%p</span> <span class="text-xs text-zinc-400">BF ${bf25 >= 0 ? '+' : ''}${bf25.toFixed(1)}</span>`
            : '-';

        sumRow.innerHTML = `
            <td class="py-3 px-3">
                <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span class="font-sans font-bold text-white">${tierLabel}</span>
                    <span class="text-xs text-zinc-400 font-num">${expInfo.expStr}</span>
                    ${zoneTag}
                </div>
            </td>
            <td class="py-3 px-3 font-bold text-pivot whitespace-nowrap">${zeroGammaPrice > 0 ? fmtCryptoPrice(zeroGammaPrice, coin) : '-'}</td>
            <td class="py-3 px-3 font-semibold text-zinc-100 whitespace-nowrap">${zeroDeltaPrice > 0 ? fmtCryptoPrice(zeroDeltaPrice, coin) : '-'}</td>
            <td class="py-3 px-3 font-bold whitespace-nowrap ${netG >= 0 ? 'text-pos' : 'text-neg'}">${fmtLargeUSD(netG)}</td>
            <td class="py-3 px-3 font-semibold whitespace-nowrap ${netD >= 0 ? 'text-pos' : 'text-neg'}">${fmtSignedCoin(netD)} ${coin}</td>
            <td class="py-3 px-3 whitespace-nowrap">${ivEmStr}</td>
            <td class="py-3 px-3 whitespace-nowrap">${skewBfStr}</td>
            <td class="py-3 px-3 whitespace-nowrap font-semibold"><span class="text-pos">${topPWallStr}</span> <span class="text-zinc-500 mx-1">–</span> <span class="text-neg">${topCWallStr}</span></td>
            <td class="py-3 px-3 font-medium text-zinc-400 whitespace-nowrap">${fmtStrike(maxPainStrike)}</td>
        `;
    }

    // 좌측 OI Top 10: 통합/Deribit OI + 실시간 OKX·Bybit OI 병기 (단일 셀 뎁스 바 적용)
    const renderCryptoOiTop10 = (sortedList, auxMap, elId, isCall) => {
        const tbody = document.getElementById(elId);
        if (sortedList.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="text-center py-6 text-zinc-400 font-sans text-xs">데이터 없음</td></tr>`;
            return;
        }
        const maxOi = Math.max(...sortedList.map(x => x[1]), 1e-6);
        const depthCls = isCall ? "depth-cell-call" : "depth-cell-put";

        tbody.innerHTML = sortedList.map(([strikeStr, oi], idx) => {
            const strike = parseFloat(strikeStr);
            const liveAux = auxMap[strike] || 0;
            const pct = Math.min(100, Math.round((oi / maxOi) * 100));
            const rankCls = idx < 3 ? "text-zinc-100 font-bold" : "text-zinc-400";
            const strikeCls = isCall ? "text-rose-300" : "text-emerald-300";

            return `
                <tr class="hover:bg-zinc-800/50 transition-colors">
                    <td class="py-2 px-2 text-xs ${rankCls}">${String(idx + 1).padStart(2, '0')}</td>
                    <td class="py-2 px-2 font-bold ${strikeCls} whitespace-nowrap">${fmtStrike(strike)}</td>
                    <td class="py-2 px-2 text-right text-white font-semibold ${depthCls}" style="background-size: ${pct}% 100%;">${fmtCoinAmt(oi)}</td>
                    <td class="py-2 px-2 text-right text-teal-300 font-medium">${liveAux > 0 ? fmtCoinAmt(liveAux) : '-'}</td>
                </tr>`;
        }).join('');
    };

    // 우측 실시간 체결량(volume_realtime) Top 10 + 8h 순 테이커 & 지연 블록 표시 (단일 셀 뎁스 바 적용)
    const renderCryptoVolTop10 = (mapRtVol, mapOi, mapDelVol, elId, isCall) => {
        const tbody = document.getElementById(elId);
        const sorted = Object.entries(mapRtVol).filter(w => w[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (sorted.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" class="text-center py-6 text-zinc-400 font-sans text-xs">실시간 체결 없음</td></tr>`;
            return;
        }
        const maxVol = Math.max(...sorted.map(x => x[1]), 1e-6);

        tbody.innerHTML = sorted.map(([strikeStr, rtVol], idx) => {
            const strike = parseFloat(strikeStr);
            const oi = mapOi[strike] || 0;
            const delVol = mapDelVol[strike] || 0;
            const flowRec = flowByKey[`${expInfo.expStr}_${strike}_${isCall ? 'C' : 'P'}`] || null;
            const netTaker = flowRec ? flowRec.netTaker : 0;
            const hasBlock = delVol > 0 || (flowRec && flowRec.blockCount > 0);

            const ratio = oi > 0 ? (rtVol / oi) * 100 : null;
            const turnover = ratio !== null ? ratio.toFixed(0) + "%" : "NEW";
            const isHot = ratio === null || ratio >= 100;
            const pct = Math.min(100, Math.round((rtVol / maxVol) * 100));
            const rankCls = idx < 3 ? "text-zinc-100 font-bold" : "text-zinc-400";
            const strikeCls = isCall ? "text-rose-300" : "text-emerald-300";
            const turnCls = isHot ? "text-amber-200 font-bold bg-amber-500/20 border border-amber-500/35 px-1.5 py-0.5 rounded" : "text-zinc-300";

            const flowStr = Math.abs(netTaker) >= 0.05
                ? `<span class="${netTaker >= 0 ? 'text-pos' : 'text-neg'} font-semibold">${fmtSignedCoin(netTaker)}</span>`
                : `<span class="text-zinc-400">-</span>`;
            const blkTag = hasBlock
                ? `<span class="ml-1.5 px-1.5 py-0.5 text-[11px] font-bold rounded bg-amber-500/20 text-amber-300 border border-amber-500/40" title="지연 블록 체결 ${fmtCoinAmt(delVol)} ${coin}">BLK</span>`
                : "";

            return `
                <tr class="hover:bg-zinc-800/50 transition-colors">
                    <td class="py-2 px-2 text-xs ${rankCls}">${String(idx + 1).padStart(2, '0')}</td>
                    <td class="py-2 px-2 font-bold ${strikeCls} whitespace-nowrap">${fmtStrike(strike)}${blkTag}</td>
                    <td class="py-2 px-2 text-right font-semibold text-white depth-cell-vol" style="background-size: ${pct}% 100%;">${fmtCoinAmt(rtVol)}</td>
                    <td class="py-2 px-2 text-right text-xs font-semibold">${flowStr}</td>
                    <td class="py-2 px-2 text-right text-xs"><span class="${turnCls}">${turnover}</span></td>
                </tr>`;
        }).join('');
    };

    renderCryptoOiTop10(sortedCalls, callLiveAuxOiMap, `${prefixId}-cwalls`, true);
    renderCryptoOiTop10(sortedPuts, putLiveAuxOiMap, `${prefixId}-pwalls`, false);
    renderCryptoVolTop10(callVolMap, callOiMap, callDelVolMap, `${prefixId}-cvol`, true);
    renderCryptoVolTop10(putVolMap, putOiMap, putDelVolMap, `${prefixId}-pvol`, false);

    // CSV 출력용 4계층 크립토 데이터 적재
    if (latestExportState) {
        const tierCodeMap = { "0dte": "T1", "1dte": "T2", "monthly": "T3", "nextmonth": "T4" };
        const buildRankMap = (valMap) => {
            const rankMap = {};
            Object.entries(valMap)
                .filter(x => x[1] > 0)
                .sort((a, b) => b[1] - a[1])
                .forEach(([k], idx) => { rankMap[parseFloat(k)] = idx + 1; });
            return rankMap;
        };

        const callOiRankMap = buildRankMap(callOiMap);
        const putOiRankMap = buildRankMap(putOiMap);
        const callVolRankMap = buildRankMap(callVolMap);
        const putVolRankMap = buildRankMap(putVolMap);

        const strikeRows = Array.from(strikes)
            .sort((a, b) => a - b)
            .map(strike => {
                const cOi = callOiMap[strike] || 0;
                const cVol = callVolMap[strike] || 0;
                const pOi = putOiMap[strike] || 0;
                const pVol = putVolMap[strike] || 0;
                if (cOi <= 0 && cVol <= 0 && pOi <= 0 && pVol <= 0) return null;

                const calcTurn = (vol, oi) => {
                    if (vol <= 0) return 0;
                    if (oi <= 0) return "NEW";
                    return Number(((vol / oi) * 100).toFixed(1));
                };

                const cFlow = flowByKey[`${expInfo.expStr}_${strike}_C`];
                const pFlow = flowByKey[`${expInfo.expStr}_${strike}_P`];

                return {
                    strike,
                    distSpotPct: Number((((strike - spotRef) / spotRef) * 100).toFixed(2)),
                    callOi: Number(cOi.toFixed(2)),
                    callDeribitOi: Number((callDeribitOiMap[strike] || 0).toFixed(2)),
                    callLiveAuxOi: Number((callLiveAuxOiMap[strike] || 0).toFixed(2)),
                    callVol: Number(cVol.toFixed(2)),
                    callDelVol: Number((callDelVolMap[strike] || 0).toFixed(2)),
                    callNetTaker8h: cFlow ? Number(cFlow.netTaker.toFixed(2)) : 0,
                    callTurnPct: calcTurn(cVol, cOi),
                    callIvPct: callIvMap[strike] ? Number((callIvMap[strike] * 100).toFixed(2)) : "",
                    callOiRank: callOiRankMap[strike] || "",
                    callVolRank: callVolRankMap[strike] || "",
                    putOi: Number(pOi.toFixed(2)),
                    putDeribitOi: Number((putDeribitOiMap[strike] || 0).toFixed(2)),
                    putLiveAuxOi: Number((putLiveAuxOiMap[strike] || 0).toFixed(2)),
                    putVol: Number(pVol.toFixed(2)),
                    putDelVol: Number((putDelVolMap[strike] || 0).toFixed(2)),
                    putNetTaker8h: pFlow ? Number(pFlow.netTaker.toFixed(2)) : 0,
                    putTurnPct: calcTurn(pVol, pOi),
                    putIvPct: putIvMap[strike] ? Number((putIvMap[strike] * 100).toFixed(2)) : "",
                    putOiRank: putOiRankMap[strike] || "",
                    putVolRank: putVolRankMap[strike] || "",
                    strikeNetGexUsd: Math.round(strikeGexMap[strike] || 0)
                };
            })
            .filter(Boolean);

        latestExportState.tiers.push({
            tierCode: tierCodeMap[prefixId] || prefixId,
            tierId: prefixId,
            tierLabel,
            expiry: expInfo.expStr,
            dte: expInfo.dte,
            forwardPrice: Number(fwd0.toFixed(2)),
            regime: netG >= 0 ? "COMPRESSION_PIN" : "NEGATIVE_GAMMA_TREND",
            preSettlementLag: isRedZone,
            tierAtmIvPct: Number(tierAtmIvPct.toFixed(2)),
            em1SigmaPct: Number(surface.em1SigmaPct.toFixed(2)),
            emLow1Sigma: Number(surface.emLow1Sigma.toFixed(2)),
            emHigh1Sigma: Number(surface.emHigh1Sigma.toFixed(2)),
            zeroGamma: zeroGammaPrice > 0 ? Number(zeroGammaPrice.toFixed(2)) : "",
            zeroDelta: zeroDeltaPrice > 0 ? Number(zeroDeltaPrice.toFixed(2)) : "",
            maxPain: maxPainStrike,
            netGexUsd: Math.round(netG),
            netDeltaShares: Number(netD.toFixed(2)),
            netDeltaUsd: Math.round(netD * spotRef),
            skew25dPctP: Number(skew.toFixed(2)),
            bf25dPctP: Number(bf25.toFixed(2)),
            pcrOi: Number(pcr.toFixed(4)),
            pcrVol: Number(volPcr.toFixed(4)),
            totalCallOi: Number(totalCallOi.toFixed(2)),
            totalPutOi: Number(totalPutOi.toFixed(2)),
            totalCallVol: Number(totalCallVol.toFixed(2)),
            totalPutVol: Number(totalPutVol.toFixed(2)),
            netVegaUsd: Math.round(netVega),
            netThetaUsd: Math.round(netTheta),
            netVannaShares: Number(netVanna.toFixed(2)),
            netCharmShares: Number(netCharm.toFixed(2)),
            netVommaUsd: Math.round(netVomma),
            tierGexSharePct: 0,
            top1PWallStrike: sortedPuts.length > 0 ? parseFloat(sortedPuts[0][0]) : "",
            top1PWallOi: sortedPuts.length > 0 ? Number(sortedPuts[0][1].toFixed(2)) : "",
            top1CWallStrike: sortedCalls.length > 0 ? parseFloat(sortedCalls[0][0]) : "",
            top1CWallOi: sortedCalls.length > 0 ? Number(sortedCalls[0][1].toFixed(2)) : "",
            strikes: strikeRows
        });
    }
}
