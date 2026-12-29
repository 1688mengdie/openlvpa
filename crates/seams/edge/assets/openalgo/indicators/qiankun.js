const T = 1;
const EMPTY_SOLID = 0, EMPTY_HOLLOW = 1;
const QUADRANTS = [
  { color: '#FF0000', metric: 'JD', test: (p, n) => n > 0 && p > 0 && n > p },
  { color: '#FF8080', metric: 'JD', test: (p, n) => n > 0 && p > n },
  { color: '#FF00FF', metric: 'JD', test: (p, n) => n > 0 && p < 0 && n > -p },
  { color: '#FFFF00', metric: 'JD', test: (p, n) => n > 0 && p < 0 && n < -p },
  { color: '#00FF00', metric: 'JK', test: (p, n) => p > 0 && n < 0 && p < -n },
  { color: '#0080FF', metric: 'JK', test: (p, n) => p > 0 && n < 0 && p > -n },
  { color: '#80FFFF', metric: 'JK', test: (p, n) => p < 0 && n < p },
  { color: '#FFFFFF', metric: 'JK', test: (p, n) => n < 0 && p < n },
];
const STATES = [{ color: '#FFFFFF', empty: EMPTY_HOLLOW }];
for (const q of QUADRANTS) {
  STATES.push({ color: q.color, empty: EMPTY_SOLID }, { color: q.color, empty: EMPTY_HOLLOW });
}
const OF_INTERVALS = new Set(['1m', '2m', '3m', '5m', '10m', '15m', '20m', '30m', '1h', '2h', '3h', '4h', '1d']);
const HIS_INTERVALS = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d']);
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ofInterval = (iv) => {
  const s = String(iv ?? '').trim().toLowerCase();
  if (OF_INTERVALS.has(s)) return s;
  if (s === '60' || s === '60m') return '1h';
  if (s === 'd' || s === 'day') return '1d';
  return '1m';
};

export default function ({ registerIndicator }) {
  registerIndicator({
    id: 'taiji-qiankun',
    name: '乾坤 Taiji Qiankun',
    category: 'Custom',
    placement: 'onchart',
    inputs: [
      { key: 'symbol', type: 'text', label: '标的覆盖（留空用图表标的）', default: '' },
      { key: 'bg', type: 'color', label: '空心底色（与图表背景一致）', default: '#0d0e12' },
    ],
    plots: [
      { key: 'qkState', type: 'line', title: '乾坤状态', style: { visible: false } },
    ],

    attach(ctx) {
      const store = ctx.store;
      store.qkOi = store.qkOi || new Map();
      store.qkDelta = store.qkDelta || new Map();
      const ac = new AbortController();
      let stopped = false;
      const getJson = async (url, opts = {}) => {
        const res = await fetch(url, { credentials: 'same-origin', signal: ac.signal, ...opts });
        return res.ok ? res.json() : null;
      };
      const inferExchange = (symbol) => {
        const s = symbol.toUpperCase();
        if (/(USDT|USDC|BTC|ETH|PERP)$/.test(s)) return 'CRYPTO';
        return '';
      };
      const contextOf = () => {
        const st = ctx.settings?.() || {};
        const dc = ctx.dataContext?.() || {};
        const symbol = String(st.symbol ?? '').trim() || String(dc.symbol || ctx.symbol?.() || '').trim();
        const exchange = String(dc.exchange || '').trim() || (symbol ? inferExchange(symbol) : '');
        const interval = ofInterval(ctx.interval?.() || dc.interval);
        const bars = ctx.bars?.() || [];
        const first = bars.length ? Number(bars[0].time) : Math.floor(Date.now() / 1000) - 86400;
        const last = bars.length ? Number(bars[bars.length - 1].time) : Math.floor(Date.now() / 1000);
        return { symbol, exchange, interval, startSec: Math.floor(first - 3600), endSec: Math.ceil(last + 3600) };
      };
      const fetchDelta = async (c) => {
        if (!c.symbol) return;
        const qs = new URLSearchParams({
          symbol: c.symbol, interval: c.interval,
          start: String(c.startSec), end: String(c.endSec), limit: '5000',
        });
        if (ctx.dataContext?.()?.exchange) qs.set('exchange', String(ctx.dataContext().exchange));
        const body = await getJson(`/lvpa-data/orderflow?${qs.toString()}`);
        if (stopped || body?.status !== 'success' || !Array.isArray(body.bars)) return;
        const next = new Map();
        for (const b of body.bars) {
          const ms = Number(b?.ts);
          if (!Number.isFinite(ms)) continue;
          next.set(ms / 1000, { delta: numOrNull(b.delta) });
        }
        store.qkDelta = next;
      };
      const fetchOi = async (c) => {
        if (!c.symbol || !c.exchange) return;
        const hisIv = HIS_INTERVALS.has(c.interval) ? c.interval : '1m';
        const qs = new URLSearchParams({
          symbol: c.symbol, exchange: c.exchange, interval: hisIv,
          start: String(c.startSec), end: String(c.endSec),
        });
        const body = await getJson(`/lvpa-data/oi?${qs.toString()}`);
        if (stopped || body?.status !== 'success' || !Array.isArray(body?.data)) return;
        const next = new Map(store.qkOi);
        for (const r of body.data) {
          let sec = Number(r?.timestamp);
          if (sec > 1e11) sec = sec / 1000;
          const oi = numOrNull(r?.oi);
          if (Number.isFinite(sec) && oi !== null && oi !== 0) next.set(sec, oi);
        }
        store.qkOi = next;
      };
      const refresh = async () => {
        try {
          const c = contextOf();
          await Promise.allSettled([fetchDelta(c), fetchOi(c)]);
          if (!stopped) ctx.requestRecompute?.();
        } catch {}
      };
      refresh();
      const timer = setInterval(refresh, 30000);
      return () => {
        stopped = true;
        clearInterval(timer);
        ac.abort();
      };
    },

    calc(bars, _settings, store, _ctx) {
      const n = bars.length;
      const ois = new Array(n).fill(null);
      const P = new Array(n).fill(null), N = new Array(n).fill(null);
      const JD = new Array(n).fill(null), JK = new Array(n).fill(null);
      const qkState = new Array(n).fill(null);
      const oiMap = store?.qkOi, dMap = store?.qkDelta;
      for (let i = 0; i < n; i++) {
        const barOi = numOrNull(bars[i]?.oi);
        const extOi = oiMap ? numOrNull(oiMap.get(bars[i]?.time)) : null;
        ois[i] = barOi !== null && barOi !== 0 ? barOi : extOi !== null && extOi !== 0 ? extOi : null;
      }
      for (let i = 0; i < n; i++) {
        const b = bars[i] || {};
        const O = numOrNull(b.open), C = numOrNull(b.close);
        if (i >= T && ois[i] !== null && ois[i - T] !== null) P[i] = ois[i] - ois[i - T];
        const de = dMap ? dMap.get(b.time) : null;
        N[i] = numOrNull(de?.delta ?? de);
        if (P[i] !== null && N[i] !== null) {
          JD[i] = P[i] + N[i];
          JK[i] = P[i] - N[i];
        }
        let code = null;
        const flat = (O !== null && C !== null && C === O)
          || (i >= T && C !== null && numOrNull(bars[i - T]?.close) !== null && C === numOrNull(bars[i - T]?.close));
        if (flat) code = 0;
        if (P[i] !== null && N[i] !== null) {
          for (let k = 0; k < QUADRANTS.length; k++) {
            const q = QUADRANTS[k];
            if (!q.test(P[i], N[i])) continue;
            const val = q.metric === 'JD' ? JD[i] : JK[i];
            const prevVal = i > 0 ? (q.metric === 'JD' ? JD[i - 1] : JK[i - 1]) : null;
            if (val !== null && prevVal !== null) code = 1 + 2 * k + (val > prevVal ? 0 : 1);
            break;
          }
        }
        qkState[i] = code;
      }
      return { qkState };
    },

    barColors({ bars, values }) {
      const s = values?.qkState || [];
      return bars.map((_, i) => STATES[s[i]]?.color ?? null);
    },

    draws({ bars, values, settings }) {
      const out = [];
      const s = values?.qkState || [];
      const bg = settings?.bg || '#0d0e12';
      for (let i = 0; i < bars.length; i++) {
        const st = STATES[s[i]];
        const b = bars[i] || {};
        const O = numOrNull(b.open), C = numOrNull(b.close);
        const H = numOrNull(b.high), L = numOrNull(b.low);
        const t = numOrNull(b.time);
        if (!st || O === null || C === null || H === null || L === null || t === null) continue;
        const step = Math.abs(i > 0 ? t - bars[i - 1].time : i + 1 < bars.length ? bars[i + 1].time - t : 60) || 60;
        const half = Math.max(step * 0.42, 1e-6);
        out.push({
          kind: 'line', from: { time: t, price: H }, to: { time: t, price: L },
          color: st.color, lineWidth: 1,
        });
        const hollow = st.empty === EMPTY_HOLLOW;
        out.push({
          kind: 'box',
          from: { time: t - half, price: O }, to: { time: t + half, price: C },
          color: st.color, fillColor: hollow ? bg : st.color, opacity: 1, lineWidth: 1,
        });
      }
      return out;
    },
  });
}
