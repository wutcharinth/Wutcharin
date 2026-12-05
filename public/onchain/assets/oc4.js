/* BTC · ETH · SOL On-Chain Daily: agent strategy (BUY / SELL / HOLD / WAIT), backtest, technical panel, live log */
(function () {
  const { fmt, parseDate, color, rowsOf, settle, empty, col, lineChart, chart, compact } = window.oc;
  fmt.yesno = (v) => (v ? 'Yes' : 'No');
  fmt.cross = (v) => (v ? 'Golden cross: 50-day above 200-day' : 'Death cross: 50-day below 200-day');
  fmt.trend = (v) => (v ? 'Uptrend: above the 200-day average' : 'Downtrend: below the 200-day average');
  fmt.usd0 = (v) => '$' + d3.format(',.0f')(v);
  const ACTION_CLASS = { BUY: 'oc-act-buy', SELL: 'oc-act-sell', HOLD: 'oc-act-hold', WAIT: 'oc-act-wait' };
  const signed = (td, v, digits = 1) => {
    td.textContent = v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(+v).toFixed(digits) + '%';
    if (v != null) td.className = +v > 0 ? 'oc-good' : +v < 0 ? 'oc-bad' : '';
  };

  // big action word, coloured by action
  dash.draw('agent_action', (el) => {
    const d = dash.data('agent_signal');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    const row = d.status === 'ok' ? d.data[0] : null;
    Object.values(ACTION_CLASS).forEach((c) => el.classList.remove(c));
    if (!row) { el.textContent = d.status === 'error' ? 'n/a' : '—'; return; }
    el.textContent = row.action;
    if (ACTION_CLASS[row.action]) el.classList.add(ACTION_CLASS[row.action]);
  });

  // show the trigger sentence that applies: out of the market -> what would buy; in -> what would sell
  dash.draw('trigger_switch', (el) => {
    const d = dash.data('agent_signal');
    const row = d.status === 'ok' ? d.data[0] : null;
    const inMkt = row ? +row.current_exposure_pct > 0 : null;
    document.querySelectorAll('#trig-buy').forEach((p) => { p.hidden = inMkt !== false; });
    document.querySelectorAll('#trig-sell').forEach((p) => { p.hidden = inMkt !== true; });
  });

  // backtest table with a choice of test
  window.ocStratTable = window.ocStratTable || null;
  dash.draw('strat_select', (sel) => {
    const d = dash.data('strategy_stats');
    const tables = d.status === 'ok' ? [...new Set(d.data.map((r) => r.table))] : [];
    sel.replaceChildren(...tables.map((t) => new Option(t, t)));
    if (tables.length && !tables.includes(window.ocStratTable)) window.ocStratTable = tables[0];
    sel.value = window.ocStratTable || '';
    sel.onchange = () => { window.ocStratTable = sel.value; dash.draw('strat_body'); };
  });
  dash.draw('strat_body', (el) => {
    const d = dash.data('strategy_stats');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 8; td.textContent = 'The backtest didn’t load.'; return; }
    const table = window.ocStratTable || (d.data[0] && d.data[0].table);
    d.data.filter((r) => r.table === table).forEach((r) => {
      const tr = el.insertRow();
      tr.dataset.key = [r.table, r.strategy, r.window].map(encodeURIComponent).join(',');
      if (r.strategy.startsWith('S2')) tr.className = 'oc-row-now';
      const th = document.createElement('th'); th.scope = 'row';
      th.textContent = r.strategy + (table.includes('earlier') ? ` (${r.window})` : '') + (r.strategy.startsWith('S2') ? ' — recommended' : '');
      tr.appendChild(th);
      tr.insertCell().textContent = r.end_value_usd == null ? '–' : fmt.usd0(r.end_value_usd);
      signed(tr.insertCell(), r.cagr_pct);
      signed(tr.insertCell(), r.max_drawdown_pct, 0);
      tr.insertCell().textContent = r.sharpe == null ? '–' : (+r.sharpe).toFixed(2);
      tr.insertCell().textContent = r.trades;
      tr.insertCell().textContent = r.fees_usd == null ? '–' : fmt.usd0(r.fees_usd);
      tr.insertCell().textContent = r.in_market_pct == null ? '–' : fmt.pct0(r.in_market_pct);
    });
  });

  // value of $1,000 over the test, S2 time in the market shaded
  chart('equity_chart', (el) => {
    if (!settle(el, 'strategy_equity')) return;
    const rows = rowsOf('strategy_equity').rows;
    const spans = [];
    let open = null;
    rows.forEach((r, i) => {
      if (r.s2_in_market && !open) open = parseDate(r.date);
      if (open && (!r.s2_in_market || i === rows.length - 1)) { spans.push({ from: open, to: parseDate(r.date), color: 'var(--color-ok)', opacity: 0.12 }); open = null; }
    });
    lineChart(el, {
      height: 260, fixedDays: 0, yFmt: (v) => '$' + compact(v), tipFmt: fmt.usd0,
      aria: 'Value of 1,000 dollars over the last five years after fees: buy and hold, the 200-day trend rule, and the recommended rule S2, with S2 time in the market shaded',
      series: [
        { label: 'S2 (recommended)', color: 'var(--color-fg)', w: 2.2, data: col(rows, 's2_usd') },
        { label: 'S0 trend only', color: dash.colors[3] || 'var(--color-warn)', data: col(rows, 's0_trend_usd') },
        { label: 'Buy & hold', color: color('BTC'), data: col(rows, 'buy_hold_usd') },
      ],
      refs: [{ y: 1000, label: '$1,000 start' }],
      xBands: spans,
    });
  });

  dash.draw('trades_body', (el) => {
    const d = dash.data('strategy_trades');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.textContent = 'Trades didn’t load.'; return; }
    d.data.forEach((r) => {
      const tr = el.insertRow();
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = r.date; tr.appendChild(th);
      const a = tr.insertCell(); a.textContent = r.action; a.className = r.action === 'BUY' ? 'oc-good' : 'oc-bad';
      tr.insertCell().textContent = fmt.price(r.btc_price);
      tr.insertCell().textContent = '$' + (+r.fee_usd).toFixed(2);
      tr.insertCell().textContent = fmt.usd0(r.equity_after_usd);
    });
  });

  dash.draw('log_body', (el) => {
    const d = dash.data('decision_log');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.textContent = 'The live record didn’t load.'; return; }
    if (!d.data.length) { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.textContent = 'No live decisions recorded yet.'; return; }
    d.data.slice().sort((a, b) => (a.id < b.id ? 1 : -1)).forEach((r) => {
      const tr = el.insertRow();
      tr.dataset.key = r.id;
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = r.id; tr.appendChild(th);
      const a = tr.insertCell(); a.textContent = r.action; a.className = ACTION_CLASS[r.action] || '';
      tr.insertCell().textContent = r.target_exposure_pct == null ? '–' : fmt.pct0(r.target_exposure_pct);
      tr.insertCell().textContent = r.btc_close == null ? '–' : fmt.price(r.btc_close);
      const rs = tr.insertCell(); rs.textContent = r.reason || ''; rs.className = 'oc-wrap';
    });
  });
})();
