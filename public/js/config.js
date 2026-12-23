// ================= 섹션 구분, 상수, 휴장일 캘린더 및 기본 매핑 =================
const MARKET_SECTIONS = ["us", "btc", "eth"];
const ACTIVE_SECTION_STORAGE_KEY = "opt_active_market_section_v1";

const CONTRACT_MULTIPLIER = 100;
const POLL_INTERVAL_MS = 300000; // 미국 옵션 5분 주기
const CRYPTO_POLL_INTERVAL_MS = 60000; // 크립토 옵션 체인 1분 주기 (WS는 실시간)
const CRYPTO_8H_MS = 8 * 3600 * 1000;

const WATCHLIST_STORAGE_KEY = "us_opt_quick_watchlist_v1";
const DIFF_KEYS = [
    'maxpain','zerogamma','zerodelta','netgamma','netdelta','skew','pcr',
    'tieriv','bf25','netvega','nettheta','netvanna','netcharm','netvomma'
];
const VOL_HISTORY_TTL_MS = 30 * 60 * 1000; // 52주 IV/HV/RV 히스토리 캐시 유효시간 (30분)

const US_MARKET_HOLIDAYS = new Set([
    "2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25",
    "2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
    "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31",
    "2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24"
]);

const TICKER_TYPO_MAP = {
    "APPL": "AAPL", "TESLA": "TSLA", "GOOGLE": "GOOGL", "NVIDIA": "NVDA", "BRK.B": "BRKB"
};
const CBOE_INDEX_SET = new Set(["SPX", "NDX", "VIX", "RUT", "DJX", "XSP"]);

// 미국 상장 현물 크립토 ETF -> 기초자산 무기한 선물 매핑 (Track A 연동)
const ETF_CRYPTO_UNDERLYING_MAP = {
    "IBIT": "BTC",
    "FBTC": "BTC",
    "BITB": "BTC",
    "ARKB": "BTC",
    "ETHA": "ETH",
    "FETH": "ETH"
};

const DEFAULT_DIV_MAP = {
    "QQQ": 0.0045, "SPY": 0.0120, "DIA": 0.0150, "IWM": 0.0110, "SPX": 0.0125, "NDX": 0.0055,
    "NVDA": 0.0003, "AAPL": 0.0044, "MSFT": 0.0072, "AMZN": 0.0000, "GOOGL": 0.0045,
    "META": 0.0033, "TSLA": 0.0000, "AVGO": 0.0115, "AMD": 0.0000, "ADBE": 0.0000,
    "NFLX": 0.0000, "COST": 0.0052, "COIN": 0.0000, "MSTR": 0.0000, "IBIT": 0.0000, "ETHA": 0.0000
};

const DERIBIT_MONTH_MAP = {
    JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
    JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12
};

const tiers = [
    { id: "0dte", name: "최근접 단기물", code: "T1" },
    { id: "1dte", name: "차근접 단기물", code: "T2" },
    { id: "monthly", name: "당월물 (Monthly OpEx)", code: "T3" },
    { id: "nextmonth", name: "차월물 (Next Monthly)", code: "T4" }
];

// ================= 워치리스트 및 초기 상태 로드 =================
function loadInitialSection() {
    try {
        const saved = localStorage.getItem(ACTIVE_SECTION_STORAGE_KEY);
        if (MARKET_SECTIONS.includes(saved)) return saved;
    } catch (e) {}
    return "us";
}

function loadWatchlist() {
    try {
        const saved = JSON.parse(localStorage.getItem(WATCHLIST_STORAGE_KEY));
        if (Array.isArray(saved) && saved.length > 0 && saved[0].sym) return saved;
    } catch (e) {}
    return [
        { sym: "QQQ", q: 0.0045 },
        { sym: "NVDA", q: 0.0003 },
        { sym: "IBIT", q: 0.0000 },
        { sym: "ETHA", q: 0.0000 },
        { sym: "ADBE", q: 0.0000 }
    ];
}

function loadInitialProxy() {
    const saved = localStorage.getItem("us_opt_custom_proxy");
    if (saved && saved.includes("127.0.0.1") && location.hostname !== "127.0.0.1" && location.hostname !== "localhost" && location.protocol !== "file:") {
        return "/proxy?url=";
    }
    return saved || "/proxy?url=";
}

let activeMarketSection = loadInitialSection(); // 'us' | 'btc' | 'eth'
let quickWatchlist = loadWatchlist();
let currentSymbol = quickWatchlist[0].sym;
let currentActiveTab = "0dte";

// US Options 파라미터
let riskFreeRate = 0.0432;
let dividendYield = quickWatchlist[0].q ?? 0.0045;
let priceRefMode = "cboe";
let clockMode = "session";
let dealerMode = "index";
let customProxy = loadInitialProxy();
let csvExportScope = localStorage.getItem("us_opt_csv_scope") || "all";

// Crypto 24/7 파라미터 (BTC · ETH 공통 제어)
let cryptoChainScope = localStorage.getItem("crypto_opt_chain_scope") || "all"; // 'all' | 'inverse' | 'usdc'
let cryptoVenueMode = localStorage.getItem("crypto_opt_venue_mode") || "multi"; // 'multi' | 'deribit'
let cryptoDealerMode = localStorage.getItem("crypto_opt_dealer_mode") || "auto"; // 'auto' | 'standard' | 'squeeze'
let cryptoInverseDeltaAdj = (localStorage.getItem("crypto_opt_inv_delta") ?? "true") !== "false";

// US 런타임 상태
let cboeSpotPrice = 0;
let perpPrice = 0;
let perpFundingRate = null;
let perpPairSymbol = "";
let currentAtmIv30 = 0;
let currentAtmIv9d = 0;
let rawCboeChain = null;
let latestMetrics = {};
let latestTierSummaries = {};
let latestExportState = null;

// US 변동성 히스토리 / 실현변동성(RV) / VIX 벤치마크 캐시
const usVolHistoryCache = {}; // sym -> { rv10d, rv30d, parkinsonRv30d, hv52wRank, hv52wPct, hv52wLow, hv52wHigh, sampleDays, fetchedAt }
const usVixBenchmarkCache = { spot: 0, ivr52w: null, ivp52w: null, low52w: 0, high52w: 0, sampleDays: 0, fetchedAt: 0 };

// Crypto (BTC · ETH) 런타임 캐시 및 상태
function createInitialCryptoCoinState(coin) {
    return {
        coin,
        indexSpot: 0,
        spot8hAgo: 0,
        dvol30: 0,
        atmIv7d: 0,
        atmIv30Fallback: 0,
        dvolHistory365: [],
        ivr52w: null,
        ivp52w: null,
        dvol52wLow: 0,
        dvol52wHigh: 0,
        rv7d: null,
        rv30d: null,
        parkinsonRv30d: null,
        volHistoryFetchedAt: 0,
        deribitInverseRaw: null,
        deribitUsdcRaw: null,
        okxOiMap: {},           // `${expStr}_${strike}_${C|P}` -> coin OI (실시간)
        bybitOiMap: {},         // `${expStr}_${strike}_${C|P}` -> coin OI (실시간)
        okxBaselineTotal: null, // 세션 최초 로드 시점 총 OI (실시간 Δ 추적용)
        bybitBaselineTotal: null,
        venueStatus: { deribit: false, okx: false, bybit: false },
        venueRoute: "Direct",
        trades8hMap: new Map(), // trade_id -> trade record (최근 8시간 롤링 버퍼)
        metrics: {},
        tierSummaries: {},
        exportState: null,
        lastUpdatedStr: "--:--:--"
    };
}

const cryptoState = {
    BTC: createInitialCryptoCoinState("BTC"),
    ETH: createInitialCryptoCoinState("ETH")
};

let binanceWs = null;
let binanceRestTimer = null;
let cboePollTimer = null;
let cryptoPollTimer = null;
let countdownTimer = null;
let nextPollAt = 0;
let preferredProxyIdx = 0;

let deribitWs = null;
let deribitWsCoin = null;
let deribitWsReconnectTimer = null;
let cryptoTradeRedrawTimer = null;

function isCryptoSection() {
    return activeMarketSection === "btc" || activeMarketSection === "eth";
}

function getActiveCryptoCoin() {
    return activeMarketSection === "eth" ? "ETH" : "BTC";
}

// ================= 포맷터 유틸리티 =================
const fmtPrice = (val) => {
    if (val === null || val === undefined || isNaN(val)) return "--";
    return "$" + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const fmtCryptoPrice = (val, coin = "BTC") => {
    if (val === null || val === undefined || isNaN(val) || val <= 0) return "--";
    const digits = (coin === "BTC" && val >= 10000) ? 1 : 2;
    return "$" + val.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const fmtStrike = (val) => {
    if (!val && val !== 0) return "--";
    const isInt = Math.abs(val - Math.round(val)) < 1e-4;
    return "$" + val.toLocaleString('en-US', { minimumFractionDigits: isInt ? 0 : 2, maximumFractionDigits: 2 });
};

const fmtLarge = (val) => {
    if (!val || isNaN(val) || Math.abs(val) < 1e-6) return "0";
    let sign = val > 0 ? "+" : "";
    let abs = Math.abs(val);
    if (abs >= 1e9) return sign + (val / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + (val / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return sign + (val / 1e3).toFixed(1) + "K";
    return sign + val.toFixed(1);
};

const fmtLargeUSD = (val) => {
    if (!val || isNaN(val) || Math.abs(val) < 1e-6) return "$0";
    let sign = val > 0 ? "+$" : "-$";
    let abs = Math.abs(val);
    if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return sign + (abs / 1e3).toFixed(1) + "K";
    return sign + abs.toFixed(0);
};

const fmtNum = (val) => {
    if (!val || val <= 0) return "0";
    if (val >= 1e6) return (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return (val / 1e3).toFixed(1) + "K";
    return Math.round(val).toLocaleString('en-US');
};

const fmtCoinAmt = (val) => {
    if (!val || isNaN(val) || val <= 0) return "0";
    if (val >= 1e6) return (val / 1e6).toFixed(2) + "M";
    if (val >= 1e4) return (val / 1e3).toFixed(1) + "K";
    if (val >= 100) return Math.round(val).toLocaleString('en-US');
    if (val >= 1) return val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return val.toFixed(2);
};

const fmtSignedCoin = (val) => {
    if (!val || isNaN(val) || Math.abs(val) < 1e-4) return "0";
    const sign = val > 0 ? "+" : "-";
    return sign + fmtCoinAmt(Math.abs(val));
};
