// ================= 미국 주식·ETF 체인 파싱 및 4-Tier BSM 퀀트 엔진 =================
function processFullChain(cboePayload) {
    if (isCryptoSection() || !cboePayload) return;

    const dataObj = cboePayload.data || {};
    const clockState = getSessionClockState();

    const clockBadge = document.getElementById('clock-mode-badge');
    if (clockBadge) {
        clockBadge.innerText = clockState.badgeText;
        clockBadge.className = `px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${clockState.badgeStyle}`;
    }

    const ivLabelEl = document.getElementById('iv-label-text');
    if (ivLabelEl) ivLabelEl.innerText = "30D ATM IV";

    if (dataObj.current_price) {
        cboeSpotPrice = parseFloat(dataObj.current_price);
        document.getElementById('spot-label').innerText = `${currentSymbol} SPOT`;
        document.getElementById('val-spot').innerText = fmtPrice(cboeSpotPrice);

        const spotCard = document.getElementById('spot-card');
        spotCard.classList.remove('flash-spot');
        void spotCard.offsetWidth;
        spotCard.classList.add('flash-spot');
        updateBasisDisplay();
    }

    const spotRef = getEffectiveSpot();
    const rawOptions = dataObj.options || [];
    const expMap = {};
    const parsedOptions = [];

    for (let i = 0; i < rawOptions.length; i++) {
        const item = rawOptions[i];
        const occ = parseOccSymbol(item.option);
        if (!occ) continue;

        if (!expMap[occ.expStr]) {
            expMap[occ.expStr] = {
                expStr: occ.expStr,
                yyyy: occ.yyyy,
                mm: occ.mm,
                dd: occ.dd,
                dt: getNYCloseUTC(occ.yyyy, occ.mm, occ.dd)
            };
        }

        let rawIv = parseFloat(item.iv) || 0;
        let iv = rawIv > 5.0 ? rawIv / 100.0 : rawIv;
        let oi = parseFloat(item.open_interest) || 0;
        let vol = parseFloat(item.volume) || 0;
        let bid = parseFloat(item.bid);
        let ask = parseFloat(item.ask);
        let hasTwoSidedQuote = isFinite(bid) && isFinite(ask) && bid > 0 && ask > 0;
        let relSpread = hasTwoSidedQuote ? ((ask - bid) / Math.max(0.01, (ask + bid) * 0.5)) : 99;
        let isCleanQuote = hasTwoSidedQuote && relSpread <= 1.25;

        parsedOptions.push({
            expStr: occ.expStr,
            strike: occ.strike,
            isCall: occ.isCall,
            oi,
            vol,
            iv,
            hasTwoSidedQuote,
            isCleanQuote,
            ivInterpolated: false
        });
    }

    currentAtmIv30 = computeUsFixedTenorAtmIv(parsedOptions, expMap, spotRef, clockState.evalTimeMs, 30);
    currentAtmIv9d = computeUsFixedTenorAtmIv(parsedOptions, expMap, spotRef, clockState.evalTimeMs, 9);
    document.getElementById('val-iv').innerText = currentAtmIv30 > 0 ? currentAtmIv30.toFixed(2) + "%" : "--";

    interpolateMissingIVs(parsedOptions, currentAtmIv30 / 100.0);

    const snap = getSavedSnapshot();
    const diffSpotEl = document.getElementById('snap-diff-spot');
    const diffIvEl = document.getElementById('snap-diff-iv');
    if (snap) {
        if (snap.spotPrice && spotRef > 0) {
            const dSpot = spotRef - snap.spotPrice;
            diffSpotEl.innerText = `${dSpot >= 0 ? '+' : ''}${dSpot.toFixed(2)}`;
            diffSpotEl.className = `text-xs font-num font-semibold ${dSpot >= 0 ? 'text-pos' : 'text-neg'}`;
        }
        if (snap.iv30 && currentAtmIv30 > 0) {
            const dIv = currentAtmIv30 - snap.iv30;
            diffIvEl.innerText = `${dIv >= 0 ? '+' : ''}${dIv.toFixed(2)}%p`;
            diffIvEl.className = `text-xs font-num font-semibold ${dIv >= 0 ? 'text-neg' : 'text-pos'}`;
        }
    } else {
        if (diffSpotEl) diffSpotEl.innerText = "";
        if (diffIvEl) {
            if (currentAtmIv9d > 0 && currentAtmIv30 > 0) {
                const isBackw = (currentAtmIv9d - currentAtmIv30) > 1.5;
                diffIvEl.innerText = `9D ${currentAtmIv9d.toFixed(1)}%${isBackw ? ' 역전' : ''}`;
                diffIvEl.className = `text-xs font-num font-semibold ${
                    isBackw
                        ? 'px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-600/60'
                        : 'text-zinc-300'
                }`;
            } else {
                diffIvEl.innerText = "";
            }
        }
    }

    const selected = selectFourTiers(expMap, clockState);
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

    document.getElementById('0dte-panel-title').innerText = `${l0} 미시구조 지표`;
    document.getElementById('1dte-panel-title').innerText = `${l1} 미시구조 지표`;
    document.getElementById('monthly-panel-title').innerText = `${lM} 미시구조 지표`;
    document.getElementById('nextmonth-panel-title').innerText = `${lNM} 미시구조 지표`;

    document.getElementById('tab-sub-0dte').innerText = `${selected.exp0.expStr} · ${selected.exp0.desc}`;
    document.getElementById('tab-sub-1dte').innerText = `${selected.exp1.expStr} · ${selected.exp1.desc}`;
    document.getElementById('tab-sub-monthly').innerText = `${selected.expM.expStr} · ${selected.expM.desc}`;
    document.getElementById('tab-sub-nextmonth').innerText = `${selected.expNM.expStr} · ${selected.expNM.desc}`;

    document.getElementById('0dte-expiry-badge').innerText = `${selected.exp0.expStr} · ${selected.exp0.desc}`;
    document.getElementById('1dte-expiry-badge').innerText = `${selected.exp1.expStr} · ${selected.exp1.desc}`;
    document.getElementById('monthly-expiry-badge').innerText = `${selected.expM.expStr} · ${selected.expM.desc}`;
    document.getElementById('nextmonth-expiry-badge').innerText = `${selected.expNM.expStr} · ${selected.expNM.desc}`;

    latestMetrics = {};
    latestTierSummaries = {};
    const hvHist = usVolHistoryCache[currentSymbol] || null;
    const vixHist = usVixBenchmarkCache;
    latestExportState = {
        isCrypto: false,
        capturedAt: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }),
        symbol: currentSymbol,
        cadence: selected.cadenceInfo.badge,
        sessionMode: clockState.badgeText,
        priceRefMode,
        dealerMode,
        riskFreeRate,
        dividendYield,
        cboeSpotPrice,
        effectiveSpot: spotRef,
        atmIv30: currentAtmIv30,
        atmIv9d: currentAtmIv9d,
        ivr52w: vixHist.ivr52w !== null ? Number(vixHist.ivr52w.toFixed(1)) : "",
        ivp52w: vixHist.ivp52w !== null ? Number(vixHist.ivp52w.toFixed(1)) : "",
        rvShortPct: hvHist && hvHist.rv10d !== null ? Number(hvHist.rv10d.toFixed(2)) : "",
        rv30dPct: hvHist && hvHist.rv30d !== null ? Number(hvHist.rv30d.toFixed(2)) : "",
        vrp30dPctP: (currentAtmIv30 > 0 && hvHist && hvHist.rv30d !== null) ? Number((currentAtmIv30 - hvHist.rv30d).toFixed(2)) : "",
        termOrWingSpreadPctP: (currentAtmIv9d > 0 && currentAtmIv30 > 0) ? Number((currentAtmIv9d - currentAtmIv30).toFixed(2)) : "",
        t1GexSharePct: 0,
        structuralGexUsd: 0,
        tiers: []
    };
    runQuantEngine(parsedOptions, selected.exp0, spotRef, clockState, "0dte", l0);
    runQuantEngine(parsedOptions, selected.exp1, spotRef, clockState, "1dte", l1);
    runQuantEngine(parsedOptions, selected.expM, spotRef, clockState, "monthly", lM);
    runQuantEngine(parsedOptions, selected.expNM, spotRef, clockState, "nextmonth", lNM);

    finalizeUsCrossTierRegimes(spotRef, clockState);
    switchTab(currentActiveTab);
}

function finalizeUsCrossTierRegimes(spotRef, clockState) {
    const hvHist = usVolHistoryCache[currentSymbol] || null;
    const isBackwardation = currentAtmIv9d > 0 && currentAtmIv30 > 0 && (currentAtmIv9d - currentAtmIv30) > 1.5;
    const isNegativeVrp = (hvHist && hvHist.rv30d !== null && currentAtmIv30 > 0 && hvHist.rv30d > currentAtmIv30) ||
                          (hvHist && hvHist.rv10d !== null && currentAtmIv30 > 0 && hvHist.rv10d > currentAtmIv30 + 1.5);

    const allSummaries = Object.values(latestTierSummaries);
    const totalAbsGex = allSummaries.reduce((acc, s) => acc + Math.abs(s.netG || 0), 0);
    const t1 = latestTierSummaries["0dte"];
    const t3 = latestTierSummaries["monthly"];
    const t4 = latestTierSummaries["nextmonth"];
    const t1SharePct = (t1 && totalAbsGex > 0) ? (Math.abs(t1.netG || 0) / totalAbsGex) * 100 : 0;
    const structuralGex = ((t3 ? t3.netG : 0) || 0) + ((t4 ? t4.netG : 0) || 0);

    if (latestExportState) {
        latestExportState.t1GexSharePct = Number(t1SharePct.toFixed(1));
        latestExportState.structuralGexUsd = Math.round(structuralGex);
    }

    const snap = getSavedSnapshot();
    const snapDeltaIv = (snap && snap.iv30 > 0 && currentAtmIv30 > 0) ? (currentAtmIv30 - snap.iv30) : null;
    const mappedCoin = ETF_CRYPTO_UNDERLYING_MAP[currentSymbol];
    const convRatio = (mappedCoin && spotRef > 0 && perpPrice > 0) ? (perpPrice / spotRef) : 0;

    Object.entries(latestTierSummaries).forEach(([prefixId, s]) => {
        const sharePct = totalAbsGex > 0 ? (Math.abs(s.netG || 0) / totalAbsGex) * 100 : 0;
        s.tierGexSharePct = sharePct;

        const regime = classifyMarketRegime({
            isCrypto: false,
            coin: null,
            spotRef,
            fwdRef: spotRef,
            zeroGammaPrice: s.zeroGammaPrice,
            netG: s.netG,
            netVanna: s.netVanna,
            skew25d: s.skew,
            tierAtmIv: s.tierAtmIvPct,
            iv30: currentAtmIv30,
            isBackwardation,
            isNegativeVrp,
            dealerModeSqueeze: dealerMode === 'momentum',
            topPWall: s.topPWall,
            topCWall: s.topCWall,
            tierGexSharePct: sharePct,
            isOpexImminent: s.dte <= 2,
            snapDeltaIv,
            fundingOverheated: false
        });

        const ngSubEl = document.getElementById(`${prefixId}-netgamma-sub`);
        if (ngSubEl) {
            const baseLabel = s.netG >= 0 ? "완충" : "스퀴즈";
            ngSubEl.innerText = `${baseLabel} · GEX 비중 ${sharePct.toFixed(0)}%`;
        }

        const impliedZgNote = (convRatio > 0 && s.zeroGammaPrice > 0)
            ? `<span class="text-amber-300 font-num text-xs">| Zero Γ ≈ ${mappedCoin} ${fmtCryptoPrice(s.zeroGammaPrice * convRatio, mappedCoin)}</span>`
            : "";

        const regimeBanner = document.getElementById(`${prefixId}-regime-banner`);
        if (regimeBanner) {
            regimeBanner.className = `w-full md:w-auto px-3.5 py-1.5 rounded-md border text-xs md:text-[13px] font-semibold flex items-center justify-between gap-3 ${regime.bannerClass}`;
            regimeBanner.innerHTML = `
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="w-2 h-2 rounded-full ${regime.dotClass}"></span>
                    <span>${regime.title}</span>
                    <span class="text-zinc-300 font-normal hidden sm:inline">| ${regime.detail}</span>
                    ${regime.pillsHtml}
                    ${impliedZgNote}
                </div>`;
        }

        if (latestExportState && Array.isArray(latestExportState.tiers)) {
            const tierRow = latestExportState.tiers.find(tr => tr.tierId === prefixId);
            if (tierRow) {
                tierRow.regime = regime.code;
                tierRow.tierGexSharePct = Number(sharePct.toFixed(1));
            }
        }
    });
}

function runQuantEngine(allOptions, expInfo, spotRef, clockState, prefixId, tierLabel) {
    const options = allOptions.filter(o => o.expStr === expInfo.expStr);
    if (options.length === 0 || spotRef <= 0) return;

    const strikes = new Set();
    const callOiMap = {}, putOiMap = {};
    const callVolMap = {}, putVolMap = {};
    const callIvMap = {}, putIvMap = {};
    const strikeGexMap = {};

    options.forEach(opt => {
        strikes.add(opt.strike);
        if (opt.isCall) {
            callOiMap[opt.strike] = (callOiMap[opt.strike] || 0) + opt.oi;
            callVolMap[opt.strike] = (callVolMap[opt.strike] || 0) + opt.vol;
            if (opt.iv > 0) callIvMap[opt.strike] = opt.iv;
        } else {
            putOiMap[opt.strike] = (putOiMap[opt.strike] || 0) + opt.oi;
            putVolMap[opt.strike] = (putVolMap[opt.strike] || 0) + opt.vol;
            if (opt.iv > 0) putIvMap[opt.strike] = opt.iv;
        }
    });

    const totalCallOi = Object.values(callOiMap).reduce((a, b) => a + b, 0);
    const totalPutOi = Object.values(putOiMap).reduce((a, b) => a + b, 0);
    const totalCallVol = Object.values(callVolMap).reduce((a, b) => a + b, 0);
    const totalPutVol = Object.values(putVolMap).reduce((a, b) => a + b, 0);
    const pcr = totalCallOi > 0 ? (totalPutOi / totalCallOi) : 0;
    const volPcr = totalCallVol > 0 ? (totalPutVol / totalCallVol) : 0;

    const totalOiSum = totalCallOi + totalPutOi;
    const totalVolSum = totalCallVol + totalPutVol;
    const isPreSettlementLag = !clockState.isRegularOpen && totalVolSum > 1000 && (totalVolSum / Math.max(1, totalOiSum)) > 1.5;

    const oiNoticeEl = document.getElementById(`${prefixId}-oi-lag-notice`);
    if (oiNoticeEl) {
        if (isPreSettlementLag) {
            oiNoticeEl.innerHTML = `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>OCC 정산 대기 (${fmtNum(totalVolSum)} 계약) · 우측 Vol 병행</span>`;
        } else {
            oiNoticeEl.innerHTML = `<span class="text-xs text-zinc-300">OCC 정산 누적 미결제약정 순 (단위: 계약)</span>`;
        }
    }

    // Max Pain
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

    const T_years = Math.max((expInfo.dt.getTime() - clockState.evalTimeMs) / (1000 * 3600 * 24 * 365), 0.00006);

    let netD = 0, netG = 0, netTheta = 0, netVega = 0, netVanna = 0, netCharm = 0, netVomma = 0;

    for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const g = calc_bsm_advanced(spotRef, opt.strike, T_years, riskFreeRate, dividendYield, opt.iv, opt.isCall);
        opt.delta = g.delta;
        if (opt.oi <= 0) continue;

        const contractsShares = opt.oi * CONTRACT_MULTIPLIER;
        const dealerMult = getDealerMultiplier(opt.isCall);

        const optGex = (g.gamma * spotRef * spotRef * 0.01) * contractsShares * dealerMult;
        strikeGexMap[opt.strike] = (strikeGexMap[opt.strike] || 0) + optGex;

        netD += g.delta * contractsShares;
        netG += optGex;
        netTheta += g.theta * contractsShares;
        netVega += g.vega * contractsShares;
        netVanna += g.vanna * contractsShares * dealerMult;
        netCharm += g.charm * contractsShares * dealerMult;
        netVomma += g.vomma * contractsShares * dealerMult;
    }

    // Zero Gamma / Zero Delta 스캔
    const scanRange = 0.20;
    const step = Math.max(0.25, parseFloat((spotRef * 0.001).toFixed(2)));
    const minPrice = spotRef * (1 - scanRange);
    const maxPrice = spotRef * (1 + scanRange);

    let prevGex = null, prevNetD = null, prevPrice = null;
    const gexCrossings = [], deltaCrossings = [];

    for (let simP = minPrice; simP <= maxPrice; simP += step) {
        let simNetD = 0, simNetGex = 0;
        for (let i = 0; i < options.length; i++) {
            const opt = options[i];
            if (opt.oi <= 0) continue;
            const sg = calc_bsm_fast(simP, opt.strike, T_years, riskFreeRate, dividendYield, opt.iv, opt.isCall);
            const cs = opt.oi * CONTRACT_MULTIPLIER;
            simNetD += sg.delta * cs;
            simNetGex += (sg.gamma * simP * simP * 0.01) * cs * getDealerMultiplier(opt.isCall);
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

    // DVOL |Δ|<0.05 윙 절삭 + 양방향 유효호가 필터링 기반 곡면(25D Skew/Butterfly) 및 ±1σ 기대변동폭 산출
    const T_em_years = calcUsExpectedMoveYears(expInfo, clockState);
    const surface = computeTierSurfaceAndExpectedMove(options, spotRef, spotRef, T_em_years, false);
    const skew = surface.skew25d;
    const bf25 = surface.bf25d;
    const tierAtmIvPct = surface.tierAtmIvPct;

    latestMetrics[expInfo.expStr] = {
        maxPainStrike, zeroGammaPrice, zeroDeltaPrice, netG, netD, skew, bf25, tierAtmIvPct, pcr, netVega, netTheta, netVanna, netCharm, netVomma
    };

    const sortedCalls = Object.entries(callOiMap).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const sortedPuts = Object.entries(putOiMap).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);

    const topCWallStrike = sortedCalls.length > 0 ? parseFloat(sortedCalls[0][0]) : 0;
    const topPWallStrike = sortedPuts.length > 0 ? parseFloat(sortedPuts[0][0]) : 0;
    const tierCodeMap = { "0dte": "T1", "1dte": "T2", "monthly": "T3", "nextmonth": "T4" };

    latestTierSummaries[prefixId] = {
        tierId: prefixId,
        tierCode: tierCodeMap[prefixId] || prefixId,
        expStr: expInfo.expStr,
        dte: expInfo.dte,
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

    // Track A: IBIT / ETHA 기초 현물 환산 배수 (행사가 툴팁/보조 표시용)
    const mappedCoin = ETF_CRYPTO_UNDERLYING_MAP[currentSymbol];
    const convRatio = (mappedCoin && spotRef > 0 && perpPrice > 0) ? (perpPrice / spotRef) : 0;

    // 카드 UI 업데이트 (1행: 딜러 헤징 축 우선 / Max Pain 보조)
    document.getElementById(`${prefixId}-maxpain`).innerText = fmtStrike(maxPainStrike);
    document.getElementById(`${prefixId}-zerodelta`).innerText = zeroDeltaPrice > 0 ? fmtPrice(zeroDeltaPrice) : "범위 외";
    document.getElementById(`${prefixId}-zerogamma`).innerText = zeroGammaPrice > 0 ? fmtPrice(zeroGammaPrice) : "범위 외";

    const zgSubEl = document.getElementById(`${prefixId}-zerogamma-sub`);
    if (zgSubEl) {
        if (zeroGammaPrice > 0 && spotRef > 0) {
            const dPct = ((zeroGammaPrice - spotRef) / spotRef) * 100;
            zgSubEl.innerText = `현물 대비 ${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}%`;
        } else {
            zgSubEl.innerText = "완충 / 추세가속 분기점";
        }
    }
    const zdSubEl = document.getElementById(`${prefixId}-zerodelta-sub`);
    if (zdSubEl) {
        if (zeroDeltaPrice > 0 && spotRef > 0) {
            const dPct = ((zeroDeltaPrice - spotRef) / spotRef) * 100;
            zdSubEl.innerText = `현물 대비 ${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}%`;
        } else {
            zdSubEl.innerText = "순 델타 중립 균형가";
        }
    }

    document.getElementById(`${prefixId}-pcr`).innerText = pcr.toFixed(2);
    document.getElementById(`${prefixId}-pcr-sub`).innerText = `OI ${pcr.toFixed(2)} · Vol ${volPcr.toFixed(2)}`;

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
    ndEl.innerText = fmtLarge(netD) + " sh";
    ndEl.className = `text-xl font-bold font-num ${netD >= 0 ? 'text-pos' : 'text-neg'}`;
    ndSubEl.innerText = `${fmtLargeUSD(netD * spotRef)} (${netD >= 0 ? '롱 우세' : '숏 우세'})`;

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
            ? `${fmtPrice(surface.emLow1Sigma)} ~ ${fmtPrice(surface.emHigh1Sigma)}`
            : "기대변동 밴드 없음";
    }

    const bfEl = document.getElementById(`${prefixId}-bf25`);
    if (bfEl) {
        bfEl.innerText = (surface.hasValid25d && tierAtmIvPct > 0)
            ? `${bf25 >= 0 ? '+' : ''}${bf25.toFixed(2)}%p`
            : "--";
        bfEl.className = `text-sm font-bold font-num mt-0.5 ${bf25 >= 2.0 ? 'text-amber-300' : 'text-zinc-100'}`;
    }
    const bfSubEl = document.getElementById(`${prefixId}-bf25-sub`);
    if (bfSubEl) {
        bfSubEl.innerText = (surface.hasValid25d && tierAtmIvPct > 0)
            ? (bf25 >= 2.5 ? "양극단 테일 프리미엄 고조" : (bf25 >= 1.0 ? "완만한 스마일 곡률" : "평탄한 날개 구간"))
            : "0.5(P25+C25)−ATM";
    }

    document.getElementById(`${prefixId}-netvega`).innerText = fmtLargeUSD(netVega) + " /1%";
    document.getElementById(`${prefixId}-nettheta`).innerText = fmtLargeUSD(netTheta) + " /일";

    const vannaEl = document.getElementById(`${prefixId}-netvanna`);
    vannaEl.innerText = fmtLarge(netVanna) + " sh/1%";
    vannaEl.className = `text-sm font-bold font-num mt-0.5 ${netVanna >= 0 ? 'text-pos' : 'text-neg'}`;

    const charmEl = document.getElementById(`${prefixId}-netcharm`);
    charmEl.innerText = fmtLarge(netCharm) + " sh/일";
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
        renderDiffBadge(`${prefixId}-diff-maxpain`, maxPainStrike - prev.maxPainStrike, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(1));
        renderDiffBadge(`${prefixId}-diff-zerogamma`, zeroGammaPrice - prev.zeroGammaPrice, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(2));
        renderDiffBadge(`${prefixId}-diff-zerodelta`, zeroDeltaPrice - prev.zeroDeltaPrice, v => (v > 0 ? "+$" : "-$") + Math.abs(v).toFixed(2));
        renderDiffBadge(`${prefixId}-diff-netgamma`, netG - prev.netG, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-netdelta`, netD - prev.netD, fmtLarge);
        renderDiffBadge(`${prefixId}-diff-skew`, skew - prev.skew, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        renderDiffBadge(`${prefixId}-diff-pcr`, pcr - prev.pcr, v => (v > 0 ? "+" : "") + v.toFixed(2), 'skew');
        if (prev.tierAtmIvPct !== undefined) renderDiffBadge(`${prefixId}-diff-tieriv`, tierAtmIvPct - prev.tierAtmIvPct, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        if (prev.bf25 !== undefined) renderDiffBadge(`${prefixId}-diff-bf25`, bf25 - prev.bf25, v => (v > 0 ? "+" : "") + v.toFixed(2) + "%p", 'skew');
        renderDiffBadge(`${prefixId}-diff-netvega`, netVega - prev.netVega, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-nettheta`, netTheta - prev.netTheta, fmtLargeUSD);
        renderDiffBadge(`${prefixId}-diff-netvanna`, netVanna - prev.netVanna, fmtLarge);
        renderDiffBadge(`${prefixId}-diff-netcharm`, netCharm - prev.netCharm, fmtLarge);
        if (prev.netVomma !== undefined) renderDiffBadge(`${prefixId}-diff-netvomma`, netVomma - prev.netVomma, fmtLargeUSD);
    } else {
        clearTierDiffBadges(prefixId);
    }

    const topCWallStr = sortedCalls.length > 0 ? `${fmtStrike(topCWallStrike)} (${fmtNum(sortedCalls[0][1])})` : "-";
    const topPWallStr = sortedPuts.length > 0 ? `${fmtStrike(topPWallStrike)} (${fmtNum(sortedPuts[0][1])})` : "-";

    const sumRow = document.getElementById(`sum-row-${prefixId}`);
    if (sumRow) {
        const lagTag = isPreSettlementLag ? `<span class="status-pill status-pill-amber" title="직전장 거래량 OCC 정산 대기중"><span class="status-pill-dot bg-amber-400"></span>OCC 정산 대기</span>` : "";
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
                    ${lagTag}
                </div>
            </td>
            <td class="py-3 px-3 font-bold text-pivot whitespace-nowrap">${zeroGammaPrice > 0 ? fmtPrice(zeroGammaPrice) : '-'}</td>
            <td class="py-3 px-3 font-semibold text-zinc-100 whitespace-nowrap">${zeroDeltaPrice > 0 ? fmtPrice(zeroDeltaPrice) : '-'}</td>
            <td class="py-3 px-3 font-bold whitespace-nowrap ${netG >= 0 ? 'text-pos' : 'text-neg'}">${fmtLargeUSD(netG)}</td>
            <td class="py-3 px-3 font-semibold whitespace-nowrap ${netD >= 0 ? 'text-pos' : 'text-neg'}">${fmtLarge(netD)} sh</td>
            <td class="py-3 px-3 whitespace-nowrap">${ivEmStr}</td>
            <td class="py-3 px-3 whitespace-nowrap">${skewBfStr}</td>
            <td class="py-3 px-3 whitespace-nowrap font-semibold"><span class="text-pos">${topPWallStr}</span> <span class="text-zinc-500 mx-1">–</span> <span class="text-neg">${topCWallStr}</span></td>
            <td class="py-3 px-3 font-medium text-zinc-400 whitespace-nowrap">${fmtStrike(maxPainStrike)}</td>
        `;
    }

    const fmtStrikeWithImplied = (strike) => {
        if (convRatio <= 0) return fmtStrike(strike);
        const impliedStr = fmtCryptoPrice(strike * convRatio, mappedCoin);
        return `<span title="내재 ${mappedCoin} 환산가 ≈ ${impliedStr}">${fmtStrike(strike)}</span>`;
    };

    // 수평 매물 뎁스 바가 적용된 OI Top 10 렌더링 (단일 셀 뎁스 바 적용)
    const renderOiTop10 = (sortedList, mapVol, elId, isCall) => {
        const tbody = document.getElementById(elId);
        if (sortedList.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="text-center py-6 text-zinc-400 font-sans text-xs">데이터 없음</td></tr>`;
            return;
        }
        const maxOi = Math.max(...sortedList.map(x => x[1]), 1);
        const depthCls = isCall ? "depth-cell-call" : "depth-cell-put";

        tbody.innerHTML = sortedList.map(([strikeStr, oi], idx) => {
            const strike = parseFloat(strikeStr);
            const vol = mapVol[strike] || 0;
            const pct = Math.min(100, Math.round((oi / maxOi) * 100));
            const rankCls = idx < 3 ? "text-zinc-100 font-bold" : "text-zinc-400";
            const strikeCls = isCall ? "text-rose-300" : "text-emerald-300";

            return `
                <tr class="hover:bg-zinc-800/50 transition-colors">
                    <td class="py-2 px-2 text-xs ${rankCls}">${String(idx + 1).padStart(2, '0')}</td>
                    <td class="py-2 px-2 font-bold ${strikeCls} whitespace-nowrap">${fmtStrikeWithImplied(strike)}</td>
                    <td class="py-2 px-2 text-right text-white font-semibold ${depthCls}" style="background-size: ${pct}% 100%;">${fmtNum(oi)}</td>
                    <td class="py-2 px-2 text-right text-zinc-300 font-medium">${fmtNum(vol)}</td>
                </tr>`;
        }).join('');
    };

    // 수평 뎁스 바 및 고회전 강조가 적용된 Vol Top 10 렌더링 (단일 셀 뎁스 바 적용)
    const renderVolTop10 = (mapVol, mapOi, elId, isCall) => {
        const tbody = document.getElementById(elId);
        const sorted = Object.entries(mapVol).filter(w => w[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (sorted.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" class="text-center py-6 text-zinc-400 font-sans text-xs">당일 체결 없음</td></tr>`;
            return;
        }
        const maxVol = Math.max(...sorted.map(x => x[1]), 1);

        tbody.innerHTML = sorted.map(([strikeStr, vol], idx) => {
            const strike = parseFloat(strikeStr);
            const oi = mapOi[strike] || 0;
            const ratio = oi > 0 ? (vol / oi) * 100 : null;
            const turnover = ratio !== null ? ratio.toFixed(0) + "%" : "NEW";
            const isHot = ratio === null || ratio >= 100;
            const pct = Math.min(100, Math.round((vol / maxVol) * 100));
            const rankCls = idx < 3 ? "text-zinc-100 font-bold" : "text-zinc-400";
            const strikeCls = isCall ? "text-rose-300" : "text-emerald-300";
            const turnCls = isHot ? "text-amber-200 font-bold bg-amber-500/20 border border-amber-500/35 px-1.5 py-0.5 rounded" : "text-zinc-300";

            return `
                <tr class="hover:bg-zinc-800/50 transition-colors">
                    <td class="py-2 px-2 text-xs ${rankCls}">${String(idx + 1).padStart(2, '0')}</td>
                    <td class="py-2 px-2 font-bold ${strikeCls} whitespace-nowrap">${fmtStrikeWithImplied(strike)}</td>
                    <td class="py-2 px-2 text-right font-semibold text-white depth-cell-vol" style="background-size: ${pct}% 100%;">${fmtNum(vol)}</td>
                    <td class="py-2 px-2 text-right text-zinc-300 font-medium">${fmtNum(oi)}</td>
                    <td class="py-2 px-2 text-right text-xs"><span class="${turnCls}">${turnover}</span></td>
                </tr>`;
        }).join('');
    };

    renderOiTop10(sortedCalls, callVolMap, `${prefixId}-cwalls`, true);
    renderOiTop10(sortedPuts, putVolMap, `${prefixId}-pwalls`, false);
    renderVolTop10(callVolMap, callOiMap, `${prefixId}-cvol`, true);
    renderVolTop10(putVolMap, putOiMap, `${prefixId}-pvol`, false);

    // CSV 출력용 4계층 개별 그릭스 및 전체 스트라이크 데이터 수집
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

                return {
                    strike,
                    distSpotPct: Number((((strike - spotRef) / spotRef) * 100).toFixed(2)),
                    callOi: cOi,
                    callVol: cVol,
                    callTurnPct: calcTurn(cVol, cOi),
                    callIvPct: callIvMap[strike] ? Number((callIvMap[strike] * 100).toFixed(2)) : "",
                    callOiRank: callOiRankMap[strike] || "",
                    callVolRank: callVolRankMap[strike] || "",
                    putOi: pOi,
                    putVol: pVol,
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
            regime: netG >= 0 ? "COMPRESSION_PIN" : "NEGATIVE_GAMMA_TREND",
            preSettlementLag: isPreSettlementLag,
            tierAtmIvPct: Number(tierAtmIvPct.toFixed(2)),
            em1SigmaPct: Number(surface.em1SigmaPct.toFixed(2)),
            emLow1Sigma: Number(surface.emLow1Sigma.toFixed(2)),
            emHigh1Sigma: Number(surface.emHigh1Sigma.toFixed(2)),
            zeroGamma: zeroGammaPrice > 0 ? Number(zeroGammaPrice.toFixed(2)) : "",
            zeroDelta: zeroDeltaPrice > 0 ? Number(zeroDeltaPrice.toFixed(2)) : "",
            maxPain: maxPainStrike,
            netGexUsd: Math.round(netG),
            netDeltaShares: Math.round(netD),
            netDeltaUsd: Math.round(netD * spotRef),
            skew25dPctP: Number(skew.toFixed(2)),
            bf25dPctP: Number(bf25.toFixed(2)),
            pcrOi: Number(pcr.toFixed(4)),
            pcrVol: Number(volPcr.toFixed(4)),
            totalCallOi,
            totalPutOi,
            totalCallVol,
            totalPutVol,
            netVegaUsd: Math.round(netVega),
            netThetaUsd: Math.round(netTheta),
            netVannaShares: Math.round(netVanna),
            netCharmShares: Math.round(netCharm),
            netVommaUsd: Math.round(netVomma),
            tierGexSharePct: 0,
            top1PWallStrike: sortedPuts.length > 0 ? parseFloat(sortedPuts[0][0]) : "",
            top1PWallOi: sortedPuts.length > 0 ? sortedPuts[0][1] : "",
            top1CWallStrike: sortedCalls.length > 0 ? parseFloat(sortedCalls[0][0]) : "",
            top1CWallOi: sortedCalls.length > 0 ? sortedCalls[0][1] : "",
            strikes: strikeRows
        });
    }
}
