/* BTC · ETH · SOL On-Chain Daily: market map, Recovery flag, what-happened-next tables */
(function () {
  const { fmt, parseDate, fDate, color, rowsOf, settle, empty, col, lineChart, chart, axUsd } = window.oc;
  fmt.onoff = (v) => (v ? 'ON' : 'OFF');
  const C_VAL = dash.colors[3] || 'var(--color-warn)';
  const C_FLOW = dash.colors[4] || 'var(--color-ok)';
  const REG_COLOR = {
    Recovery: 'var(--color-ok)', Capitulation: 'var(--color-bad)', Euphoria: 'var(--color-warn)',
    Distribution: 'var(--color-warn)', 'Neutral, trend up': 'var(--cds-chart-muted)', 'Neutral, trend down': 'var(--cds-chart-muted)',
  };
  const signedCell = (td, v) => {
    td.textContent = v == null ? '–' : fmt.spct(+v);
    if (v != null) td.className = +v > 0 ? 'oc-good' : +v < 0 ? 'oc-bad' : '';
  };

  // ---------- flag status pill ----------
  dash.draw('flag_status', (el) => {
    const d = dash.data('market_map');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    const row = d.status === 'ok' ? d.data[0] : null;
    if (!row) { el.textContent = '—'; return; }
    el.textContent = row.recovery_flag ? 'ON' : 'OFF';
    el.classList.toggle('oc-flag-on', !!row.recovery_flag);
    el.classList.toggle('oc-flag-off', !row.recovery_flag);
  });

  // ---------- the map: value (up = cheap/fearful) against money coming back (right = returning) ----------
  chart('map_chart', (el) => {
    if (!settle(el, 'regime_daily')) return;
    const rows = rowsOf('regime_daily').rows;
    if (!rows.length) return empty(el, 'No data yet.');
    const trail = rows.slice(-120);
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), H = Math.min(420, Math.max(300, W * 0.62));
    const m = { l: 34, r: 12, t: 12, b: 34 };
    const x = d3.scaleLinear().domain([0, 100]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', `Market map: today ${trail[trail.length - 1].regime}, cheap-and-fearful ${Math.round(trail[trail.length - 1].value_axis)}, money-coming-back ${Math.round(trail[trail.length - 1].flow_axis)}; with the last 120 days as a trail`);
    const zones = [
      { x0: 0, x1: 50, y0: 65, y1: 100, name: 'Capitulation' }, { x0: 50, x1: 100, y0: 65, y1: 100, name: 'Recovery' },
      { x0: 0, x1: 50, y0: 35, y1: 65, name: 'Neutral, trend down' }, { x0: 50, x1: 100, y0: 35, y1: 65, name: 'Neutral, trend up' },
      { x0: 0, x1: 50, y0: 0, y1: 35, name: 'Distribution' }, { x0: 50, x1: 100, y0: 0, y1: 35, name: 'Euphoria' },
    ];
    svg.append('g').selectAll('rect').data(zones).join('rect')
      .attr('x', (z) => x(z.x0)).attr('width', (z) => x(z.x1) - x(z.x0)).attr('y', (z) => y(z.y1)).attr('height', (z) => y(z.y0) - y(z.y1))
      .style('fill', (z) => REG_COLOR[z.name]).style('opacity', (z) => (z.name.startsWith('Neutral') ? 0.05 : 0.1))
      .style('stroke', 'var(--color-bg)').style('stroke-width', 2);
    svg.append('g').selectAll('text').data(zones).join('text').attr('class', 'oc-zone')
      .attr('x', (z) => (z.x0 === 0 ? x(z.x0) + 8 : x(z.x1) - 8)).attr('text-anchor', (z) => (z.x0 === 0 ? 'start' : 'end'))
      .attr('y', (z) => y(z.y1) + 16).text((z) => z.name);
    const gx = svg.append('g').attr('class', 'oc-axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues([0, 50, 100]).tickSize(3));
    const gy = svg.append('g').attr('class', 'oc-axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 35, 65, 100]).tickSize(3));
    [gx, gy].forEach((g) => { g.select('.domain').style('stroke', 'var(--cds-chart-axis)'); g.selectAll('line').style('stroke', 'var(--cds-chart-axis)'); });
    svg.append('text').attr('class', 'oc-reflabel').attr('x', (m.l + W - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').text('Money coming back →');
    svg.append('text').attr('class', 'oc-reflabel').attr('transform', `translate(10,${(m.t + H - m.b) / 2}) rotate(-90)`).attr('text-anchor', 'middle').text('Cheap & fearful →');
    const line = d3.line().x((r) => x(r.flow_axis)).y((r) => y(r.value_axis)).curve(d3.curveLinear);
    svg.append('path').datum(trail).attr('d', line).attr('fill', 'none').style('stroke', 'var(--color-fg-muted)').style('stroke-width', 1).style('opacity', 0.7);
    svg.append('g').selectAll('circle').data(trail).join('circle')
      .attr('cx', (r) => x(r.flow_axis)).attr('cy', (r) => y(r.value_axis)).attr('r', (r, i) => (i === trail.length - 1 ? 7 : 2))
      .style('fill', (r, i) => (i === trail.length - 1 ? 'var(--color-fg)' : 'var(--color-fg-muted)')).style('opacity', (r, i) => 0.25 + 0.75 * (i / trail.length))
      .style('stroke', (r, i) => (i === trail.length - 1 ? 'var(--color-bg)' : null)).style('stroke-width', 2);
    const last = trail[trail.length - 1];
    const lx = x(last.flow_axis), ly = y(last.value_axis);
    svg.append('text').attr('class', 'oc-mlabel').attr('x', lx + (lx > W / 2 ? -11 : 11)).attr('y', ly + 4).attr('text-anchor', lx > W / 2 ? 'end' : 'start').text('Latest close');
    const first = trail[0];
    svg.append('text').attr('class', 'oc-reflabel').attr('x', x(first.flow_axis) + 6).attr('y', y(first.value_axis) - 6).text('120 days ago');
    const tip = d3.select(el).append('div').attr('class', 'oc-tip').style('display', 'none');
    const pts = trail.map((r) => [x(r.flow_axis), y(r.value_axis), r]);
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent').style('touch-action', 'pan-y')
      .on('pointermove', (ev) => {
        const [px, py] = d3.pointer(ev);
        let best = null, bd = Infinity;
        pts.forEach((p) => { const dd = (p[0] - px) ** 2 + (p[1] - py) ** 2; if (dd < bd) { bd = dd; best = p; } });
        if (!best || bd > 900) { tip.style('display', 'none'); return; }
        const r = best[2];
        tip.selectAll('*').remove();
        tip.append('div').attr('class', 'oc-tip-d').text(fDate(parseDate(r.date)));
        tip.append('div').attr('class', 'oc-tip-r').call((s) => { s.append('span').text(r.regime); });
        tip.append('div').attr('class', 'oc-tip-r').call((s) => { s.append('span').text('Cheap & fearful'); s.append('b').text(Math.round(r.value_axis)); });
        tip.append('div').attr('class', 'oc-tip-r').call((s) => { s.append('span').text('Money coming back'); s.append('b').text(Math.round(r.flow_axis)); });
        tip.append('div').attr('class', 'oc-tip-r').call((s) => { s.append('span').text('BTC'); s.append('b').text(fmt.price(r.btc_price)); });
        const tw = tip.node().offsetWidth || 160;
        tip.style('display', null).style('left', Math.min(Math.max(0, best[0] + 12), W - tw) + 'px').style('top', Math.max(0, best[1] - 70) + 'px');
      })
      .on('pointerleave', () => tip.style('display', 'none'));
  });

  // ---------- period choice for the history table ----------
  window.ocPeriod = window.ocPeriod || '2020-now';
  dash.draw('period_select', (sel) => {
    const d = dash.data('regime_stats');
    const periods = d.status === 'ok' ? [...new Set(d.data.map((r) => r.period))] : [];
    sel.replaceChildren(...periods.map((p) => new Option(p, p)));
    if (periods.length && !periods.includes(window.ocPeriod)) window.ocPeriod = periods[0];
    sel.value = window.ocPeriod;
    sel.onchange = () => { window.ocPeriod = sel.value; dash.draw('regime_stats_body'); };
  });

  dash.draw('regime_stats_body', (el) => {
    const d = dash.data('regime_stats');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 6; td.textContent = 'History didn’t load.'; return; }
    const mm = dash.data('market_map');
    const now = mm.status === 'ok' && mm.data[0] ? mm.data[0].regime : null;
    d.data.filter((r) => r.period === window.ocPeriod).forEach((r) => {
      const tr = el.insertRow();
      tr.dataset.key = encodeURIComponent(r.period) + ',' + encodeURIComponent(r.group);
      if (r.group === now) tr.className = 'oc-row-now';
      if (r.group === 'Above 200-day average') tr.classList.add('oc-row-sep');
      const th = document.createElement('th'); th.scope = 'row';
      th.textContent = r.group + (r.episodes ? ` (${r.episodes} episodes)` : '');
      tr.appendChild(th);
      tr.insertCell().textContent = d3.format(',')(r.days);
      signedCell(tr.insertCell(), r.median_90d_pct);
      tr.insertCell().textContent = r.up_90d_pct == null ? '–' : fmt.pct0(r.up_90d_pct);
      signedCell(tr.insertCell(), r.median_365d_pct);
      tr.insertCell().textContent = r.up_365d_pct == null ? '–' : fmt.pct0(r.up_365d_pct);
    });
  });

  dash.draw('episodes_body', (el) => {
    const d = dash.data('flag_episodes');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok') { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 7; td.textContent = 'Episodes didn’t load.'; return; }
    d.data.forEach((r) => {
      const tr = el.insertRow();
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = r.start; tr.appendChild(th);
      tr.insertCell().textContent = fmt.price(r.btc_price);
      signedCell(tr.insertCell(), r.fwd_90d_pct);
      signedCell(tr.insertCell(), r.fwd_180d_pct);
      signedCell(tr.insertCell(), r.fwd_365d_pct);
      signedCell(tr.insertCell(), r.worst_90d_pct);
      tr.insertCell().textContent = r.days_flagged;
    });
  });

  // ---------- the two axes over time ----------
  chart('axes_chart', (el) => {
    if (!settle(el, 'regime_daily')) return;
    const rows = rowsOf('regime_daily').rows;
    lineChart(el, {
      height: 220, yDomain: [0, 100], yFmt: (v) => d3.format('d')(v), tipFmt: (v) => v.toFixed(0),
      aria: 'Cheap-and-fearful axis and money-coming-back axis over time, 0 to 100',
      series: [
        { label: 'Cheap & fearful', color: C_VAL, data: col(rows, 'value_axis') },
        { label: 'Money coming back', color: C_FLOW, data: col(rows, 'flow_axis') },
      ],
      refs: [{ y: 65, label: '65' }, { y: 50, label: '50' }],
    });
  });

  // ---------- BTC price with the flag shaded ----------
  chart('flag_price_chart', (el) => {
    if (!settle(el, 'regime_daily')) return;
    const rows = rowsOf('regime_daily').rows;
    const spans = [];
    let open = null;
    rows.forEach((r, i) => {
      if (r.recovery_flag && !open) open = parseDate(r.date);
      if (open && (!r.recovery_flag || i === rows.length - 1)) { spans.push({ from: open, to: d3.utcDay.offset(parseDate(r.date), 1), color: 'var(--color-ok)', opacity: 0.25 }); open = null; }
    });
    lineChart(el, {
      height: 220, log: true, yFmt: axUsd, tipFmt: fmt.price,
      aria: 'Bitcoin price on a log scale with its 200-day average, shaded green on days the Recovery flag was on',
      series: [
        { label: 'BTC', color: color('BTC'), data: col(rows, 'btc_price', { positive: true }) },
        { label: '200-day average', color: 'var(--color-fg-muted)', dash: true, data: col(rows, 'ma200', { positive: true }) },
      ],
      xBands: spans,
    });
  });
})();
