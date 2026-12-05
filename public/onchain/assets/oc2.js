/* BTC · ETH · SOL On-Chain Daily: scorecard, holder groups, positioning, macro */
(function () {
  const { fmt, parseDate, color, rowsOf, settle, empty, col, lineChart, chart, liveMarker, axUsd, compact } = window.oc;
  const extra = (i, fb) => dash.colors[i] || fb;
  const C_STH = extra(3, 'var(--color-warn)');
  const C_LTH = extra(4, 'var(--color-ok)');
  const usdAx = (v) => '$' + (v >= 1e3 ? compact(v) : d3.format('~g')(v));
  const byAsset = (a) => rowsOf('derivs_daily').rows.filter((r) => r.asset === a);
  const leanTxt = (l) => (l > 0 ? '+' + l : l < 0 ? '−' + Math.abs(l) : '0');

  // ---------- scorecard ----------
  dash.draw('alerts_list', (el) => {
    const d = dash.data('signals');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    if (d.status !== 'ok') { const li = document.createElement('li'); li.textContent = 'Signals didn’t load.'; el.appendChild(li); return; }
    let n = 0;
    d.data.forEach((r, i) => {
      if (!r.alert) return;
      n += 1;
      const li = document.createElement('li');
      li.className = 'oc-alert';
      const t = document.createElement('span');
      t.textContent = r.alert_text || r.signal;
      t.dataset.source = 'signals'; t.dataset.field = 'alert_text'; t.dataset.row = String(i);
      li.appendChild(t);
      el.appendChild(li);
    });
    const mm = dash.data('market_map');
    const m0 = mm.status === 'ok' && Array.isArray(mm.data) ? mm.data[0] : null;
    if (m0 && m0.alert && m0.alert_text) {
      n += 1;
      const li = document.createElement('li');
      li.className = 'oc-alert';
      const t = document.createElement('span');
      t.textContent = m0.alert_text;
      t.dataset.source = 'market_map'; t.dataset.field = 'alert_text'; t.dataset.row = '0';
      li.appendChild(t);
      el.prepend(li);
    }
    if (!n) { const li = document.createElement('li'); li.className = 'oc-noalert'; li.textContent = 'No signal is at an extreme today.'; el.appendChild(li); }
  });

  dash.draw('signals_body', (el) => {
    const d = dash.data('signals');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 4; td.textContent = 'Signals didn’t load.'; return; }
    let group = null;
    d.data.forEach((r) => {
      if (r.id === 'composite') return;
      if (r.group !== group) {
        group = r.group;
        const gr = el.insertRow(); gr.className = 'oc-sig-group';
        const gc = document.createElement('th'); gc.colSpan = 4; gc.scope = 'colgroup'; gc.textContent = group; gr.appendChild(gc);
      }
      const tr = el.insertRow();
      tr.dataset.key = r.id;
      const th = document.createElement('th'); th.scope = 'row';
      const nm = document.createElement('div'); nm.textContent = r.signal; th.appendChild(nm);
      const ru = document.createElement('div'); ru.className = 'oc-rule'; ru.textContent = r.rule; th.appendChild(ru);
      tr.appendChild(th);
      const v = tr.insertCell(); v.textContent = r.value == null ? '–' : (fmt[r.fmt] || fmt.dec1)(+r.value);
      const rd = tr.insertCell(); rd.textContent = r.reading;
      const ln = tr.insertCell();
      const chip = document.createElement('span');
      chip.className = 'oc-lean ' + (r.lean > 0 ? 'oc-lean-pos' : r.lean < 0 ? 'oc-lean-neg' : 'oc-lean-zero');
      chip.textContent = leanTxt(r.lean);
      ln.appendChild(chip);
    });
  });

  // ---------- Bitcoin holder groups ----------
  chart('cohort_chart', (el) => {
    if (!settle(el, 'cohorts_btc', 'snapshot')) return;
    const rows = rowsOf('cohorts_btc').rows;
    lineChart(el, {
      height: 260, log: true, yFmt: axUsd, tipFmt: fmt.price,
      aria: 'Bitcoin price against the average cost basis of all holders, short-term holders and long-term holders, log scale',
      series: [
        { label: 'BTC price', color: color('BTC'), data: col(rows, 'price', { positive: true }) },
        { label: 'All holders', color: 'var(--color-fg-muted)', dash: true, data: col(rows, 'realized_price', { positive: true }) },
        { label: 'Short-term holders', color: C_STH, data: col(rows, 'sth_realized_price', { positive: true }) },
        { label: 'Long-term holders', color: C_LTH, data: col(rows, 'lth_realized_price', { positive: true }) },
      ],
      markers: liveMarker(rowsOf('snapshot').rows, 'BTC'),
    });
  });
  chart('sopr_chart', (el) => {
    if (!settle(el, 'cohorts_btc')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => v.toFixed(2), tipFmt: fmt.dec3,
      aria: 'Bitcoin SOPR, 7-day average, with a reference line at 1',
      series: [{ label: 'SOPR (7d avg)', color: color('BTC'), data: col(rowsOf('cohorts_btc').rows, 'sopr', { roll: 7 }) }],
      refs: [{ y: 1, label: '1 = break-even' }],
      bands: [{ from: 0, to: 1, color: 'var(--color-bad)', opacity: 0.08 }],
    });
  });
  chart('nupl_chart', (el) => {
    if (!settle(el, 'cohorts_btc')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => v.toFixed(2), tipFmt: fmt.dec3,
      aria: 'Bitcoin NUPL, net unrealised profit or loss as a share of market value',
      series: [{ label: 'NUPL', color: color('BTC'), data: col(rowsOf('cohorts_btc').rows, 'nupl') }],
      refs: [{ y: 0, label: '0 = break-even' }],
      bands: [{ from: -1, to: 0, color: 'var(--color-bad)', opacity: 0.08 }, { from: 0.75, to: 1, color: 'var(--color-ok)', opacity: 0.1 }],
    });
  });

  // ---------- positioning ----------
  function threeAssets(el, key, cfg, assets = ['BTC', 'ETH', 'SOL']) {
    if (!settle(el, 'derivs_daily')) return;
    lineChart(el, Object.assign({ height: 220 }, cfg, {
      series: assets.map((a) => ({ label: a, color: color(a), data: col(byAsset(a), key, cfg.colOpt || {}) })),
    }));
  }
  chart('funding_chart', (el) => threeAssets(el, 'funding_apr_pct', {
    colOpt: { roll: 7 }, yFmt: (v) => v.toFixed(0) + '%', tipFmt: (v) => fmt.spct(v) + '/yr', refs: [{ y: 0, label: '0 = balanced' }],
    aria: 'Perpetual futures funding rate on OKX for BTC, ETH and SOL, 7-day average, annualised',
  }));
  chart('oi_chart', (el) => threeAssets(el, 'oi_usd', {
    log: true, yFmt: usdAx, tipFmt: fmt.usd, aria: 'Open interest on OKX perpetual futures for BTC, ETH and SOL, USD, log scale',
  }));
  chart('ls_chart', (el) => threeAssets(el, 'long_short_ratio', {
    yFmt: (v) => v.toFixed(1), tipFmt: fmt.dec2, refs: [{ y: 1, label: '1 = as many short as long' }],
    aria: 'OKX long/short account ratio for BTC, ETH and SOL',
  }));
  chart('dvol_chart', (el) => threeAssets(el, 'dvol', {
    yFmt: (v) => v.toFixed(0), tipFmt: fmt.dec1, aria: 'Deribit DVOL implied volatility index for BTC and ETH',
  }, ['BTC', 'ETH']));

  // ---------- macro and new money ----------
  function clipIndex(rows, keys) {
    const withBtc = rows.filter((r) => r.btc_price != null);
    if (!withBtc.length) return keys.map(() => []);
    const end = parseDate(withBtc[withBtc.length - 1].date);
    const start = window.ocRange ? d3.utcDay.offset(end, -window.ocRange) : null;
    return keys.map((k) => {
      const s = col(rows, k, { positive: true }).filter((p) => !start || p[0] >= start);
      const b = s.length ? s[0][1] : null;
      return b ? s.map((p) => [p[0], (p[1] / b) * 100]) : [];
    });
  }
  chart('macro_idx_chart', (el) => {
    if (!settle(el, 'macro_daily')) return;
    const [btc, nq, gold] = clipIndex(rowsOf('macro_daily').rows, ['btc_price', 'nasdaq', 'gold']);
    lineChart(el, {
      height: 260, fixedDays: 0, log: true, yFmt: (v) => d3.format('~g')(Math.round(v)), tipFmt: (v) => v.toFixed(1),
      aria: 'Bitcoin, Nasdaq and gold, each indexed to 100 at the start of the chart range, log scale',
      series: [
        { label: 'BTC', color: color('BTC'), data: btc },
        { label: 'Nasdaq', color: C_STH, data: nq },
        { label: 'Gold', color: C_LTH, data: gold },
      ],
      refs: [{ y: 100, label: '100 = start of range' }],
    });
  });
  chart('us10y_chart', (el) => {
    if (!settle(el, 'macro_daily')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => v.toFixed(1) + '%', tipFmt: fmt.pct2, aria: 'US 10-year Treasury yield',
      series: [{ label: '10-year yield', color: 'var(--color-fg)', data: col(rowsOf('macro_daily').rows, 'us10y') }],
    });
  });
  chart('dxy_chart', (el) => {
    if (!settle(el, 'macro_daily')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => v.toFixed(0), tipFmt: fmt.dec1, aria: 'US dollar index',
      series: [{ label: 'Dollar index', color: 'var(--color-fg)', data: col(rowsOf('macro_daily').rows, 'dxy') }],
    });
  });
  chart('stables_total_chart', (el) => {
    if (!settle(el, 'macro_daily')) return;
    lineChart(el, {
      height: 200, yFmt: usdAx, tipFmt: fmt.usd, aria: 'Total stablecoin supply across all chains, USD',
      series: [{ label: 'Stablecoins', color: color('ETH'), data: col(rowsOf('macro_daily').rows, 'stables_total_usd') }],
    });
  });
  chart('premium_chart', (el) => {
    if (!settle(el, 'macro_daily')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => v.toFixed(2) + '%', tipFmt: fmt.spct3,
      aria: 'Coinbase premium: Coinbase BTC-USD daily close versus OKX BTC-USDT, 7-day average',
      series: [{ label: 'Premium (7d avg)', color: color('BTC'), data: col(rowsOf('macro_daily').rows, 'coinbase_premium_pct', { roll: 7 }) }],
      refs: [{ y: 0, label: '0 = same price' }],
    });
  });
})();
