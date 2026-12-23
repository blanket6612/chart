// ================= 4계층 CSV 생성 · 다운로드 · 클립보드 복사 (US 주식 & BTC/ETH 공용) =================
function csvEscape(val) {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function filterStrikesByScope(strikeRows, scope) {
    if (scope === "top10") {
        return strikeRows.filter(r =>
            (r.callOiRank && r.callOiRank <= 10) ||
            (r.putOiRank && r.putOiRank <= 10) ||
            (r.callVolRank && r.callVolRank <= 10) ||
            (r.putVolRank && r.putVolRank <= 10)
        );
    }
    if (scope === "focus") {
        return strikeRows.filter(r =>
            Math.abs(r.distSpotPct) <= 15 ||
            (r.callOiRank && r.callOiRank <= 20) ||
            (r.putOiRank && r.putOiRank <= 20) ||
            (r.callVolRank && r.callVolRank <= 20) ||
            (r.putVolRank && r.putVolRank <= 20)
        );
    }
    return strikeRows;
}

function getActiveExportState() {
    if (isCryptoSection()) {
        return cryptoState[getActiveCryptoCoin()].exportState;
    }
    return latestExportState;
}

function buildFourTierCsvContent() {
    const st = getActiveExportState();
    if (!st || !st.tiers || st.tiers.length === 0) {
        return null;
    }

    const livePerp = perpPrice > 0 ? Number(perpPrice.toFixed(2)) : "";
    const liveFundingPct = (perpFundingRate !== null && !isNaN(perpFundingRate))
        ? Number((perpFundingRate * 100).toFixed(4))
        : "";

    const rows = [];

    if (st.isCrypto) {
        const liveBasis = (st.indexSpot > 0 && perpPrice > 0)
            ? Number((perpPrice - st.indexSpot).toFixed(2))
            : "";

        // Section 1: CRYPTO META
        rows.push(["[META]"]);
        rows.push([
            "Captured_At_KST", "Market_Section", "Coin", "Cadence", "Settlement_Clock",
            "Chain_Scope", "Venue_Mode", "Dealer_Model", "Inverse_Delta_Adjusted", "CSV_Scope",
            "Deribit_Index_Spot", "Spot_8h_Ago", "Spot_8h_Chg_Pct", "Binance_Perp", "Basis_USD",
            "Funding_Rate_Pct", "DVOL_30D_Pct", "ATM_IV_7D_Pct",
            "IVR_52W_Pct", "IVP_52W_Pct", "RV_Short_Pct", "RV_30D_Pct", "VRP_30D_PctP",
            "Wing_or_Term_Spread_PctP", "T1_GEX_Share_Pct", "Structural_T3T4_GEX_USD",
            "Deribit_OI_Coin_T8h", "OKX_Live_OI_Coin", "Bybit_Live_OI_Coin"
        ]);
        rows.push([
            st.capturedAt,
            `CRYPTO_${st.symbol}`,
            st.symbol,
            st.cadence,
            st.sessionMode,
            st.chainScope,
            st.venueMode,
            st.dealerMode,
            st.inverseDeltaAdj ? "YES" : "NO",
            csvExportScope,
            st.indexSpot > 0 ? Number(st.indexSpot.toFixed(2)) : "",
            st.spot8hAgo > 0 ? Number(st.spot8hAgo.toFixed(2)) : "",
            Number((st.spot8hChgPct || 0).toFixed(2)),
            livePerp,
            liveBasis,
            liveFundingPct,
            st.dvol30 > 0 ? Number(st.dvol30.toFixed(2)) : "",
            st.atmIv7d > 0 ? Number(st.atmIv7d.toFixed(2)) : "",
            st.ivr52w ?? "",
            st.ivp52w ?? "",
            st.rvShortPct ?? "",
            st.rv30dPct ?? "",
            st.vrp30dPctP ?? "",
            st.termOrWingSpreadPctP ?? "",
            st.t1GexSharePct ?? "",
            st.structuralGexUsd ?? "",
            Number((st.deribitTotalOi || 0).toFixed(2)),
            Number((st.okxTotalOi || 0).toFixed(2)),
            Number((st.bybitTotalOi || 0).toFixed(2))
        ]);
        rows.push([]);

        // Section 2: CRYPTO 4-TIER GREEKS
        rows.push(["[4-TIER_GREEKS]"]);
        rows.push([
            "Tier_Code", "Tier_Label", "Expiry", "DTE", "Forward_Price", "Regime_Code", "Red_Zone_8h_Shock",
            "Tier_ATM_IV_Pct", "Expected_Move_1Sigma_Pct", "Expected_Low_1Sigma", "Expected_High_1Sigma",
            "Zero_Gamma", "Zero_Delta", "Max_Pain", "Net_GEX_USD", "Tier_GEX_Share_Pct", "Net_Delta_Coin", "Net_Delta_USD",
            "Skew_25D_PctP", "Butterfly_25D_PctP", "PCR_OI", "PCR_RT_Vol", "Total_Call_OI_Coin", "Total_Put_OI_Coin",
            "Total_Call_RT_Vol_Coin", "Total_Put_RT_Vol_Coin",
            "Net_Vega_USD_Per_1Pct", "Net_Theta_USD_Per_Day", "Net_Vanna_Coin_Per_1Pct", "Net_Charm_Coin_Per_Day", "Net_Vomma_USD_Per_1PctSq",
            "Top1_PWall_Strike", "Top1_PWall_OI_Coin", "Top1_CWall_Strike", "Top1_CWall_OI_Coin"
        ]);
        st.tiers.forEach(t => {
            rows.push([
                t.tierCode, t.tierLabel, t.expiry, t.dte, t.forwardPrice, t.regime, t.preSettlementLag ? "YES" : "NO",
                t.tierAtmIvPct ?? "", t.em1SigmaPct ?? "", t.emLow1Sigma ?? "", t.emHigh1Sigma ?? "",
                t.zeroGamma, t.zeroDelta, t.maxPain, t.netGexUsd, t.tierGexSharePct ?? "", t.netDeltaShares, t.netDeltaUsd,
                t.skew25dPctP, t.bf25dPctP ?? "", t.pcrOi, t.pcrVol, t.totalCallOi, t.totalPutOi, t.totalCallVol, t.totalPutVol,
                t.netVegaUsd, t.netThetaUsd, t.netVannaShares, t.netCharmShares, t.netVommaUsd ?? "",
                t.top1PWallStrike, t.top1PWallOi, t.top1CWallStrike, t.top1CWallOi
            ]);
        });
        rows.push([]);

        // Section 3: CRYPTO STRIKE-LEVEL MULTI-VENUE OI / RT VOL / 8H NET TAKER / GEX
        rows.push(["[STRIKE_DATA]"]);
        rows.push([
            "Tier_Code", "Expiry", "Strike", "Dist_Spot_Pct",
            "Call_Active_OI", "Call_Deribit_OI_T8h", "Call_OKX_Bybit_Live_OI", "Call_RT_Vol", "Call_Delayed_Block_Vol", "Call_Net_Taker_8h", "Call_RT_Turn_Pct", "Call_IV_Pct", "Call_OI_Rank", "Call_RT_Vol_Rank",
            "Put_Active_OI", "Put_Deribit_OI_T8h", "Put_OKX_Bybit_Live_OI", "Put_RT_Vol", "Put_Delayed_Block_Vol", "Put_Net_Taker_8h", "Put_RT_Turn_Pct", "Put_IV_Pct", "Put_OI_Rank", "Put_RT_Vol_Rank",
            "Strike_Net_GEX_USD"
        ]);
        st.tiers.forEach(t => {
            const filtered = filterStrikesByScope(t.strikes, csvExportScope);
            filtered.forEach(r => {
                rows.push([
                    t.tierCode, t.expiry, r.strike, r.distSpotPct,
                    r.callOi, r.callDeribitOi, r.callLiveAuxOi, r.callVol, r.callDelVol, r.callNetTaker8h, r.callTurnPct, r.callIvPct, r.callOiRank, r.callVolRank,
                    r.putOi, r.putDeribitOi, r.putLiveAuxOi, r.putVol, r.putDelVol, r.putNetTaker8h, r.putTurnPct, r.putIvPct, r.putOiRank, r.putVolRank,
                    r.strikeNetGexUsd
                ]);
            });
        });

        return rows.map(row => row.map(csvEscape).join(",")).join("\r\n");
    }

    // US EQUITIES / ETF CSV
    const liveBasis = (!ETF_CRYPTO_UNDERLYING_MAP[st.symbol] && st.cboeSpotPrice > 0 && perpPrice > 0)
        ? Number((perpPrice - st.cboeSpotPrice).toFixed(4))
        : "";

    rows.push(["[META]"]);
    rows.push([
        "Captured_At_KST", "Symbol", "Cadence", "Session_Mode", "Price_Ref_Mode", "Dealer_Model",
        "CSV_Scope", "RiskFree_Rate_Pct", "Dividend_Yield_Pct", "Cboe_Spot", "Effective_Spot",
        "Binance_Perp", "Basis_USD", "Funding_Rate_Pct", "ATM_IV_30D_Pct", "ATM_IV_9D_Pct",
        "IVR_52W_Pct", "IVP_52W_Pct", "RV_Short_Pct", "RV_30D_Pct", "VRP_30D_PctP",
        "Wing_or_Term_Spread_PctP", "T1_GEX_Share_Pct", "Structural_T3T4_GEX_USD"
    ]);
    rows.push([
        st.capturedAt,
        st.symbol,
        st.cadence,
        st.sessionMode,
        st.priceRefMode,
        st.dealerMode,
        csvExportScope,
        Number((st.riskFreeRate * 100).toFixed(2)),
        Number((st.dividendYield * 100).toFixed(2)),
        st.cboeSpotPrice > 0 ? Number(st.cboeSpotPrice.toFixed(2)) : "",
        st.effectiveSpot > 0 ? Number(st.effectiveSpot.toFixed(2)) : "",
        livePerp,
        liveBasis,
        liveFundingPct,
        st.atmIv30 > 0 ? Number(st.atmIv30.toFixed(2)) : "",
        st.atmIv9d > 0 ? Number(st.atmIv9d.toFixed(2)) : "",
        st.ivr52w ?? "",
        st.ivp52w ?? "",
        st.rvShortPct ?? "",
        st.rv30dPct ?? "",
        st.vrp30dPctP ?? "",
        st.termOrWingSpreadPctP ?? "",
        st.t1GexSharePct ?? "",
        st.structuralGexUsd ?? ""
    ]);
    rows.push([]);

    rows.push(["[4-TIER_GREEKS]"]);
    rows.push([
        "Tier_Code", "Tier_Label", "Expiry", "DTE", "Regime_Code", "Pre_Settlement_Lag",
        "Tier_ATM_IV_Pct", "Expected_Move_1Sigma_Pct", "Expected_Low_1Sigma", "Expected_High_1Sigma",
        "Zero_Gamma", "Zero_Delta", "Max_Pain", "Net_GEX_USD", "Tier_GEX_Share_Pct", "Net_Delta_Shares", "Net_Delta_USD",
        "Skew_25D_PctP", "Butterfly_25D_PctP", "PCR_OI", "PCR_Vol", "Total_Call_OI", "Total_Put_OI", "Total_Call_Vol", "Total_Put_Vol",
        "Net_Vega_USD_Per_1Pct", "Net_Theta_USD_Per_Day", "Net_Vanna_Shares_Per_1Pct", "Net_Charm_Shares_Per_Day", "Net_Vomma_USD_Per_1PctSq",
        "Top1_PWall_Strike", "Top1_PWall_OI", "Top1_CWall_Strike", "Top1_CWall_OI"
    ]);
    st.tiers.forEach(t => {
        rows.push([
            t.tierCode, t.tierLabel, t.expiry, t.dte, t.regime, t.preSettlementLag ? "YES" : "NO",
            t.tierAtmIvPct ?? "", t.em1SigmaPct ?? "", t.emLow1Sigma ?? "", t.emHigh1Sigma ?? "",
            t.zeroGamma, t.zeroDelta, t.maxPain, t.netGexUsd, t.tierGexSharePct ?? "", t.netDeltaShares, t.netDeltaUsd,
            t.skew25dPctP, t.bf25dPctP ?? "", t.pcrOi, t.pcrVol, t.totalCallOi, t.totalPutOi, t.totalCallVol, t.totalPutVol,
            t.netVegaUsd, t.netThetaUsd, t.netVannaShares, t.netCharmShares, t.netVommaUsd ?? "",
            t.top1PWallStrike, t.top1PWallOi, t.top1CWallStrike, t.top1CWallOi
        ]);
    });
    rows.push([]);

    rows.push(["[STRIKE_DATA]"]);
    rows.push([
        "Tier_Code", "Expiry", "Strike", "Dist_Spot_Pct",
        "Call_OI", "Call_Vol", "Call_Turn_Pct", "Call_IV_Pct", "Call_OI_Rank", "Call_Vol_Rank",
        "Put_OI", "Put_Vol", "Put_Turn_Pct", "Put_IV_Pct", "Put_OI_Rank", "Put_Vol_Rank",
        "Strike_Net_GEX_USD"
    ]);
    st.tiers.forEach(t => {
        const filtered = filterStrikesByScope(t.strikes, csvExportScope);
        filtered.forEach(r => {
            rows.push([
                t.tierCode, t.expiry, r.strike, r.distSpotPct,
                r.callOi, r.callVol, r.callTurnPct, r.callIvPct, r.callOiRank, r.callVolRank,
                r.putOi, r.putVol, r.putTurnPct, r.putIvPct, r.putOiRank, r.putVolRank,
                r.strikeNetGexUsd
            ]);
        });
    });

    return rows.map(row => row.map(csvEscape).join(",")).join("\r\n");
}

function exportFourTierCSV() {
    const st = getActiveExportState();
    const csvBody = buildFourTierCsvContent();
    if (!csvBody || !st) {
        alert("출력할 옵션 데이터가 아직 로드되지 않았습니다.");
        return;
    }
    const bomCsv = "\uFEFF" + csvBody;
    const blob = new Blob([bomCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const prefix = st.isCrypto ? `${st.symbol}_crypto_4tier` : `${st.symbol}_options_4tier`;

    const a = document.createElement("a");
    a.href = url;
    a.download = `${prefix}_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    flashActionButton("btn-csv-export", "저장 완료");
}

async function copyFourTierCSV() {
    const csvBody = buildFourTierCsvContent();
    if (!csvBody) {
        alert("복사할 옵션 데이터가 아직 로드되지 않았습니다.");
        return;
    }
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(csvBody);
        } else {
            const ta = document.createElement("textarea");
            ta.value = csvBody;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
        }
        flashActionButton("btn-csv-copy", "복사됨 ✓");
    } catch (err) {
        alert("클립보드 복사에 실패했습니다. CSV 저장 버튼을 이용해 주세요.");
    }
}
