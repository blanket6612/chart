// ================= 3-섹션 슬라이드 전환, 티커 제어 및 초기 부팅 =================

function triggerSectionSlideAnimation(dir) {
    const mainEl = document.getElementById('terminal-main');
    if (!mainEl) return;
    mainEl.classList.remove('slide-enter-right', 'slide-enter-left');
    void mainEl.offsetWidth;
    mainEl.classList.add(dir >= 0 ? 'slide-enter-right' : 'slide-enter-left');
}

function switchMarketSection(targetSection, explicitDir = null) {
    if (!MARKET_SECTIONS.includes(targetSection)) return;
    const prevIdx = MARKET_SECTIONS.indexOf(activeMarketSection);
    const nextIdx = MARKET_SECTIONS.indexOf(targetSection);
    if (prevIdx === nextIdx && explicitDir !== 0) return;

    const dir = explicitDir !== null ? explicitDir : (nextIdx >= prevIdx ? 1 : -1);
    activeMarketSection = targetSection;
    try { localStorage.setItem(ACTIVE_SECTION_STORAGE_KEY, targetSection); } catch (e) {}

    if (dir !== 0) triggerSectionSlideAnimation(dir);
    applySectionChrome(targetSection);
    updateSnapshotUI();
    connectBinanceWS();

    if (targetSection === "us") {
        stopCryptoFeeds();
        if (rawCboeChain) {
            processFullChain(rawCboeChain);
            setFeedStatus('ok', 'Cboe (Cached)');
            resetPollCountdown(POLL_INTERVAL_MS, () => fetchCboeChain(false));
        } else {
            clearBoardOnSymbolSwitch(currentSymbol);
            fetchCboeChain(false);
        }
    } else {
        stopUsFeeds();
        const coin = getActiveCryptoCoin();
        const st = cryptoState[coin];
        connectDeribitWS(coin);

        if (st.deribitInverseRaw) {
            processCryptoFullChain(coin);
            const activeVenues = ["Deribit"];
            if (st.venueStatus.okx) activeVenues.push("OKX");
            if (st.venueStatus.bybit) activeVenues.push("Bybit");
            setFeedStatus('ok', activeVenues.join('+'));
            document.getElementById('val-update').innerText = st.lastUpdatedStr;
            // 백그라운드 최신화 동기화
            fetchCryptoOptionData(false);
        } else {
            clearBoardOnSymbolSwitch(coin);
            fetchCryptoOptionData(false);
        }
    }
}

function slideMarketSection(delta) {
    const curIdx = MARKET_SECTIONS.indexOf(activeMarketSection);
    const nextIdx = (curIdx + delta + MARKET_SECTIONS.length) % MARKET_SECTIONS.length;
    switchMarketSection(MARKET_SECTIONS[nextIdx], delta >= 0 ? 1 : -1);
}

function manualRefreshActiveSection() {
    if (isCryptoSection()) {
        fetchCryptoOptionData(true);
    } else {
        fetchCboeChain(true);
    }
}

// 크립토 칩 & 설정 제어
function setCryptoChainScope(scope) {
    cryptoChainScope = scope;
    try { localStorage.setItem("crypto_opt_chain_scope", scope); } catch (e) {}
    renderCryptoQuickControls();
    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        if (cryptoState[coin].deribitInverseRaw) processCryptoFullChain(coin);
    }
}

function setCryptoVenueMode(mode) {
    cryptoVenueMode = mode;
    try { localStorage.setItem("crypto_opt_venue_mode", mode); } catch (e) {}
    renderCryptoQuickControls();
    updateSnapshotUI();
    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        if (cryptoState[coin].deribitInverseRaw) processCryptoFullChain(coin);
    }
}

function applyCryptoParams() {
    const scopeVal = document.getElementById('sel-crypto-scope').value;
    const venueVal = document.getElementById('sel-crypto-venue').value;
    const dealerVal = document.getElementById('sel-crypto-dealer').value;
    const invVal = document.getElementById('sel-crypto-inv-delta').value === "true";
    const csvScopeVal = document.getElementById('sel-crypto-csv-scope').value;
    const proxyVal = document.getElementById('inp-crypto-proxy').value.trim();

    cryptoChainScope = scopeVal || "all";
    cryptoVenueMode = venueVal || "multi";
    cryptoDealerMode = dealerVal || "auto";
    cryptoInverseDeltaAdj = invVal;
    csvExportScope = csvScopeVal || "all";
    customProxy = proxyVal || "/proxy?url=";

    try {
        localStorage.setItem("crypto_opt_chain_scope", cryptoChainScope);
        localStorage.setItem("crypto_opt_venue_mode", cryptoVenueMode);
        localStorage.setItem("crypto_opt_dealer_mode", cryptoDealerMode);
        localStorage.setItem("crypto_opt_inv_delta", String(cryptoInverseDeltaAdj));
        localStorage.setItem("us_opt_csv_scope", csvExportScope);
        localStorage.setItem("us_opt_custom_proxy", customProxy);
    } catch (e) {}

    document.getElementById('inp-proxy').value = customProxy;
    document.getElementById('sel-csv-scope').value = csvExportScope;
    renderCryptoQuickControls();
    updateSnapshotUI();

    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        if (cryptoState[coin].deribitInverseRaw) {
            processCryptoFullChain(coin);
        } else {
            fetchCryptoOptionData(true);
        }
    }
}

// 미국 주식 티커 전환 및 파라미터 제어
function changeSymbol(sym, overrideDivYield = null) {
    let cleaned = sym.trim().toUpperCase().replace(/^_/, '');
    if (TICKER_TYPO_MAP[cleaned]) cleaned = TICKER_TYPO_MAP[cleaned];
    if (!cleaned) return;

    // BTC 또는 ETH 직접 입력 시 해당 전용 크립토 섹션으로 즉시 슬라이드 전환
    if (cleaned === "BTC" || cleaned === "BITCOIN") {
        switchMarketSection("btc", 1);
        return;
    }
    if (cleaned === "ETH" || cleaned === "ETHEREUM") {
        switchMarketSection("eth", 1);
        return;
    }

    const isSwitchingTicker = (cleaned !== currentSymbol);
    currentSymbol = cleaned;
    if (!isCryptoSection()) {
        document.getElementById('title-symbol').innerText = currentSymbol;
    }
    document.getElementById('inp-custom-sym').value = currentSymbol;

    const savedEntry = quickWatchlist.find(x => x.sym === currentSymbol);
    if (overrideDivYield !== null && !isNaN(overrideDivYield)) {
        dividendYield = overrideDivYield;
    } else if (savedEntry) {
        dividendYield = savedEntry.q;
    } else if (isSwitchingTicker) {
        dividendYield = DEFAULT_DIV_MAP[currentSymbol] ?? 0.0;
    }
    document.getElementById('inp-div').value = (dividendYield * 100).toFixed(2);

    renderQuickSymbolBar();
    cboeSpotPrice = 0;
    currentAtmIv30 = 0;
    currentAtmIv9d = 0;
    rawCboeChain = null;
    latestMetrics = {};
    latestTierSummaries = {};
    latestExportState = null;

    if (activeMarketSection !== "us") {
        switchMarketSection("us", -1);
        return;
    }

    clearBoardOnSymbolSwitch(currentSymbol);
    updateSnapshotUI();
    connectBinanceWS();
    fetchCboeChain(true);
}

function applyCustomParams() {
    let symVal = document.getElementById('inp-custom-sym').value.trim().toUpperCase().replace(/^_/, '');
    if (TICKER_TYPO_MAP[symVal]) symVal = TICKER_TYPO_MAP[symVal];

    const rVal = parseFloat(document.getElementById('inp-rate').value);
    const qVal = parseFloat(document.getElementById('inp-div').value);
    const refVal = document.getElementById('sel-price-ref').value;
    const clkVal = document.getElementById('sel-clock-mode').value;
    const dlrVal = document.getElementById('sel-dealer-mode').value;
    const proxyVal = document.getElementById('inp-proxy').value.trim();
    const csvScopeVal = document.getElementById('sel-csv-scope').value;

    if (!isNaN(rVal)) riskFreeRate = rVal / 100.0;
    priceRefMode = refVal;
    clockMode = clkVal;
    dealerMode = dlrVal;
    customProxy = proxyVal || "/proxy?url=";
    csvExportScope = csvScopeVal || "all";
    try {
        localStorage.setItem("us_opt_custom_proxy", customProxy);
        localStorage.setItem("us_opt_csv_scope", csvExportScope);
    } catch (e) {}
    preferredProxyIdx = 0;

    const inpProxyC = document.getElementById('inp-crypto-proxy');
    if (inpProxyC) inpProxyC.value = customProxy;
    const selCsvC = document.getElementById('sel-crypto-csv-scope');
    if (selCsvC) selCsvC.value = csvExportScope;

    if (symVal && symVal !== currentSymbol) {
        changeSymbol(symVal, null);
    } else {
        if (!isNaN(qVal)) {
            dividendYield = qVal / 100.0;
            if (quickWatchlist.some(x => x.sym === currentSymbol)) {
                upsertWatchlistSymbol(currentSymbol, dividendYield);
            }
        }
        if (rawCboeChain) {
            processFullChain(rawCboeChain);
        } else {
            fetchCboeChain(true);
        }
    }
}

// 키보드 단축키 (Alt+1/2/3 및 Alt+좌/우 화살표 섹션 슬라이드)
function bindSectionShortcuts() {
    window.addEventListener('keydown', (ev) => {
        const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

        if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
            if (ev.key === "1") { ev.preventDefault(); switchMarketSection("us"); }
            else if (ev.key === "2") { ev.preventDefault(); switchMarketSection("btc"); }
            else if (ev.key === "3") { ev.preventDefault(); switchMarketSection("eth"); }
            else if (ev.key === "ArrowLeft") { ev.preventDefault(); slideMarketSection(-1); }
            else if (ev.key === "ArrowRight") { ev.preventDefault(); slideMarketSection(1); }
        } else if (!ev.altKey && !ev.ctrlKey && !ev.metaKey) {
            if (ev.key === "[") slideMarketSection(-1);
            else if (ev.key === "]") slideMarketSection(1);
        }
    });
}

function scrollToTopSmooth() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bindMobileScrollTop() {
    const btn = document.getElementById('btn-mobile-top');
    if (!btn) return;
    const toggle = () => {
        if (window.scrollY > 300) btn.classList.remove('is-hidden');
        else btn.classList.add('is-hidden');
    };
    window.addEventListener('scroll', toggle, { passive: true });
    toggle();
}

// ================= 초기 부팅 =================
function bootTerminal() {
    document.getElementById('inp-proxy').value = customProxy;
    document.getElementById('sel-csv-scope').value = csvExportScope;
    document.getElementById('inp-custom-sym').value = currentSymbol;
    document.getElementById('inp-div').value = (dividendYield * 100).toFixed(2);

    initDOM();
    renderQuickSymbolBar();
    renderCryptoQuickControls();
    bindSectionShortcuts();
    bindMobileScrollTop();

    // 저장된 활성 섹션으로 초기 기동 (슬라이드 모션 없이 즉시 진입)
    switchMarketSection(activeMarketSection, 0);
}

bootTerminal();
