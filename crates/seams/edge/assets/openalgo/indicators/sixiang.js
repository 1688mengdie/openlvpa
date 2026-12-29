const SZ = 0, DL = 1;
const OF_INTERVALS = new Set(['1m', '2m', '3m', '5m', '10m', '15m', '20m', '30m', '1h', '2h', '3h', '4h', '1d']);
const HIS_INTERVALS = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d']);
const NAMES = [
  'D1 上涨初期·空头止盈', 'D2 上涨中期·空损增加', 'D3 上涨后期·新多入场', 'D4 上涨末期·极度乐观',
  'K1 下跌初期·多盈转空', 'K2 下跌中期·多损增加', 'K3 下跌后期·新空入场', 'K4 下跌末期·极度悲观',
];
const RAW_STICKS = [
  [0, 'le', 0, 1, '#00FFFF', 1], [0, 'lt', 0, 2, '#FF00FF', 0], [0, 'eq', 0, 2, '#FF00FF', 1],
  [1, 'lt', 0, 1, '#FF0000', 1], [1, 'lt', 1, 3, '#FF00FF', 0], [1, 'eq', 0, 1, '#FF0000', 0], [1, 'eq', 1, 3, '#FF00FF', 1],
  [2, 'le', 0, 1, '#FF0000', 0], [2, 'lt', 0, 2, '#00FF00', 1], [2, 'eq', 0, 2, '#00FF00', 0],
  [3, 'le', 0, 1, '#FF0000', 0], [3, 'le', 1, 3, '#FF00FF', 1],
  [4, 'lt', 0, 1, '#00FFFF', 0], [4, 'le', 0, 2, '#FF00FF', 1], [4, 'eq', 0, 1, '#00FFFF', 1],
  [5, 'lt', 2, 3, '#00FFFF', 0], [5, 'lt', 0, 2, '#00FF00', 1], [5, 'eq', 2, 3, '#00FFFF', 1], [5, 'eq', 0, 2, '#00FF00', 0],
  [6, 'lt', 0, 1, '#FF0000', 1], [6, 'le', 0, 2, '#00FF00', 0], [6, 'eq', 0, 1, '#FF0000', 0],
  [7, 'le', 0, 2, '#00FF00', 0], [7, 'le', 2, 3, '#00FFFF', 1],
];
const STICKS = Array.from({ length: 8 }, () => []);
for (const [q, dl, a, b, color, flag] of RAW_STICKS) {
  const on = dl === 'le' ? DL <= 1 : dl === 'lt' ? DL < 1 : DL === 1;
  if (on) STICKS[q].push([a, b, color, flag]);
}
const segVal = (code, JD, JK) => (code === 1 ? JD : code === 2 ? -JK : code === 3 ? JD - JK : 0);
const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt = (v) => (v === null ? '—' : String(Number(v.toFixed(4))));
const ofInterval = (iv) => {
  const s = String(iv ?? '').trim().toLowerCase();
  if (OF_INTERVALS.has(s)) return s;
  if (s === '60' || s === '60m') return '1h';
  if (s === 'd' || s === 'day') return '1d';
  return '1m';
};

export default function ({ registerIndicator }) {
  registerIndicator({
    id: 'taiji-sixiang',
    name: '四象 Taiji Sixiang',
    category: 'Custom',
    placement: 'pane',
    inputs: [{ key: 'symbol', type: 'text', label: '标的覆盖（留空用图表标的）', default: '' }],
    plots: [
      { key: 'JD', type: 'line', title: '净多 JD', style: { color: '#FF5252', lineWidth: 1, base: 0 } },
      { key: 'JK', type: 'line', title: '净空 JK', style: { color: '#40C4FF', lineWidth: 1, base: 0 } },
    ],

    attach(ctx) {
      const store = ctx.store;
      store.sxOi = store.sxOi || new Map();
      store.sxDelta = store.sxDelta || new Map();
      const ac = new AbortController();
      let stopped = false;
      const getJson = async (url, opts = {}) => {
        const res = await fetch(url, { credentials: 'same-origin', signal: ac.signal, ...opts });
        return res.ok ? res.json() : null;
      };
      const contextOf = () => {
        const st = ctx.settings() || {};
        const dc = ctx.dataContext?.() || {};
        const symbol = String(st.symbol ?? '').trim() || String(dc.symbol || ctx.symbol?.() || '').trim();
        const exchange = String(dc.exchange || '').trim() || (symbol ? inferExchange(symbol) : '');
        const interval = ofInterval(ctx.interval?.() || dc.interval);
        const bars = ctx.bars() || [];
        const first = bars.length ? Number(bars[0].time) : Math.floor(Date.now() / 1000) - 86400;
        const last = bars.length ? Number(bars[bars.length - 1].time) : Math.floor(Date.now() / 1000);
        return { symbol, exchange, interval, startSec: Math.floor(first - 3600), endSec: Math.ceil(last + 3600) };
      };
      const inferExchange = (symbol) => {
        const s = symbol.toUpperCase();
        if (/(USDT|USDC|BTC|ETH|PERP)$/.test(s)) return 'CRYPTO';
        return '';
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
          const sec = ms / 1000;
          next.set(sec, {
            volume: numOrNull(b.volume),
            delta: numOrNull(b.delta),
          });
        }
        store.sxDelta = next;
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
        const next = new Map(store.sxOi);
        for (const r of body.data) {
          let sec = Number(r?.timestamp);
          if (sec > 1e11) sec = sec / 1000;
          const oi = numOrNull(r?.oi);
          if (Number.isFinite(sec) && oi !== null && oi !== 0) next.set(sec, oi);
        }
        store.sxOi = next;
      };
      const refresh = async () => {
        try {
          const c = contextOf();
          await Promise.allSettled([fetchDelta(c), fetchOi(c)]);
          if (!stopped) ctx.requestRecompute();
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

    calc(bars, _settings, store) {
      const n = bars.length;
      const keys = ['JD', 'JK', 'OPI', 'VOL', 'N', 'BO', 'SO', 'SC', 'BC', 'Q'];
      const out = Object.fromEntries(keys.map((k) => [k, new Array(n).fill(null)]));
      const ois = new Array(n).fill(null);
      const oiMap = store?.sxOi;
      const dMap = store?.sxDelta;
      for (let i = 0; i < n; i++) {
        const barOi = numOrNull(bars[i]?.oi);
        const extOi = oiMap ? numOrNull(oiMap.get(bars[i].time)) : null;
        const oi = barOi !== null && barOi !== 0 ? barOi : extOi !== null && extOi !== 0 ? extOi : null;
        ois[i] = oi;
        out.OPI[i] = oi;
      }
      for (let i = 0; i < n; i++) {
        const b = bars[i];
        const V = numOrNull(b?.volume);
        const OPI = ois[i];
        const P = i > 0 && OPI !== null && ois[i - 1] !== null ? OPI - ois[i - 1] : null;
        const de = dMap ? dMap.get(b.time) : null;
        const N = numOrNull(de?.delta);
        out.OPI[i] = OPI;
        out.VOL[i] = V;
        out.N[i] = N;
        if (P !== null && N !== null) {
          const JD = P + N, JK = P - N;
          out.JD[i] = JD;
          out.JK[i] = JK;
          if (V !== null) {
            out.BO[i] = (V + P + N) / 2;
            out.SO[i] = (V + P - N) / 2;
            out.SC[i] = (V - P - N) / 2;
            out.BC[i] = (V - P + N) / 2;
          }
          let q = null;
          if (N > 0 && P < 0 && N < -P) q = 1;
          else if (N > 0 && P < 0 && N > -P) q = 2;
          else if (P > N && N > 0) q = 3;
          else if (N > P && P > 0) q = 4;
          else if (N < 0 && P < N) q = 5;
          else if (P < 0 && N < P) q = 6;
          else if (P > 0 && N < 0 && P > -N) q = 7;
          else if (P > 0 && N < 0 && P < -N) q = 8;
          out.Q[i] = q;
        }
      }
      return out;
    },

    draws({ bars, values }) {
      const out = [];
      const n = bars.length;
      const Q = values.Q || [];
      for (let i = 0; i < n; i++) {
        const q = Q[i];
        if (!Number.isInteger(q) || q < 1 || q > 8) continue;
        const JD = values.JD[i], JK = values.JK[i], t = bars[i]?.time;
        if (!Number.isFinite(JD) || !Number.isFinite(JK) || !Number.isFinite(t)) continue;
        const step = i > 0 ? t - bars[i - 1].time : n > 1 ? bars[1].time - t : 60;
        const half = Math.max(Math.abs(step) * 0.38, 1);
        const t1 = t - half, t2 = t + half;
        for (const [a, b, color, flag] of STICKS[q - 1]) {
          out.push({
            kind: 'box',
            from: { time: t1, price: segVal(a, JD, JK) },
            to: { time: t2, price: segVal(b, JD, JK) },
            fillColor: color,
            color,
            lineWidth: 1,
            opacity: flag === 1 ? 0.85 : 0.35,
          });
        }
      }
      return out;
    },

    table({ bars, values }) {
      if (!bars.length) return null;
      const i = bars.length - 1;
      const q = values.Q[i];
      const nVal = values.N[i];
      const state = nVal === null
        ? '无主动买卖量数据'
        : Number.isInteger(q) ? NAMES[q - 1] : '非八象限区间';
      return {
        rows: [
          [{ text: '四象读数', bold: true }, { text: bars[i].time ? new Date(bars[i].time * 1000).toISOString().slice(5, 16).replace('T', ' ') : '—' }],
          [{ text: '净多 JD' }, { text: fmt(values.JD[i]) }],
          [{ text: '净空 JK' }, { text: fmt(values.JK[i]) }],
          [{ text: '持仓 OPI' }, { text: values.OPI[i] === null ? '—（无真实持仓）' : fmt(values.OPI[i]) }],
          [{ text: '成交 VOL' }, { text: fmt(values.VOL[i]) }],
          [{ text: '量差 N' }, { text: nVal === null ? '无主动买卖量数据' : fmt(nVal) }],
          [{ text: '象限状态' }, { text: state, bgColor: Number.isInteger(q) ? '#2a3441' : undefined }],
        ],
        options: { position: 'top-right', cellWidth: [76, 150], cellHeight: 20, fontSize: 11 },
      };
    },
  });
}
