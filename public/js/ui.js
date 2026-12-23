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
            ? "bg-[#eab308] text-zinc-950 font-bold"
            : "text-[#eab308]/85 hover:text-[#eab308] hover:bg-zinc-800/70 font-medium";
        const delBtn = quickWatchlist.length > 1
            ? `<span onclick="removeQuickSymbol(event, '${item.sym}')" class="ml-1.5 text-[10px] opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer" title="${item.sym} 제거">×</span>`
            : "";
        return `<button onclick="changeSymbol('${item.sym}')" class="px-2 py-0.5 rounded-sm flex items-center transition-colors ${btnCls}">
            <span>${item.sym}</span>${delBtn}
        </button>`;
    }).join('');

    const hasIbit = quickWatchlist.some(x => x.sym === "IBIT");
    const hasEtha = quickWatchlist.some(x => x.sym === "ETHA");
    const etfPresetBtn = (!hasIbit || !hasEtha)
        ? `<button onclick="addCryptoEtfPresets()" class="px-2 py-0.5 rounded-sm text-[11px] text-amber-300/80 hover:text-amber-200 hover:bg-zinc-800/80 border-l border-zinc-800 ml-0.5" title="미국 크립토 현물 ETF 옵션 (IBIT · ETHA) 워치리스트 추가">+IBIT·ETHA</button>`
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
                <div class="flex flex-col md:flex-row justify-between items-start md:items-center pb-3.5 mb-4 border-b border-zinc-800/80 gap-2.5">
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="text-[11px] font-num font-semibold px-1.5 py-0.5 rounded bg-zinc-800 text-[#eab308]">${t.code}</span>
                        <h2 class="text-sm md:text-base font-bold text-[#eab308] tracking-tight" id="${t.id}-panel-title">${t.name} 미시구조 지표군</h2>
                        <span id="${t.id}-expiry-badge" class="text-xs text-zinc-400 font-num bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">만기 로드중...</span>
                    </div>
                    <div id="${t.id}-regime-banner" class="w-full md:w-auto px-3 py-1 rounded border text-xs font-medium flex items-center justify-between gap-3 bg-zinc-900 border-zinc-800 text-zinc-400">
                        <span>감마 레짐 연산 중...</span>
                    </div>
                </div>

                <!-- 7대 핵심 지표 그리드 -->
                <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>Max Pain</span>
                            <span id="${t.id}-diff-maxpain" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold text-zinc-100 font-num" id="${t.id}-maxpain">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5">매도자 이익 극대화선</div>
                    </div>

                    <div class="metric-cell p-3 border-amber-500/20">
                        <div class="text-[11px] text-[#eab308] font-medium mb-1 flex items-center justify-between">
                            <span>Zero Γ (플립선)</span>
                            <span id="${t.id}-diff-zerogamma" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold text-pivot font-num" id="${t.id}-zerogamma">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5">완충 / 추세가속 분기점</div>
                    </div>

                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>Zero Δ (수렴선)</span>
                            <span id="${t.id}-diff-zerodelta" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold text-zinc-200 font-num" id="${t.id}-zerodelta">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5">순 델타 중립 균형가</div>
                    </div>

                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>Net Γ ($ GEX)</span>
                            <span id="${t.id}-diff-netgamma" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold font-num" id="${t.id}-netgamma">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5" id="${t.id}-netgamma-sub">1% 변동당 딜러 헤지</div>
                    </div>

                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>Net Δ (순 델타)</span>
                            <span id="${t.id}-diff-netdelta" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold font-num" id="${t.id}-netdelta">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5" id="${t.id}-netdelta-sub">환산 노출 규모</div>
                    </div>

                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>25D Skew</span>
                            <span id="${t.id}-diff-skew" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold font-num" id="${t.id}-skew">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5">25Δ Put - Call IV</div>
                    </div>

                    <div class="metric-cell p-3">
                        <div class="text-[11px] text-zinc-400 font-medium mb-1 flex items-center justify-between">
                            <span>PCR (OI)</span>
                            <span id="${t.id}-diff-pcr" class="text-[10px] font-num"></span>
                        </div>
                        <div class="text-lg font-bold text-zinc-100 font-num" id="${t.id}-pcr">--</div>
                        <div class="text-[10px] text-zinc-500 mt-0.5 font-num" id="${t.id}-pcr-sub">풋/콜 미결제 비율</div>
                    </div>
                </div>

                <!-- 2차 & 교차 그릭스 스트립 -->
                <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-2.5 pt-2.5 border-t border-zinc-800/70">
                    <div class="flex justify-between items-center px-3 py-2 rounded bg-zinc-950/60 border border-zinc-800/60">
                        <span class="text-xs text-zinc-400">Net Vega <span class="text-[10px] text-zinc-600">d$/dIV</span></span>
                        <div class="text-right">
                            <span class="text-xs font-semibold font-num text-zinc-200" id="${t.id}-netvega">--</span>
                            <span id="${t.id}-diff-netvega" class="text-[10px] font-num ml-1"></span>
                        </div>
                    </div>
                    <div class="flex justify-between items-center px-3 py-2 rounded bg-zinc-950/60 border border-zinc-800/60">
                        <span class="text-xs text-zinc-400">Net Theta <span class="text-[10px] text-zinc-600">d$/dt</span></span>
                        <div class="text-right">
                            <span class="text-xs font-semibold font-num text-zinc-200" id="${t.id}-nettheta">--</span>
                            <span id="${t.id}-diff-nettheta" class="text-[10px] font-num ml-1"></span>
                        </div>
                    </div>
                    <div class="flex justify-between items-center px-3 py-2 rounded bg-zinc-950/60 border border-zinc-800/60">
                        <span class="text-xs text-zinc-400">Net Vanna <span class="text-[10px] text-zinc-600">딜러 dΔ/dIV</span></span>
                        <div class="text-right">
                            <span class="text-xs font-semibold font-num text-zinc-200" id="${t.id}-netvanna">--</span>
                            <span id="${t.id}-diff-netvanna" class="text-[10px] font-num ml-1"></span>
                        </div>
                    </div>
                    <div class="flex justify-between items-center px-3 py-2 rounded bg-zinc-950/60 border border-zinc-800/60">
                        <span class="text-xs text-zinc-400">Net Charm <span class="text-[10px] text-zinc-600">딜러 dΔ/dt</span></span>
                        <div class="text-right">
                            <span class="text-xs font-semibold font-num text-zinc-200" id="${t.id}-netcharm">--</span>
                            <span id="${t.id}-diff-netcharm" class="text-[10px] font-num ml-1"></span>
                        </div>
                    </div>
                </div>
            </div>

            <!-- [하단 2열] 좌: 누적 OI 방어벽 Top 10 / 우: 실시간 체결량 & 플로우 Top 10 -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div class="panel p-4">
                    <div class="flex flex-wrap justify-between items-center pb-2.5 mb-3 border-b border-zinc-800/80 gap-2">
                        <h3 class="text-xs font-bold text-[#eab308] uppercase tracking-wider">Open Interest Walls (Top 10)</h3>
                        <div id="${t.id}-oi-lag-notice" class="text-[11px] text-zinc-500">
                            OCC 정산 누적 미결제약정 순 (단위: 계약)
                        </div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                            <div class="text-xs font-semibold text-zinc-300 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>C-Wall (상단 저항)</span>
                                <span class="text-[10px] text-zinc-500 font-normal oi-sub-col-label">OI / Vol</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead>
                                        <tr class="text-[10px] text-zinc-500 border-b border-zinc-800 uppercase">
                                            <th class="py-1.5 px-1.5 w-7">#</th>
                                            <th class="py-1.5 px-1.5">Strike</th>
                                            <th class="py-1.5 px-1.5 text-right oi-th-col3">OI</th>
                                            <th class="py-1.5 px-1.5 text-right oi-th-col4">Vol</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-cwalls" class="divide-y divide-zinc-800/40 font-num"></tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <div class="text-xs font-semibold text-zinc-300 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>P-Wall (하단 지지)</span>
                                <span class="text-[10px] text-zinc-500 font-normal oi-sub-col-label">OI / Vol</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead>
                                        <tr class="text-[10px] text-zinc-500 border-b border-zinc-800 uppercase">
                                            <th class="py-1.5 px-1.5 w-7">#</th>
                                            <th class="py-1.5 px-1.5">Strike</th>
                                            <th class="py-1.5 px-1.5 text-right oi-th-col3">OI</th>
                                            <th class="py-1.5 px-1.5 text-right oi-th-col4">Vol</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-pwalls" class="divide-y divide-zinc-800/40 font-num"></tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="panel p-4">
                    <div class="flex flex-wrap justify-between items-center pb-2.5 mb-3 border-b border-zinc-800/80 gap-2">
                        <h3 class="text-xs font-bold text-[#eab308] uppercase tracking-wider vol-panel-heading">Intraday Active Volume (Top 10)</h3>
                        <div class="text-[11px] text-zinc-500 vol-panel-subtitle">정규장 실체결 및 회전율 상위</div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                            <div class="text-xs font-semibold text-zinc-300 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span>Call 체결 상위</span>
                                <span class="text-[10px] text-zinc-500 font-normal vol-sub-col-label">Vol / OI / 회전율</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead>
                                        <tr class="text-[10px] text-zinc-500 border-b border-zinc-800 uppercase">
                                            <th class="py-1.5 px-1.5 w-7">#</th>
                                            <th class="py-1.5 px-1.5">Strike</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col3">Vol</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col4">OI</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col5">Turn</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-cvol" class="divide-y divide-zinc-800/40 font-num"></tbody>
                                </table>
                            </div>
                        </div>

                        <div>
                            <div class="text-xs font-semibold text-zinc-300 flex justify-between items-center mb-2 px-1">
                                <span class="flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>Put 체결 상위</span>
                                <span class="text-[10px] text-zinc-500 font-normal vol-sub-col-label">Vol / OI / 회전율</span>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead>
                                        <tr class="text-[10px] text-zinc-500 border-b border-zinc-800 uppercase">
                                            <th class="py-1.5 px-1.5 w-7">#</th>
                                            <th class="py-1.5 px-1.5">Strike</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col3">Vol</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col4">OI</th>
                                            <th class="py-1.5 px-1.5 text-right vol-th-col5">Turn</th>
                                        </tr>
                                    </thead>
                                    <tbody id="${t.id}-pvol" class="divide-y divide-zinc-800/40 font-num"></tbody>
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

        if (accentBar) accentBar.className = "w-1 h-4 bg-[#eab308] rounded-sm inline-block";
        if (titleSym) {
            titleSym.innerText = currentSymbol;
            titleSym.className = "font-num text-[#eab308]";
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

        if (accentBar) accentBar.className = `w-1 h-4 ${isEth ? 'bg-teal-400' : 'bg-amber-500'} rounded-sm inline-block`;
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

function renderReferenceFooter(section) {
    const titleEl = document.getElementById('ref-guide-subtitle');
    const bodyEl = document.getElementById('ref-guide-grid');
    if (!bodyEl) return;

    if (section === "us") {
        if (titleEl) titleEl.innerText = "BSM 배당·금리 보정 · 세션 시계 동기화 · 옵션 승수(×100주) · IBIT/ETHA 현물 환산";
        bodyEl.innerHTML = `
            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-[#eab308]/90 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    01. 정산 OI 및 장중 회전율 해석
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">C-Wall / P-Wall</strong>: OCC가 개장 전 정산한 누적 미결제약정(평일 17.5~24h, 월요일 개장 65.5h 경과) 상위 행사가입니다. 누적 재고가 두터운 당월·차월물에서 거시 지지·저항 신뢰도가 높습니다.</li>
                    <li><strong class="text-zinc-200 font-medium">IBIT · ETHA 크립토 ETF 연동</strong>: 워치리스트에서 IBIT·ETHA 선택 시 바이낸스 BTC·ETH 무기한 선물과 자동 연결되어 행사가별 내재 코인 환산 배수를 표시합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">회전율 (Vol / OI)</strong>: 100% 초과 행사가는 기존 청산만으로 설명되지 않는 당일 신규 포지션 유입 및 핵심 격전지를 의미합니다.</li>
                </ul>
            </div>

            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-[#eab308]/90 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    02. 핵심 감마·델타 변곡점
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">Zero Γ (감마 플립)</strong>: 딜러 순감마 노출($ GEX)이 0이 되는 분기점입니다. 상회 시 역추세 완충 헤징으로 변동성이 억제되며, 하회 시 추세 추종 헤징이 가세합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">딜러 부호 모델</strong>: 지수 ETF 및 IBIT·ETHA는 콜 매도·풋 헤지 구조인 표준 모델(Call +1 / Put -1)이 적합하며, 콜 매수 쏠림이 강한 개별주는 설정에서 대조할 수 있습니다.</li>
                    <li><strong class="text-zinc-200 font-medium">Net Δ (환산 주식수)</strong>: 전체 옵션 OI 델타 합계에 100주를 곱한 시장 순 델타 노출 규모입니다.</li>
                </ul>
            </div>

            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-[#eab308]/90 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    03. 세션 시계 및 2차 교차 그릭스
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">휴장 시 마감 고정</strong>: 야간·주말에는 옵션 IV가 직전 정규장 마감치로 고정되므로 잔존만기(T) 역시 직전 마감 시각으로 고정해 단기 세타·참 왜곡을 방지합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">Net Vanna (dΔ/dIV)</strong>: 내재변동성 1%p 변화당 딜러 델타 변화량입니다. 양수(+) 상태에서 이벤트 해소 후 IV 급락 시 기계적 환매수 압력을 유발합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">Net Charm (dΔ/dt)</strong>: 1거래일 경과에 따른 외가격 옵션 델타 소멸과 딜러 리밸런싱 추정 물량입니다.</li>
                </ul>
            </div>
        `;
    } else {
        const coin = section === "eth" ? "ETH" : "BTC";
        if (titleEl) titleEl.innerText = `Black-76 선도가 · Deribit t−8h OI + 8h 체결 브리지 · OKX·Bybit 실시간 OI 교차 검증`;
        bodyEl.innerHTML = `
            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-amber-400 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    01. 데리빗 8시간 지연 OI 및 16~17시 KST 동기화
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">8.0h 롤링 스냅샷</strong>: 데리빗 공개 OI는 대형 Block RFQ 선행매매 방지를 위해 8시간 전 상태를 반환하지만 미국 OCC(17.5~65.5h)보다 최신이며, 당월·분기물(T3·T4) 거시 벽 신뢰도는 85~95%를 유지합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">실시간 회전율 &amp; 8h 브리지</strong>: 지연 블록(<code class="text-zinc-300">volume_delayed</code>)을 제외한 <code class="text-zinc-300">volume_realtime</code>만으로 회전율을 산출하고 최근 8시간 순 테이커 매수·매도를 우측에 병기합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">16:00~17:00 KST 하드캡</strong>: 일일 정산(17:00 KST) 1시간 전에는 은닉되었던 모든 대형 Block RFQ가 일괄 공시되며 정산 직전 1시간 체결분은 지연 없이 즉시 공개됩니다.</li>
                </ul>
            </div>

            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-teal-300 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    02. 멀티베뉴(OKX·Bybit) 실시간 OI 교차 검증
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">${coin} 거래소 비대칭 보완</strong>: BTC는 데리빗(약 75%)이 코어이나 ETH는 OKX·Bybit·Binance가 약 44%를 분담합니다. 지연이 없는 OKX·Bybit 실시간 OI를 결합해 8시간 사각지대를 메웁니다.</li>
                    <li><strong class="text-zinc-200 font-medium">RED ZONE 급변 가드</strong>: 최근 8시간 내 현물이 ±4% 이상 급변한 경우 단기(0DTE·1DTE) 지연 OI 단독 판독을 피하고 우측 8h 실시간 테이커 체결 및 DVOL 기간구조를 우선합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">US 섹션 교차 비교</strong>: 상단 슬라이드에서 US Options의 <strong>${coin === 'ETH' ? 'ETHA' : 'IBIT'}</strong>를 선택하면 미국 기관 정규장 감마 벽과 역외 24/7 벽을 직접 대조할 수 있습니다.</li>
                </ul>
            </div>

            <div class="space-y-2">
                <div class="text-[11px] font-semibold text-[#eab308]/90 uppercase tracking-wider pb-1 border-b border-zinc-800/60">
                    03. Black-76 선도가 · 인버스 델타 · 급성 청산 경보
                </div>
                <ul class="space-y-1.5 text-zinc-400">
                    <li><strong class="text-zinc-200 font-medium">Black-76 &amp; 인버스 담보 보정</strong>: 만기별 데리빗 선물/합성 선도가(<code class="text-zinc-300">underlying_price</code>)와 365일 연속 시계를 적용하며, 코인 담보 인버스 옵션의 하방 비대칭 마진 델타(±K/F·N(±d2))를 반영합니다.</li>
                    <li><strong class="text-zinc-200 font-medium">25Δ 콜 스큐 역전</strong>: 25Δ 콜 IV가 풋 IV를 2%p 이상 상회하면 강세장 상방 콜 매수 쏠림(Call −1 스퀴즈 위험) 배지가 점등됩니다.</li>
                    <li><strong class="text-zinc-200 font-medium">급성 청산 연쇄 경보</strong>: 딜러 <code class="text-zinc-300">Net Γ &lt; 0</code> 상태에서 단기 <code class="text-zinc-300">7D IV &gt; 30D DVOL</code> 백워데이션이 겹치면 레짐 배너가 급성 청산 경보로 전환됩니다.</li>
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
        cadEl.className = "px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-900 text-[#eab308] border border-zinc-800";
    }

    const bridgeEl = document.getElementById('crypto-bridge-strip');
    if (bridgeEl && isCryptoSection()) {
        bridgeEl.innerHTML = `<div class="text-xs text-zinc-500 py-1 px-1">${symLabel} 멀티베뉴 OI 및 최근 8시간 실체결 플로우 브리지 집계 중...</div>`;
    }

    tiers.forEach((t, idx) => {
        const sumRow = document.getElementById(`sum-row-${t.id}`);
        if (sumRow) {
            sumRow.innerHTML = idx === 0
                ? `<td colspan="8" class="py-2 px-2 text-zinc-500 font-sans">${symLabel} 옵션 체인 수신 중...</td>`
                : "";
        }
        document.getElementById(`tab-sub-${t.id}`).innerText = "탐색중...";
        document.getElementById(`${t.id}-expiry-badge`).innerText = "만기 로드중...";

        const regBanner = document.getElementById(`${t.id}-regime-banner`);
        if (regBanner) {
            regBanner.className = "w-full md:w-auto px-3 py-1 rounded border text-xs font-medium flex items-center justify-between gap-3 bg-zinc-900 border-zinc-800 text-zinc-400";
            regBanner.innerHTML = "<span>감마 레짐 연산 중...</span>";
        }

        const lagEl = document.getElementById(`${t.id}-oi-lag-notice`);
        if (lagEl) {
            lagEl.innerHTML = isCryptoSection()
                ? `Deribit t−8h + OKX·Bybit 실시간 병합 대기중`
                : "OCC 정산 누적 미결제약정 순 (단위: 계약)";
        }

        ['maxpain','zerogamma','zerodelta','netgamma','netdelta','skew','pcr','netvega','nettheta','netvanna','netcharm'].forEach(k => {
            const el = document.getElementById(`${t.id}-${k}`);
            if (el) el.innerText = "--";
        });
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
            btn.classList.remove('opacity-75');
            if (sumRow) sumRow.classList.add('bg-zinc-800/35');
        } else {
            pane.classList.add('hidden');
            btn.classList.remove('tier-tab-active');
            btn.classList.add('opacity-75');
            if (sumRow) sumRow.classList.remove('bg-zinc-800/35');
        }
    });
}

function toggleConfigBar() {
    document.getElementById('config-bar').classList.toggle('hidden');
}

function setFeedStatus(state, text) {
    const el = document.getElementById('feed-status');
    if (!el) return;
    if (state === 'ok') {
        el.className = "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-900 text-zinc-200 border border-zinc-700";
        el.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5"></span>${text}`;
    } else if (state === 'loading') {
        el.className = "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-900 text-zinc-300 border border-zinc-800";
        el.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse mr-1.5"></span>${text}`;
    } else {
        el.className = "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-rose-950/40 text-rose-400 border border-rose-800/60";
        el.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-rose-500 mr-1.5"></span>${text}`;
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
        banner.innerHTML = `<span class="text-zinc-200 font-medium">[${labelSym} ${snap.timeStr} 기준 고정 · ${pStr}]</span> <span class="text-zinc-500">만기별 실시간 증감량(Δ) 추적 중</span>`;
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
        el.className = "text-[10px] font-num text-zinc-600";
        return;
    }
    el.innerText = "Δ " + formatter(diffVal);
    if (colorLogic === 'skew') {
        el.className = `text-[10px] font-num font-medium ${diffVal > 0 ? 'text-neg' : 'text-pos'}`;
    } else {
        el.className = `text-[10px] font-num font-medium ${diffVal > 0 ? 'text-pos' : 'text-neg'}`;
    }
}
