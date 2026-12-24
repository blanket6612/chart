// ================= 동적 상단 티커 바 관리 (미국 주식·ETF) =================
function saveWatchlist() {
    try { localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(quickWatchlist)); } catch (e) {}
    const wlInput = document.getElementById('inp-watchlist');
    if (wlInput) wlInput.value = quickWatchlist.map(x => x.sym).join(', ');
}

function renderQuickSymbolBar() {
    const bar = document.getElementById('quick-sym-bar');
    if (!bar) return;

    const buttonsHtml = quickWatchlist.map(item => {
        const isActive = (item.sym === currentSymbol);
        const btnCls = isActive
            ? "bg-[#facc15] text-zinc-950 font-bold"
            : "text-zinc-200 hover:text-[#facc15] hover:bg-zinc-800 font-semibold";
        const delBtn = quickWatchlist.length > 1
            ? `<span onclick="removeQuickSymbol(event, '${item.sym}')" class="ml-1.5 text-xs opacity-65 hover:opacity-100 hover:text-rose-400 cursor-pointer" title="${item.sym} 제거">×</span>`
            : "";
        return `<button onclick="changeSymbol('${item.sym}')" class="px-2.5 py-1 rounded text-xs flex items-center transition-colors ${btnCls}">
            <span>${item.sym}</span>${delBtn}
        </button>`;
    }).join('');

    const hasIbit = quickWatchlist.some(x => x.sym === "IBIT");
    const hasEtha = quickWatchlist.some(x => x.sym === "ETHA");
    const etfPresetBtn = (!hasIbit || !hasEtha)
        ? `<button onclick="addCryptoEtfPresets()" class="px-2.5 py-1 rounded text-xs font-semibold text-amber-300 hover:text-amber-200 hover:bg-zinc-800 border-l border-zinc-700 ml-0.5" title="미국 크립토 현물 ETF 옵션 (IBIT · ETHA) 워치리스트 추가">+IBIT·ETHA</button>`
        : "";

    bar.innerHTML = buttonsHtml + etfPresetBtn;

    const wlInput = document.getElementById('inp-watchlist');
    if (wlInput) wlInput.value = quickWatchlist.map(x => x.sym).join(', ');
}

function addCryptoEtfPresets() {
    if (!quickWatchlist.some(x => x.sym === "IBIT")) quickWatchlist.push({ sym: "IBIT", q: 0.0 });
    if (!quickWatchlist.some(x => x.sym === "ETHA")) quickWatchlist.push({ sym: "ETHA", q: 0.0 });
    if (quickWatchlist.length > 10) quickWatchlist = quickWatchlist.slice(-10);
    saveWatchlist();
    renderQuickSymbolBar();
    changeSymbol("IBIT");
}

function upsertWatchlistSymbol(sym, customQ = null) {
    const existing = quickWatchlist.find(x => x.sym === sym);
    if (existing) {
        if (customQ !== null && !isNaN(customQ)) existing.q = customQ;
    } else {
        const fallbackQ = (customQ !== null && !isNaN(customQ)) ? customQ : (DEFAULT_DIV_MAP[sym] ?? 0.0);
        quickWatchlist.push({ sym, q: fallbackQ });
        if (quickWatchlist.length > 10) quickWatchlist.shift();
    }
    saveWatchlist();
    renderQuickSymbolBar();
}

function removeQuickSymbol(ev, sym) {
    ev.stopPropagation();
    if (quickWatchlist.length <= 1) return;
    quickWatchlist = quickWatchlist.filter(x => x.sym !== sym);
    saveWatchlist();
    if (currentSymbol === sym) {
        changeSymbol(quickWatchlist[0].sym);
    } else {
        renderQuickSymbolBar();
    }
}

function syncWatchlistFromInput() {
    const raw = document.getElementById('inp-watchlist').value;
    const tokens = raw.split(',').map(s => {
        let c = s.trim().toUpperCase().replace(/^_/, '');
        return TICKER_TYPO_MAP[c] || c;
    }).filter(Boolean);

    const unique = [...new Set(tokens)].slice(0, 10);
    if (unique.length === 0) return;

    quickWatchlist = unique.map(sym => {
        const prev = quickWatchlist.find(x => x.sym === sym);
        return { sym, q: prev ? prev.q : (DEFAULT_DIV_MAP[sym] ?? 0.0) };
    });
    saveWatchlist();
    renderQuickSymbolBar();
    if (!unique.includes(currentSymbol)) {
        changeSymbol(unique[0]);
    }
}

// ================= 크립토 상단 칩 컨트롤 동기화 =================
function renderCryptoQuickControls() {
    const activeCls = activeMarketSection === "eth" ? "chip-btn-active-eth" : "chip-btn-active-btc";

    ['all', 'inverse', 'usdc'].forEach(sc => {
        const btn = document.getElementById(`chip-scope-${sc}`);
        if (!btn) return;
        btn.className = `chip-btn ${cryptoChainScope === sc ? activeCls : ''}`;
    });

    ['multi', 'deribit'].forEach(vm => {
        const btn = document.getElementById(`chip-venue-${vm}`);
        if (!btn) return;
        btn.className = `chip-btn ${cryptoVenueMode === vm ? activeCls : ''}`;
    });

    const selScope = document.getElementById('sel-crypto-scope');
    if (selScope) selScope.value = cryptoChainScope;
    const selVenue = document.getElementById('sel-crypto-venue');
    if (selVenue) selVenue.value = cryptoVenueMode;
    const selDealer = document.getElementById('sel-crypto-dealer');
    if (selDealer) selDealer.value = cryptoDealerMode;
    const selInv = document.getElementById('sel-crypto-inv-delta');
    if (selInv) selInv.value = cryptoInverseDeltaAdj ? "true" : "false";
    const selCsvC = document.getElementById('sel-crypto-csv-scope');
    if (selCsvC) selCsvC.value = csvExportScope;
    const inpProxyC = document.getElementById('inp-crypto-proxy');
    if (inpProxyC) inpProxyC.value = customProxy;
}

// ================= DOM 렌더링 초기화 및 섹션별 크롬 전환 =================
function initDOM() {
    const container = document.getElementById('panels-container');
    container.innerHTML = tiers.map(t => `
        <div id="pane-${t.id}" class="space-y-4 ${t.id === '0dte' ? '' : 'hidden'}">
            <div class="panel p-4 md:p-5">
                <div class="flex flex-col md:flex-row justify-between items-start md:items-center pb-3.5 mb-4 border-b border-zinc-800 gap-2.5">
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="text-xs font-num font-bold px-2 py-0.5 rounded bg-zinc-800 text-[#facc15]">${t.code}</span>
                        <h2 class="text-base md:text-lg font-bold text-[#facc15] tracking-tight" id="${t.id}-panel-title">${t.name} 미시구조 지표군</h2>
                        <span id="${t.id}-expiry-badge" class="text-xs text-zinc-200 font-num bg-zinc-900 px-2.5 py-1 rounded-md border border-zinc-700">만기 로드중...</span>
                    </div>
                    <div id="${t.id}-regime-banner" class="w-full md:w-auto px-3.5 py-1.5 rounded-md border text-xs md:text-[13px] font-semibold flex items-center justify-between gap-3 bg-zinc-900 border-zinc-700 text-zinc-300">
                        <span>감마 레짐 연산 중...</span>
                    </div>
                </div>

                <!-- 7대 핵심 포지셔닝 지표 그리드 (딜러 강제 헤징 축 우선 · Max Pain 보조) -->
                <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                    <div class="metric-cell p-3.5 border-amber-400/30">
                        <div class="text-xs text-[#facc15] font-bold mb-1.5 flex items-center justify-between gap-1">
                            <span>Zero Γ (플립선)</span>
                            <span id="${t.id}-diff-zerogamma" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold text-pivot font-num" id="${t.id}-zerogamma">--</div>
                        <div class="text-xs text-zinc-400 mt-1 font-num" id="${t.id}-zerogamma-sub">완충 / 추세가속 분기점</div>
                    </div>

                    <div class="metric-cell p-3.5">
                        <div class="text-xs text-zinc-200 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>Zero Δ (수렴선)</span>
                            <span id="${t.id}-diff-zerodelta" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold text-white font-num" id="${t.id}-zerodelta">--</div>
                        <div class="text-xs text-zinc-400 mt-1 font-num" id="${t.id}-zerodelta-sub">순 델타 중립 균형가</div>
                    </div>

                    <div class="metric-cell p-3.5">
                        <div class="text-xs text-zinc-200 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>Net Γ ($ GEX)</span>
                            <span id="${t.id}-diff-netgamma" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold font-num" id="${t.id}-netgamma">--</div>
                        <div class="text-xs text-zinc-400 mt-1 font-num" id="${t.id}-netgamma-sub">1% 변동당 딜러 헤지</div>
                    </div>

                    <div class="metric-cell p-3.5">
                        <div class="text-xs text-zinc-200 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>Net Δ (순 델타)</span>
                            <span id="${t.id}-diff-netdelta" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold font-num" id="${t.id}-netdelta">--</div>
                        <div class="text-xs text-zinc-400 mt-1" id="${t.id}-netdelta-sub">환산 노출 규모</div>
                    </div>

                    <div class="metric-cell p-3.5">
                        <div class="text-xs text-zinc-200 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>25D Skew (RR25)</span>
                            <span id="${t.id}-diff-skew" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold font-num" id="${t.id}-skew">--</div>
                        <div class="text-xs text-zinc-400 mt-1 font-num" id="${t.id}-skew-sub">25Δ Put - Call IV</div>
                    </div>

                    <div class="metric-cell p-3.5">
                        <div class="text-xs text-zinc-200 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>PCR (OI · Vol)</span>
                            <span id="${t.id}-diff-pcr" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold text-white font-num" id="${t.id}-pcr">--</div>
                        <div class="text-xs text-zinc-400 mt-1 font-num" id="${t.id}-pcr-sub">풋/콜 미결제 비율</div>
                    </div>

                    <div class="metric-cell p-3.5 opacity-90">
                        <div class="text-xs text-zinc-300 font-semibold mb-1.5 flex items-center justify-between gap-1">
                            <span>Max Pain (보조)</span>
                            <span id="${t.id}-diff-maxpain" class="text-xs font-num"></span>
                        </div>
                        <div class="text-xl font-bold text-zinc-200 font-num" id="${t.id}-maxpain">--</div>
                        <div class="text-xs text-zinc-400 mt-1">저변동 만기 보조 자석</div>
                    </div>
                </div>

                <!-- 변동성 곡면(ATM IV·±1σ·25D BF) & 1·2차 교차 그릭스 (Vega·Theta·Vanna·Charm·Vomma) -->
                <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mt-3 pt-3 border-t border-zinc-800">
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">ATM IV · ±1σ</span>
                            <span id="${t.id}-diff-tieriv" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-white mt-0.5" id="${t.id}-tieriv">--</div>
                        <div class="text-[11px] text-zinc-400 font-num mt-0.5" id="${t.id}-em1s-sub">기대변동 밴드 대기중</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">25D Butterfly</span>
                            <span id="${t.id}-diff-bf25" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-bf25">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5" id="${t.id}-bf25-sub">0.5(P25+C25)−ATM</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">Net Vega (ν)</span>
                            <span id="${t.id}-diff-netvega" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-netvega">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5">d$/dIV (1%p 민감도)</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">Net Theta (Θ)</span>
                            <span id="${t.id}-diff-nettheta" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-nettheta">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5">d$/dt (1일 시간소멸)</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">Net Vanna</span>
                            <span id="${t.id}-diff-netvanna" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-netvanna">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5">딜러 dΔ/dIV 재헤징</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">Net Charm</span>
                            <span id="${t.id}-diff-netcharm" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-netcharm">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5">딜러 dΔ/dt 델타소멸</div>
                    </div>
                    <div class="flex flex-col justify-between px-3.5 py-2.5 rounded-md bg-zinc-950/70 border border-zinc-800">
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs text-zinc-300 font-medium">Net Vomma</span>
                            <span id="${t.id}-diff-netvomma" class="text-xs font-num"></span>
                        </div>
                        <div class="text-sm font-bold font-num text-zinc-100 mt-0.5" id="${t.id}-netvomma">--</div>
                        <div class="text-[11px] text-zinc-400 mt-0.5">딜러 dν/dIV 테일가속</div>
                    </div>
                </div>
            </div>

            <!-- [하단 2열] 좌: 누적 OI 방어벽 Top 10 / 우: 실시간 체결량 & 플로우 Top 10 -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div class="panel p-4 md:p-5">
                    <div class="flex flex-wrap justify-between items-center pb-3 mb-3.5 border-b border-zinc-800 gap-2">
                        <h3 class="text-sm font-bold text-[#facc15] uppercase tracking-wide">Open Interest Walls (Top 10)</h3>
                        <div id="${t.id}-oi-lag-notice" class="text-xs text-zinc-300">
                            OCC 정산 누적 미결제약정 순 (단위: 계약)
                        </div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                            <div class="text-[13px] font-semibold text-zinc-100 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-rose-400"></span>C-Wall (상단 저항)</span>
                                <span class="text-xs text-zinc-400 font-medium oi-sub-col-label">OI / Vol</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-[13.5px]">
                                    <thead>
                                        <tr class="text-xs text-zinc-300 border-b border-zinc-700/80 uppercase">
                                            <th class="py-2 px-2 w-8 font-semibold">#</th>
                                            <th class="py-2 px-2 font-semibold">Strike</th>
                                            <th class="py-2 px-2 text-right font-semibold oi-th-col3">OI</th>
                                            <th class="py-2 px-2 text-right font-semibold oi-th-col4">Vol</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-cwalls" class="divide-y divide-zinc-800/70 font-num"></tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <div class="text-[13px] font-semibold text-zinc-100 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400"></span>P-Wall (하단 지지)</span>
                                <span class="text-xs text-zinc-400 font-medium oi-sub-col-label">OI / Vol</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-[13.5px]">
                                    <thead>
                                        <tr class="text-xs text-zinc-300 border-b border-zinc-700/80 uppercase">
                                            <th class="py-2 px-2 w-8 font-semibold">#</th>
                                            <th class="py-2 px-2 font-semibold">Strike</th>
                                            <th class="py-2 px-2 text-right font-semibold oi-th-col3">OI</th>
                                            <th class="py-2 px-2 text-right font-semibold oi-th-col4">Vol</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-pwalls" class="divide-y divide-zinc-800/70 font-num"></tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="panel p-4 md:p-5">
                    <div class="flex flex-wrap justify-between items-center pb-3 mb-3.5 border-b border-zinc-800 gap-2">
                        <h3 class="text-sm font-bold text-[#facc15] uppercase tracking-wide vol-panel-heading">Intraday Active Volume (Top 10)</h3>
                        <div class="text-xs text-zinc-300 vol-panel-subtitle">정규장 실체결 및 회전율 상위</div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                            <div class="text-[13px] font-semibold text-zinc-100 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-rose-400"></span>Call 체결 상위</span>
                                <span class="text-xs text-zinc-400 font-medium vol-sub-col-label">Vol / OI / 회전율</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-[13.5px]">
                                    <thead>
                                        <tr class="text-xs text-zinc-300 border-b border-zinc-700/80 uppercase">
                                            <th class="py-2 px-2 w-8 font-semibold">#</th>
                                            <th class="py-2 px-2 font-semibold">Strike</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col3">Vol</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col4">OI</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col5">Turn</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-cvol" class="divide-y divide-zinc-800/70 font-num"></tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <div class="text-[13px] font-semibold text-zinc-100 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400"></span>Put 체결 상위</span>
                                <span class="text-xs text-zinc-400 font-medium vol-sub-col-label">Vol / OI / 회전율</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-[13.5px]">
                                    <thead>
                                        <tr class="text-xs text-zinc-300 border-b border-zinc-700/80 uppercase">
                                            <th class="py-2 px-2 w-8 font-semibold">#</th>
                                            <th class="py-2 px-2 font-semibold">Strike</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col3">Vol</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col4">OI</th>
                                            <th class="py-2 px-2 text-right font-semibold vol-th-col5">Turn</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-pvol" class="divide-y divide-zinc-800/70 font-num"></tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

// 섹션 전환 시 헤더/테이블 컬럼/레퍼런스 가이드 동기화
function applySectionChrome(section) {
    document.body.dataset.market = section;

    const idx = MARKET_SECTIONS.indexOf(section);
    const track = document.getElementById('market-switcher-track');
    if (track) track.dataset.activeIdx = String(Math.max(0, idx));

    document.querySelectorAll('.market-seg-btn').forEach(btn => {
        if (btn.dataset.section === section) btn.classList.add('is-active');
        else btn.classList.remove('is-active');
    });

    const usSubBar = document.getElementById('us-Watchlist-wrap');
    const cryptoSubBar = document.getElementById('crypto-scope-wrap');
    const cryptoBridgeStrip = document.getElementById('crypto-bridge-strip');
    const configUs = document.getElementById('config-grid-us');
    const configCrypto = document.getElementById('config-grid-crypto');
    const titleSym = document.getElementById('title-symbol');
    const titleSub = document.getElementById('title-sub-label');
    const sumMultNote = document.getElementById('summary-mult-note');
    const thNetDelta = document.getElementById('th-sum-netdelta');
    const accentBar = document.getElementById('title-accent-bar');

    if (section === "us") {
        if (usSubBar) usSubBar.classList.remove('hidden');
        if (cryptoSubBar) cryptoSubBar.classList.add('hidden');
        if (cryptoBridgeStrip) cryptoBridgeStrip.classList.add('hidden');
        if (configUs) configUs.classList.remove('hidden');
        if (configCrypto) configCrypto.classList.add('hidden');

        if (accentBar) accentBar.className = "w-1.5 h-5 bg-[#facc15] rounded-sm inline-block";
        if (titleSym) {
            titleSym.innerText = currentSymbol;
            titleSym.className = "font-num text-[#facc15]";
        }
        if (titleSub) titleSub.innerText = "US Options";
        if (sumMultNote) sumMultNote.innerText = "BSM 금리·배당 보정 · 승수 ×100주";
        if (thNetDelta) thNetDelta.innerText = "Net Δ (주식수)";

        document.querySelectorAll('.oi-sub-col-label').forEach(el => { el.innerText = "OI / Vol"; });
        document.querySelectorAll('.oi-th-col3').forEach(el => { el.innerText = "OI"; });
        document.querySelectorAll('.oi-th-col4').forEach(el => { el.innerText = "Vol"; });
        document.querySelectorAll('.vol-panel-heading').forEach(el => { el.innerText = "Intraday Active Volume (Top 10)"; });
        document.querySelectorAll('.vol-panel-subtitle').forEach(el => { el.innerText = "정규장 실체결 및 회전율 상위"; });
        document.querySelectorAll('.vol-sub-col-label').forEach(el => { el.innerText = "Vol / OI / 회전율"; });
        document.querySelectorAll('.vol-th-col3').forEach(el => { el.innerText = "Vol"; });
        document.querySelectorAll('.vol-th-col4').forEach(el => { el.innerText = "OI"; });
        document.querySelectorAll('.vol-th-col5').forEach(el => { el.innerText = "Turn"; });
    } else {
        const coin = section === "eth" ? "ETH" : "BTC";
        const isEth = coin === "ETH";
        if (usSubBar) usSubBar.classList.add('hidden');
        if (cryptoSubBar) cryptoSubBar.classList.remove('hidden');
        if (cryptoBridgeStrip) cryptoBridgeStrip.classList.remove('hidden');
        if (configUs) configUs.classList.add('hidden');
        if (configCrypto) configCrypto.classList.remove('hidden');

        if (accentBar) accentBar.className = `w-1.5 h-5 ${isEth ? 'bg-teal-400' : 'bg-amber-500'} rounded-sm inline-block`;
        if (titleSym) {
            titleSym.innerText = coin;
            titleSym.className = `font-num ${isEth ? 'text-teal-300' : 'text-amber-400'}`;
        }
        if (titleSub) titleSub.innerText = isEth ? "24/7 Multi-Venue Options" : "24/7 Crypto Options";
        if (sumMultNote) sumMultNote.innerText = `Black-76 선도가 · 승수 ×1 ${coin} · Deribit(t−8h)+OKX·Bybit(실시간)`;
        if (thNetDelta) thNetDelta.innerText = `Net Δ (${coin})`;

        document.querySelectorAll('.oi-sub-col-label').forEach(el => { el.innerText = `OI(${coin}) / 실시간`; });
        document.querySelectorAll('.oi-th-col3').forEach(el => { el.innerText = `OI (${coin})`; });
        document.querySelectorAll('.oi-th-col4').forEach(el => { el.innerText = "OKX·Bybit"; });
        document.querySelectorAll('.vol-panel-heading').forEach(el => { el.innerText = "Real-Time Vol & 8H Flow Bridge (Top 10)"; });
        document.querySelectorAll('.vol-panel-subtitle').forEach(el => { el.innerText = "volume_realtime · 8h 순 테이커 · 지연블록(BLK)"; });
        document.querySelectorAll('.vol-sub-col-label').forEach(el => { el.innerText = "RT Vol / 8h Taker / 회전율"; });
        document.querySelectorAll('.vol-th-col3').forEach(el => { el.innerText = "RT Vol"; });
        document.querySelectorAll('.vol-th-col4').forEach(el => { el.innerText = "8h Taker"; });
        document.querySelectorAll('.vol-th-col5').forEach(el => { el.innerText = "RT Turn"; });

        renderCryptoQuickControls();
    }

    renderReferenceFooter(section);
}

// 공통 IV 상대가치(IVR·IVP) · 분산위험프리미엄(VRP) · 기대변동폭(±1σ) & 0DTE 감마 집중도 진단 스트립
function renderIvRegimeStrip(activeTierId = currentActiveTab) {
    const stripEl = document.getElementById('iv-regime-strip');
    if (!stripEl) return;

    const isCrypto = isCryptoSection();
    const coin = isCrypto ? getActiveCryptoCoin() : null;
    const st = isCrypto ? cryptoState[coin] : null;
    const summaries = isCrypto ? st.tierSummaries : latestTierSummaries;
    const spotRef = getEffectiveSpot();
    const fmtP = (v) => isCrypto ? fmtCryptoPrice(v, coin) : fmtPrice(v);

    if (!spotRef || spotRef <= 0 || !summaries || Object.keys(summaries).length === 0) {
        stripEl.innerHTML = `<div class="text-xs text-zinc-400 py-1 px-1">IV 상대가치(IVR·IVP) · VRP · ±1σ 기대변동폭 · 0DTE 감마 집중도 연산 대기 중...</div>`;
        return;
    }

    const activeTier = summaries[activeTierId] || summaries["0dte"] || Object.values(summaries)[0];
    const t1 = summaries["0dte"];
    const t3 = summaries["monthly"];
    const t4 = summaries["nextmonth"];

    // 4-Tier GEX 집중도 계산 (단기 0DTE vs 구조적 T3·T4)
    const allTierArr = Object.values(summaries);
    const totalAbsGex = allTierArr.reduce((acc, s) => acc + Math.abs(s.netG || 0), 0);
    const t1SharePct = (t1 && totalAbsGex > 0) ? (Math.abs(t1.netG || 0) / totalAbsGex) * 100 : 0;
    const structuralGex = ((t3 ? t3.netG : 0) || 0) + ((t4 ? t4.netG : 0) || 0);
    const isT1Heavy = t1SharePct >= 48;

    let card1Html = "";
    let card2Html = "";

    if (isCrypto) {
        const effDvol = st.dvol30 > 0 ? st.dvol30 : st.atmIv30Fallback;
        const ivr = st.ivr52w;
        const ivp = st.ivp52w;
        const hasHist = ivr !== null && ivp !== null;
        const spikeDistort = hasHist && Math.abs(ivp - ivr) >= 20 && (ivp >= 60 || ivr <= 35);

        let volPill = `<span class="status-pill status-pill-blue"><span class="status-pill-dot bg-sky-400"></span>52주 히스토리 수집중</span>`;
        if (hasHist) {
            if (spikeDistort) {
                volPill = `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>스파이크 왜곡 · IVP 우선</span>`;
            } else if (ivp >= 70) {
                volPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>고변동 · Short Vega 구간</span>`;
            } else if (ivp <= 30) {
                volPill = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>저변동 · Long Vega 구간</span>`;
            } else {
                volPill = `<span class="status-pill status-pill-blue"><span class="status-pill-dot bg-sky-400"></span>중립 변동성 레짐</span>`;
            }
        }

        card1Html = `
            <div class="metric-cell p-3.5 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">IV Relative Value (52W DVOL)</span>
                    ${volPill}
                </div>
                <div class="flex items-baseline justify-between gap-3 flex-wrap font-num">
                    <div>
                        <span class="text-xs text-zinc-400 mr-1">IVR</span>
                        <span class="text-lg font-bold ${hasHist && ivr >= 70 ? 'text-neg' : (hasHist && ivr <= 30 ? 'text-pos' : 'text-white')}">${hasHist ? ivr.toFixed(0) + '%' : '--'}</span>
                        <span class="text-xs text-zinc-400 ml-3 mr-1">IVP</span>
                        <span class="text-lg font-bold ${hasHist && ivp >= 70 ? 'text-neg' : (hasHist && ivp <= 30 ? 'text-pos' : 'text-amber-300')}">${hasHist ? ivp.toFixed(0) + '%' : '--'}</span>
                    </div>
                    <div class="text-xs text-zinc-300">
                        52W ${hasHist ? `${st.dvol52wLow.toFixed(1)}–${st.dvol52wHigh.toFixed(1)}%` : '--'}
                    </div>
                </div>
                <div class="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                    <div style="width:${hasHist ? Math.min(100, Math.max(2, ivp)).toFixed(0) : 0}%" class="h-full ${hasHist && ivp >= 70 ? 'bg-rose-400' : (hasHist && ivp <= 30 ? 'bg-emerald-400' : 'bg-sky-400')}"></div>
                </div>
            </div>
        `;

        const rv30 = st.rv30d;
        const rv7 = st.rv7d;
        const pk30 = st.parkinsonRv30d;
        const vrp30 = (effDvol > 0 && rv30 !== null) ? (effDvol - rv30) : null;
        const wingSpread = (effDvol > 0 && st.atmIv30Fallback > 0) ? (effDvol - st.atmIv30Fallback) : null;
        const termSpread = (st.atmIv7d > 0 && effDvol > 0) ? (st.atmIv7d - effDvol) : null;
        const isNegVrp = vrp30 !== null && vrp30 < 0;
        const isBackw = termSpread !== null && termSpread > 1.0;

        let vrpPill = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>정상 콘탱고 · 양(+) VRP</span>`;
        if (isNegVrp && isBackw) {
            vrpPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RV&gt;IV · 백워데이션 경보</span>`;
        } else if (isNegVrp) {
            vrpPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RV&gt;IV · 감마 저평가 주의</span>`;
        } else if (isBackw) {
            vrpPill = `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>7D &gt; DVOL 백워데이션</span>`;
        }

        card2Html = `
            <div class="metric-cell p-3.5 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">VRP &amp; Term Structure</span>
                    ${vrpPill}
                </div>
                <div class="flex items-baseline justify-between gap-2 flex-wrap font-num">
                    <div>
                        <span class="text-xs text-zinc-400 mr-1">VRP(30D)</span>
                        <span class="text-lg font-bold ${vrp30 === null ? 'text-zinc-300' : (vrp30 >= 0 ? 'text-pos' : 'text-neg')}">${vrp30 !== null ? `${vrp30 >= 0 ? '+' : ''}${vrp30.toFixed(1)}%p` : '--'}</span>
                    </div>
                    <div class="text-xs text-zinc-300">
                        RV30 <strong class="text-white">${rv30 !== null ? rv30.toFixed(1) + '%' : '--'}</strong> · RV7 <strong class="text-zinc-200">${rv7 !== null ? rv7.toFixed(1) + '%' : '--'}</strong>
                    </div>
                </div>
                <div class="text-xs text-zinc-300 flex items-center justify-between gap-2 flex-wrap font-num">
                    <span title="모형 무관 DVOL과 등가격 30D ATM IV의 격차(외가격 테일 윙 프리미엄 추정)">테일 윙(DVOL−ATM): <strong class="${wingSpread !== null && wingSpread >= 3 ? 'text-amber-300' : 'text-zinc-100'}">${wingSpread !== null ? `${wingSpread >= 0 ? '+' : ''}${wingSpread.toFixed(1)}%p` : '--'}</strong></span>
                    <span title="Parkinson 고가-저가 기반 30일 실현변동성">PK30: <strong class="text-zinc-200">${pk30 !== null ? pk30.toFixed(1) + '%' : '--'}</strong></span>
                </div>
            </div>
        `;
    } else {
        const hvHist = usVolHistoryCache[currentSymbol] || null;
        const vix = usVixBenchmarkCache;
        const hasVix = vix.ivr52w !== null && vix.ivp52w !== null;
        const hasHv = hvHist && hvHist.hv52wPct !== null;

        let volPill = `<span class="status-pill status-pill-blue"><span class="status-pill-dot bg-sky-400"></span>히스토리 연동 대기</span>`;
        if (hasVix) {
            if (vix.ivp52w >= 70) volPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>VIX 고변동 (IVP ${vix.ivp52w.toFixed(0)}%)</span>`;
            else if (vix.ivp52w <= 30) volPill = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>VIX 저변동 (IVP ${vix.ivp52w.toFixed(0)}%)</span>`;
            else volPill = `<span class="status-pill status-pill-blue"><span class="status-pill-dot bg-sky-400"></span>VIX 중립 (IVP ${vix.ivp52w.toFixed(0)}%)</span>`;
        }

        card1Html = `
            <div class="metric-cell p-3.5 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">IV Relative Value (VIX · 52W HV)</span>
                    ${volPill}
                </div>
                <div class="flex items-baseline justify-between gap-2 flex-wrap font-num">
                    <div>
                        <span class="text-xs text-zinc-400 mr-1">VIX IVR</span>
                        <span class="text-lg font-bold text-white">${hasVix ? vix.ivr52w.toFixed(0) + '%' : '--'}</span>
                        <span class="text-xs text-zinc-400 ml-2.5 mr-1">IVP</span>
                        <span class="text-lg font-bold ${hasVix && vix.ivp52w >= 70 ? 'text-neg' : (hasVix && vix.ivp52w <= 30 ? 'text-pos' : 'text-amber-300')}">${hasVix ? vix.ivp52w.toFixed(0) + '%' : '--'}</span>
                    </div>
                    <div class="text-xs text-zinc-300">
                        VIX ${vix.spot > 0 ? vix.spot.toFixed(1) : '--'} (${hasVix ? `${vix.low52w.toFixed(1)}–${vix.high52w.toFixed(1)}` : '--'})
                    </div>
                </div>
                <div class="text-xs text-zinc-300 flex items-center justify-between gap-2 flex-wrap font-num">
                    <span>${currentSymbol} HV30 백분위: <strong class="text-white">${hasHv ? hvHist.hv52wPct.toFixed(0) + '%' : '--'}</strong> (Rank ${hasHv ? hvHist.hv52wRank.toFixed(0) + '%' : '--'})</span>
                    <span>52W ${hasHv ? `${hvHist.hv52wLow.toFixed(1)}–${hvHist.hv52wHigh.toFixed(1)}%` : '--'}</span>
                </div>
            </div>
        `;

        const rv30 = hvHist ? hvHist.rv30d : null;
        const rv10 = hvHist ? hvHist.rv10d : null;
        const vrp30 = (currentAtmIv30 > 0 && rv30 !== null) ? (currentAtmIv30 - rv30) : null;
        const termSpread = (currentAtmIv9d > 0 && currentAtmIv30 > 0) ? (currentAtmIv9d - currentAtmIv30) : null;
        const isNegVrp = (vrp30 !== null && vrp30 < 0) || (currentAtmIv30 > 0 && rv10 !== null && rv10 > currentAtmIv30 + 1.5);
        const isBackw = termSpread !== null && termSpread > 1.5;

        let vrpPill = `<span class="status-pill status-pill-green"><span class="status-pill-dot bg-emerald-400"></span>콘탱고 · 양(+) VRP</span>`;
        if (isNegVrp && isBackw) {
            vrpPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RV&gt;IV · 9D 역전 경보</span>`;
        } else if (isNegVrp) {
            vrpPill = `<span class="status-pill status-pill-red"><span class="status-pill-dot bg-rose-400"></span>RV&gt;IV · 감마 저평가 주의</span>`;
        } else if (isBackw) {
            vrpPill = `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>9D &gt; 30D 이벤트 백워데이션</span>`;
        }

        card2Html = `
            <div class="metric-cell p-3.5 flex flex-col justify-between gap-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">VRP &amp; 9D/30D Term Structure</span>
                    ${vrpPill}
                </div>
                <div class="flex items-baseline justify-between gap-2 flex-wrap font-num">
                    <div>
                        <span class="text-xs text-zinc-400 mr-1">VRP(30D)</span>
                        <span class="text-lg font-bold ${vrp30 === null ? 'text-zinc-300' : (vrp30 >= 0 ? 'text-pos' : 'text-neg')}">${vrp30 !== null ? `${vrp30 >= 0 ? '+' : ''}${vrp30.toFixed(1)}%p` : '--'}</span>
                    </div>
                    <div class="text-xs text-zinc-300">
                        RV30 <strong class="text-white">${rv30 !== null ? rv30.toFixed(1) + '%' : '--'}</strong> · RV10 <strong class="text-zinc-200">${rv10 !== null ? rv10.toFixed(1) + '%' : '--'}</strong>
                    </div>
                </div>
                <div class="text-xs text-zinc-300 flex items-center justify-between gap-2 flex-wrap font-num">
                    <span>9D−30D 기울기: <strong class="${isBackw ? 'text-rose-300' : 'text-zinc-100'}">${termSpread !== null ? `${termSpread >= 0 ? '+' : ''}${termSpread.toFixed(1)}%p` : '--'}</strong></span>
                    <span>PK30: <strong class="text-zinc-200">${hvHist && hvHist.parkinsonRv30d !== null ? hvHist.parkinsonRv30d.toFixed(1) + '%' : '--'}</strong></span>
                </div>
            </div>
        `;
    }

    // Card 3: 기대변동폭(±1σ) 대 매물벽 포섭 진단 & 0DTE vs 구조적(T3·T4) 감마 비중
    const refIv30 = isCrypto ? (st.dvol30 > 0 ? st.dvol30 : st.atmIv30Fallback) : currentAtmIv30;
    const oneDayDiv = isCrypto ? 19.10497 : 15.87451;
    const oneDayPct = refIv30 > 0 ? (refIv30 / oneDayDiv) : 0;
    const oneDayUsd = spotRef * (oneDayPct / 100.0);

    const emLo = activeTier ? activeTier.emLow1Sigma : 0;
    const emHi = activeTier ? activeTier.emHigh1Sigma : 0;
    const zgInBand = activeTier && activeTier.zeroGammaPrice > 0 && emLo > 0 && activeTier.zeroGammaPrice >= emLo && activeTier.zeroGammaPrice <= emHi;
    const pwInBand = activeTier && activeTier.topPWall > 0 && emLo > 0 && activeTier.topPWall >= emLo && activeTier.topPWall <= emHi;
    const cwInBand = activeTier && activeTier.topCWall > 0 && emLo > 0 && activeTier.topCWall >= emLo && activeTier.topCWall <= emHi;

    const wallTags = [];
    if (zgInBand) wallTags.push(`<span class="text-pivot font-semibold">Zero Γ</span>`);
    if (pwInBand) wallTags.push(`<span class="text-pos font-semibold">P-Wall</span>`);
    if (cwInBand) wallTags.push(`<span class="text-neg font-semibold">C-Wall</span>`);
    const bandNote = wallTags.length > 0 ? `±1σ 내 사정권: ${wallTags.join(' · ')}` : `±1σ 내 핵심 벽 없음 (돌파/확장 여지)`;

    const gexPill = isT1Heavy
        ? `<span class="status-pill status-pill-amber"><span class="status-pill-dot bg-amber-400"></span>T1 감마 ${t1SharePct.toFixed(0)}% · 언피닝 주의</span>`
        : `<span class="status-pill status-pill-teal"><span class="status-pill-dot bg-teal-300"></span>T1 감마 ${t1SharePct.toFixed(0)}%</span>`;

    const card3Html = `
        <div class="metric-cell p-3.5 flex flex-col justify-between gap-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-xs font-bold text-zinc-200 uppercase tracking-wide">${activeTier.tierCode || 'T1'} ±1σ Expected Move &amp; GEX</span>
                ${gexPill}
            </div>
            <div class="flex items-baseline justify-between gap-2 flex-wrap font-num">
                <div class="text-sm font-bold text-white">
                    ${emLo > 0 ? `${fmtP(emLo)} ~ ${fmtP(emHi)}` : '--'}
                </div>
                <div class="text-xs text-zinc-300">
                    1D ±${oneDayPct > 0 ? oneDayPct.toFixed(2) + '%' : '--'} (${oneDayUsd > 0 ? '±' + fmtP(oneDayUsd) : '--'})
                </div>
            </div>
            <div class="text-xs text-zinc-300 flex items-center justify-between gap-2 flex-wrap font-num">
                <span>${bandNote}</span>
                <span>T3·T4: <strong class="${structuralGex >= 0 ? 'text-pos' : 'text-neg'}">${fmtLargeUSD(structuralGex)}</strong></span>
            </div>
        </div>
    `;

    stripEl.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs">${card1Html}${card2Html}${card3Html}</div>`;
}

function renderReferenceFooter(section) {
    const titleEl = document.getElementById('ref-guide-subtitle');
    const bodyEl = document.getElementById('ref-guide-grid');
    if (!bodyEl) return;

    if (section === "us") {
        if (titleEl) titleEl.innerText = "BSM 배당·금리 보정 · 총분산(Total Variance) 보간 · VIX v5.0 호가 필터 · 6대 시장 레짐 교차 검증";
        bodyEl.innerHTML = `
            <div class="space-y-2.5">
                <div class="text-xs font-bold text-[#facc15] uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    01. 상대 변동성(IVR·IVP) · VRP · ±1σ 기대변동
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">IVR vs IVP 병행 판독</strong>: 연중 단기 스파이크 1회만으로도 IV Rank가 비정상적으로 낮게 눌리므로 <strong class="text-zinc-100">VIX 52주 IVP</strong> 및 종목 HV30 백분위를 함께 대조합니다 (70% 이상 고변동 · 30% 이하 저변동).</li>
                    <li><strong class="text-white font-semibold">VRP (30D IV − 30D RV)</strong>: 음수(RV &gt; IV) 역전 시 딜러 감마가 저평가되어 헤징 손실이 누적되는 불안정 구간으로 경보가 점등됩니다.</li>
                    <li><strong class="text-white font-semibold">±1σ 기대변동폭 (거래일 252일 기준)</strong>: <code class="text-zinc-100">Spot · exp(±IV·√T)</code> 비대칭 로그정규 경계와 Call/Put Wall·Zero Γ의 사정권 포함 여부를 즉시 판별합니다.</li>
                </ul>
            </div>

            <div class="space-y-2.5">
                <div class="text-xs font-bold text-[#facc15] uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    02. 핵심 감마 변곡점 · 6대 시장 레짐
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">Zero Γ · Net Γ · Max Pain 위상</strong>: 시장 방향 가속/완충을 좌우하는 Zero Γ·Net Γ를 최상단에 배치하고 정적 OI 지표인 Max Pain은 저변동 만기 보조 자석으로 분리했습니다.</li>
                    <li><strong class="text-white font-semibold">6대 레짐 자동 분류</strong>: <span class="text-emerald-300">압축·피닝</span> / <span class="text-sky-300">반나-참 드래프트</span> / <span class="text-amber-300">감마 플립·상방 콜 스퀴즈</span> / <span class="text-rose-300">숏 감마 추세·급성 스트레스</span>로 분류합니다.</li>
                    <li><strong class="text-white font-semibold">T1 감마 집중도 &amp; 언피닝</strong>: 당일만기(0DTE) 감마 비중이 48%를 초과하면 만기 결제 직후 감마·참 쿠션 소멸(OPEX Unpinning) 주의를 표시합니다.</li>
                </ul>
            </div>

            <div class="space-y-2.5">
                <div class="text-xs font-bold text-[#facc15] uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    03. 윙 절삭 필터 · 2차 교차 그릭스
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">|Δ| &lt; 0.05 절삭 &amp; 양방향 호가 필터</strong>: 극외가격 저유동성 날개 호가 노이즈를 제거해 25Δ Risk Reversal(스큐)과 <strong class="text-zinc-100">25Δ Butterfly(테일 볼록성)</strong> 왜곡을 차단합니다.</li>
                    <li><strong class="text-white font-semibold">Net Vanna · Charm</strong>: IV 급락(Vol Crush) 시 딜러 숏풋 환매수(+Vanna)와 시간 경과에 따른 외가격 델타 소멸(Charm) 헤징 압력을 계량화합니다.</li>
                    <li><strong class="text-white font-semibold">Net Vomma (Volga)</strong>: 변동성 급등 시 베가 자체가 기하급수적으로 팽창하는 테일 리스크 피드백 민감도(<code class="text-zinc-100">dν/dIV</code>)를 산출합니다.</li>
                </ul>
            </div>
        `;
    } else {
        const coin = section === "eth" ? "ETH" : "BTC";
        if (titleEl) titleEl.innerText = `Black-76 선도가 · DVOL 52W IVR·IVP & VRP · |Δ|<0.05 윙 절삭 · Deribit t−8h + OKX·Bybit 실시간 OI`;
        bodyEl.innerHTML = `
            <div class="space-y-2.5">
                <div class="text-xs font-bold text-amber-400 uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    01. DVOL 상대가치 · VRP · 테일 윙 분해
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">52주 IVR vs IVP</strong>: Deribit 365일 일봉 DVOL을 기반으로 52주 범위 위치(IVR)와 빈도 백분위(IVP)를 병행해 단기 스파이크 착시를 방지합니다.</li>
                    <li><strong class="text-white font-semibold">VRP &amp; 테일 윙 프리미엄</strong>: <code class="text-zinc-100">DVOL − 30D RV</code>로 변동성 위험 프리미엄을, <code class="text-zinc-100">DVOL − 30D ATM IV</code>로 외가격 테일 날개 고평가 여부를 분리합니다 (RV&gt;IV 시 감마 저평가 경보).</li>
                    <li><strong class="text-white font-semibold">±1σ 기대변동 (365일 연속)</strong>: 1일 기본 변동폭(<code class="text-zinc-100">DVOL/19.1</code>)과 각 만기 로그정규 <code class="text-zinc-100">Spot·exp(±IV·√T)</code> 밴드 내 P-Wall/C-Wall/Zero Γ 포함 여부를 자동 확인합니다.</li>
                </ul>
            </div>

            <div class="space-y-2.5">
                <div class="text-xs font-bold text-teal-300 uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    02. 8h 지연 보정 &amp; 멀티베뉴 실시간 OI
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">8.0h 롤링 스냅샷 보완</strong>: T3·T4 거시 벽 신뢰도는 85~95%를 유지하며, T1·T2 단기물은 <code class="text-zinc-100">volume_realtime</code> 회전율과 최근 8h 순 테이커 플로우 브리지·OKX/Bybit 실시간 OI를 결합합니다.</li>
                    <li><strong class="text-white font-semibold">16:00~17:00 KST 하드캡 동기화</strong>: 일일 정산 1시간 전 지연 Block RFQ 전량 공시 구간 진입 시 상단 시계 배지가 자동 전환됩니다.</li>
                    <li><strong class="text-white font-semibold">RED ZONE · 펀딩 과열 중첩</strong>: 8h 현물 ±4% 급변 또는 <code class="text-zinc-100">Net Γ &lt; 0</code> 상태에서 무기한 선물 펀딩비 과열·백워데이션이 겹치면 청산 연쇄 경보가 점등됩니다.</li>
                </ul>
            </div>

            <div class="space-y-2.5">
                <div class="text-xs font-bold text-[#facc15] uppercase tracking-wider pb-1.5 border-b border-zinc-800">
                    03. Black-76 · 25Δ 스큐·버터플라이 · Vomma
                </div>
                <ul class="space-y-2 text-zinc-300">
                    <li><strong class="text-white font-semibold">인버스 델타 &amp; |Δ| &lt; 0.05 컷오프</strong>: 코인 담보 옵션의 마진 델타(<code class="text-zinc-100">±K/F·N(±d2)</code>)를 반영하고, DVOL 규격과 동일하게 <code class="text-zinc-100">|Δ| &lt; 0.05</code> 극외가격 호가를 절삭해 스큐·버터플라이 노이즈를 제거합니다.</li>
                    <li><strong class="text-white font-semibold">25Δ 콜 스큐 역전 경보</strong>: 강세장 25Δ 콜 IV가 풋 IV를 2%p 이상 상회하면 명목 C-Wall이 저항선이 아닌 <strong>상방 감마 스퀴즈 발판</strong>으로 뒤집힐 위험을 즉시 경고합니다.</li>
                    <li><strong class="text-white font-semibold">Net Vanna · Charm · Vomma</strong>: IV 변화 재헤징(Vanna), 델타 소멸(Charm), 테일 베가 가속(Vomma) 3대 2차 그릭스를 전 만기 계층에서 동시 추적합니다.</li>
                </ul>
            </div>
        `;
    }
}

function clearBoardOnSymbolSwitch(symLabel) {
    document.getElementById('spot-label').innerText = isCryptoSection() ? `${symLabel} INDEX` : `${symLabel} SPOT`;
    document.getElementById('val-spot').innerText = "--";
    document.getElementById('val-iv').innerText = "--";
    document.getElementById('snap-diff-spot').innerText = "";
    document.getElementById('snap-diff-iv').innerText = "";

    const cadEl = document.getElementById('cadence-badge');
    if (cadEl) {
        cadEl.innerText = "만기주기 확인중";
        cadEl.className = "px-2.5 py-1 rounded-md text-xs font-semibold bg-zinc-900 text-[#facc15] border border-zinc-700 whitespace-nowrap";
    }

    const bridgeEl = document.getElementById('crypto-bridge-strip');
    if (bridgeEl && isCryptoSection()) {
        bridgeEl.innerHTML = `<div class="text-xs text-zinc-300 py-1 px-1">${symLabel} 멀티베뉴 OI 및 최근 8시간 실체결 플로우 브리지 집계 중...</div>`;
    }

    const ivStrip = document.getElementById('iv-regime-strip');
    if (ivStrip) {
        ivStrip.innerHTML = `<div class="text-xs text-zinc-400 py-1 px-1">${symLabel} IV 상대가치(IVR·IVP) · VRP · ±1σ 기대변동폭 집계 중...</div>`;
    }

    tiers.forEach((t, idx) => {
        const sumRow = document.getElementById(`sum-row-${t.id}`);
        if (sumRow) {
            sumRow.innerHTML = idx === 0
                ? `<td colspan="9" class="py-3 px-3 text-zinc-300 font-sans">${symLabel} 옵션 체인 수신 중...</td>`
                : "";
        }
        document.getElementById(`tab-sub-${t.id}`).innerText = "탐색중...";
        document.getElementById(`${t.id}-expiry-badge`).innerText = "만기 로드중...";

        const regBanner = document.getElementById(`${t.id}-regime-banner`);
        if (regBanner) {
            regBanner.className = "w-full md:w-auto px-3.5 py-1.5 rounded-md border text-xs md:text-[13px] font-semibold flex items-center justify-between gap-3 bg-zinc-900 border-zinc-700 text-zinc-300";
            regBanner.innerHTML = "<span>감마 레짐 연산 중...</span>";
        }

        const lagEl = document.getElementById(`${t.id}-oi-lag-notice`);
        if (lagEl) {
            lagEl.innerHTML = isCryptoSection()
                ? `Deribit t−8h + OKX·Bybit 실시간 병합 대기중`
                : "OCC 정산 누적 미결제약정 순 (단위: 계약)";
        }

        ['maxpain','zerogamma','zerodelta','netgamma','netdelta','skew','pcr','tieriv','bf25','netvega','nettheta','netvanna','netcharm','netvomma'].forEach(k => {
            const el = document.getElementById(`${t.id}-${k}`);
            if (el) el.innerText = "--";
        });
        const emSub = document.getElementById(`${t.id}-em1s-sub`);
        if (emSub) emSub.innerText = "기대변동 밴드 대기중";
        clearTierDiffBadges(t.id);
        ['cwalls','pwalls','cvol','pvol'].forEach(tb => {
            const tbody = document.getElementById(`${t.id}-${tb}`);
            if (tbody) tbody.innerHTML = "";
        });
    });
}

function switchTab(targetId) {
    currentActiveTab = targetId;
    tiers.forEach(t => {
        const pane = document.getElementById(`pane-${t.id}`);
        const btn = document.getElementById(`btn-tab-${t.id}`);
        const sumRow = document.getElementById(`sum-row-${t.id}`);
        if (t.id === targetId) {
            pane.classList.remove('hidden');
            btn.classList.add('tier-tab-active');
            btn.classList.remove('opacity-85');
            if (sumRow) sumRow.classList.add('bg-zinc-800/45');
        } else {
            pane.classList.add('hidden');
            btn.classList.remove('tier-tab-active');
            btn.classList.add('opacity-85');
            if (sumRow) sumRow.classList.remove('bg-zinc-800/45');
        }
    });
    if (typeof renderIvRegimeStrip === "function") {
        renderIvRegimeStrip(targetId);
    }
}

function toggleConfigBar() {
    document.getElementById('config-bar').classList.toggle('hidden');
}

function setFeedStatus(state, text) {
    const el = document.getElementById('feed-status');
    if (!el) return;
    if (state === 'ok') {
        el.className = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-zinc-900 text-zinc-100 border border-zinc-600 whitespace-nowrap";
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400 mr-1.5 shrink-0"></span>${text}`;
    } else if (state === 'loading') {
        el.className = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-zinc-900 text-zinc-200 border border-zinc-700 whitespace-nowrap";
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-400 animate-pulse mr-1.5 shrink-0"></span>${text}`;
    } else {
        el.className = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-950/60 text-rose-300 border border-rose-700/70 whitespace-nowrap";
        el.innerHTML = `<span class="w-2 h-2 rounded-full bg-rose-400 mr-1.5 shrink-0"></span>${text}`;
    }
}

function flashActionButton(btnId, tempText) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const orig = btn.dataset.origText || btn.innerText;
    btn.dataset.origText = orig;
    btn.innerText = tempText;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => {
        btn.innerText = orig;
    }, 1600);
}

// ================= 섹션별 독립 스냅샷 관리 =================
function getSnapshotKey() {
    if (isCryptoSection()) {
        const coin = getActiveCryptoCoin();
        return `crypto_4tier_quant_snap_${coin}_${cryptoVenueMode}_v1`;
    }
    return `us_4tier_quant_snap_${currentSymbol}_v1`;
}

function getSavedSnapshot() {
    try {
        const raw = localStorage.getItem(getSnapshotKey());
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

function saveSnapshot() {
    const activeMetrics = isCryptoSection()
        ? cryptoState[getActiveCryptoCoin()].metrics
        : latestMetrics;
    if (!activeMetrics || Object.keys(activeMetrics).length === 0) return;

    const ivBench = isCryptoSection()
        ? (cryptoState[getActiveCryptoCoin()].dvol30 || cryptoState[getActiveCryptoCoin()].atmIv30Fallback)
        : currentAtmIv30;

    const snap = {
        timeStr: new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' }),
        spotPrice: getEffectiveSpot(),
        iv30: ivBench,
        tiers: JSON.parse(JSON.stringify(activeMetrics))
    };
    try {
        localStorage.setItem(getSnapshotKey(), JSON.stringify(snap));
        updateSnapshotUI();
        if (isCryptoSection()) {
            const coin = getActiveCryptoCoin();
            if (cryptoState[coin].deribitInverseRaw) processCryptoFullChain(coin);
        } else if (rawCboeChain) {
            processFullChain(rawCboeChain);
        }
    } catch (e) {}
}

function clearSnapshot() {
    try {
        localStorage.removeItem(getSnapshotKey());
        updateSnapshotUI();
        if (isCryptoSection()) {
            const coin = getActiveCryptoCoin();
            if (cryptoState[coin].deribitInverseRaw) processCryptoFullChain(coin);
        } else if (rawCboeChain) {
            processFullChain(rawCboeChain);
        }
    } catch (e) {}
}

function clearTierDiffBadges(prefixId) {
    DIFF_KEYS.forEach(k => {
        const el = document.getElementById(`${prefixId}-diff-${k}`);
        if (el) el.innerText = "";
    });
}

function updateSnapshotUI() {
    const snap = getSavedSnapshot();
    const btnText = document.getElementById('btn-snap-text');
    const btnClear = document.getElementById('btn-snap-clear');
    const banner = document.getElementById('snap-status-banner');
    const labelSym = isCryptoSection() ? getActiveCryptoCoin() : currentSymbol;

    if (snap) {
        btnText.innerText = `${snap.timeStr} 갱신`;
        btnClear.classList.remove('hidden');
        const pStr = isCryptoSection() ? fmtCryptoPrice(snap.spotPrice, labelSym) : fmtPrice(snap.spotPrice);
        banner.innerHTML = `<span class="text-white font-semibold">[${labelSym} ${snap.timeStr} 기준 고정 · ${pStr}]</span> <span class="text-zinc-300">만기별 실시간 증감량(Δ) 추적 중</span>`;
    } else {
        btnText.innerText = "스냅샷 고정";
        btnClear.classList.add('hidden');
        banner.innerText = isCryptoSection()
            ? `스냅샷 미설정 · Deribit OI: t−8h 롤링 / OKX·Bybit OI · 호가 IV · RT 체결량: 실시간`
            : "스냅샷 미설정 · OI: OCC 개장 전 정산 / 거래량·IV: 15분 지연";
        if (!isCryptoSection()) {
            document.getElementById('snap-diff-spot').innerText = "";
            document.getElementById('snap-diff-iv').innerText = "";
        }
        tiers.forEach(t => clearTierDiffBadges(t.id));
    }
}

function renderDiffBadge(elId, diffVal, formatter, colorLogic = 'standard') {
    const el = document.getElementById(elId);
    if (!el) return;
    if (isNaN(diffVal) || Math.abs(diffVal) < 1e-4) {
        el.innerText = "-";
        el.className = "text-xs font-num text-zinc-400";
        return;
    }
    el.innerText = "Δ " + formatter(diffVal);
    if (colorLogic === 'skew') {
        el.className = `text-xs font-num font-semibold ${diffVal > 0 ? 'text-neg' : 'text-pos'}`;
    } else {
        el.className = `text-xs font-num font-semibold ${diffVal > 0 ? 'text-pos' : 'text-neg'}`;
    }
}
