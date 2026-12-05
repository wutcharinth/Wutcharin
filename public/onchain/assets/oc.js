/* BTC · ETH · SOL On-Chain Daily: helpers and drawings */
(function () {
  const parseDate = d3.utcParse('%Y-%m-%d');
  const fDate = d3.utcFormat('%b %-d, %Y');
  const fMonth = d3.utcFormat('%b %Y');
  const MINUS = '−';
  const ASSET_IDX = { BTC: 0, ETH: 1, SOL: 2 };
  const color = (a) => dash.colors[ASSET_IDX[a] ?? 3] || 'var(--cds-chart-muted)';

  function compact(v) {
    const a = Math.abs(v);
    let s;
    if (a >= 1e12) s = (a / 1e12).toFixed(2) + 'T';
    else if (a >= 1e9) s = (a / 1e9).toFixed(a >= 1e11 ? 0 : 1) + 'B';
    else if (a >= 1e6) s = (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    else if (a >= 1e4) s = (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
    else s = d3.format(',.0f')(a);
    return s;
  }
  const sign = (v) => (v > 0 ? '+' : v < 0 ? MINUS : '');
  const fmt = {
    price: (v) => '$' + (v >= 1000 ? d3.format(',.0f')(v) : v >= 100 ? d3.format(',.1f')(v) : d3.format(',.2f')(v)),
    usd: (v) => (v < 0 ? MINUS : '') + '$' + compact(v),
    num: (v) => (v < 0 ? MINUS : '') + compact(v),
    snum: (v) => sign(v) + compact(v),
    int: (v) => d3.format(',.0f')(v),
    x: (v) => v.toFixed(2) + '×',
    x1: (v) => v.toFixed(1) + '×',
    pct: (v) => v.toFixed(1) + '%',
    pct0: (v) => v.toFixed(0) + '%',
    spct: (v) => sign(v) + Math.abs(v).toFixed(1) + '%',
    dec0: (v) => d3.format(',.0f')(v),
    dec1: (v) => d3.format(',.1f')(v),
    dec2: (v) => v.toFixed(2),
    dec3: (v) => v.toFixed(3),
    pct2: (v) => v.toFixed(2) + '%',
    spct3: (v) => sign(v) + Math.abs(v).toFixed(3) + '%',
    spts: (v) => sign(v) + Math.abs(v).toFixed(2) + ' pts',
    date: (v) => { const d = parseDate(String(v).slice(0, 10)); return d ? fDate(d) : String(v); },
    month: (v) => { const d = parseDate(String(v).slice(0, 10)); return d ? fMonth(d) : String(v); },
    text: (v) => String(v),
  };
  const axUsd = (v) => '$' + (v >= 1000 ? compact(v) : d3.format(',~g')(v));

  // Fear & Greed classes, by the label the index itself publishes
  const FNG = [
    { key: 'Extreme Fear', c: 'var(--color-bad)', o: 1, cls: 'oc-xfear' },
    { key: 'Fear', c: 'var(--color-warn)', o: 1, cls: 'oc-fear' },
    { key: 'Neutral', c: 'var(--cds-chart-muted)', o: 1, cls: 'oc-neutral' },
    { key: 'Greed', c: 'var(--color-ok)', o: 0.55, cls: 'oc-greed' },
    { key: 'Extreme Greed', c: 'var(--color-ok)', o: 1, cls: 'oc-xgreed' },
  ];
  const fngClass = (label) => FNG.find((f) => f.key === label) || FNG[2];

  function rowsOf(id) {
    const d = dash.data(id);
    return { status: d.status, rows: d.status === 'ok' && Array.isArray(d.data) ? d.data : [] };
  }
  function state(...ids) {
    let st = 'ok';
    for (const id of ids) {
      const s = dash.data(id).status;
      if (s === 'loading') return 'loading';
      if (s !== 'ok') st = s;
    }
    return st;
  }
  function findRow(rows, el) {
    if (el.dataset.row != null) return rows[+el.dataset.row];
    if (!el.dataset.where) return rows[0];
    const conds = el.dataset.where.split('&').map((p) => p.split('=').map(decodeURIComponent));
    return rows.find((r) => conds.every(([k, v]) => String(r[k]) === v));
  }
  function kpi(rows, id, field = 'value') {
    const r = rows.find((x) => x.id === id);
    return r ? r[field] : null;
  }
  // a chart box: true when every source is ready; otherwise shows the state in place
  function settle(el, ...ids) {
    const st = state(...ids);
    if (st === 'loading') { el.classList.add('dash-skeleton'); return false; }
    el.classList.remove('dash-skeleton');
    if (st !== 'ok') {
      el.replaceChildren();
      const p = document.createElement('p');
      p.className = 'oc-fail';
      p.textContent = st === 'error' ? 'This chart’s data didn’t load.' : '—';
      el.appendChild(p);
      return false;
    }
    return true;
  }
  function empty(el, msg) {
    el.replaceChildren();
    const p = document.createElement('p');
    p.className = 'oc-fail';
    p.textContent = msg;
    el.appendChild(p);
  }

  function col(rows, key, opt = {}) {
    const out = [];
    const n = opt.roll || 0;
    const buf = [];
    for (const r of rows) {
      const raw = r[key];
      const v = raw == null || raw === '' ? null : +raw;
      if (n) {
        buf.push(v);
        if (buf.length > n) buf.shift();
        if (buf.length === n && buf.every((x) => x != null)) {
          const s = d3.sum(buf);
          out.push([parseDate(r.date), opt.sum ? s : s / n]);
        }
      } else if (v != null && (!opt.positive || v > 0)) out.push([parseDate(r.date), v]);
    }
    return out;
  }

  function logTicks([a, b]) {
    const out = [];
    for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++) {
      for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= a && v <= b) out.push(v); }
    }
    if (out.length > 6) return out.filter((v) => /^1/.test(String(v)));
    if (out.length < 3) return d3.ticks(a, b, 4);
    return out;
  }

  // x axis: tick spacing and format by span, then drop any label that would overlap its neighbour
  function xAxis(svg, x, H, mb, W, ml) {
    const span = (x.domain()[1] - x.domain()[0]) / 864e5;
    const f = span > 900 ? d3.utcFormat('%Y') : span > 120 ? d3.utcFormat('%b \u2019%y') : span > 60 ? d3.utcFormat('%b') : d3.utcFormat('%b %-d');
    const ticks = span > 900 ? x.ticks(d3.utcYear) : span > 450 ? x.ticks(d3.utcMonth.every(3)) : span > 60 ? x.ticks(d3.utcMonth) : x.ticks(d3.utcWeek);
    const gx = svg.append('g').attr('class', 'oc-axis').attr('transform', `translate(0,${H - mb})`)
      .call(d3.axisBottom(x).tickValues(ticks).tickFormat(f).tickSizeOuter(0).tickSize(3));
    gx.select('.domain').style('stroke', 'var(--cds-chart-axis)');
    gx.selectAll('line').style('stroke', 'var(--cds-chart-axis)');
    let lastRight = -Infinity;
    gx.selectAll('.tick').each(function (d) {
      const t = this.querySelector('text');
      if (!t) return;
      const w = t.getComputedTextLength();
      const px = x(d);
      let left = px - w / 2;
      if (left < ml - 6) { t.setAttribute('text-anchor', 'start'); left = px; } else if (px + w / 2 > W) { t.setAttribute('text-anchor', 'end'); left = px - w; }
      if (left < lastRight + 10) this.remove(); else lastRight = left + w;
    });
    return gx;
  }

  // ---------- generic line / bar chart with tooltip ----------
  function lineChart(el, cfg) {
    const W = Math.max(260, el.clientWidth || 600);
    const H = cfg.height || 240;
    let series = cfg.series.filter((s) => s.data && s.data.length);
    if (!series.length) return empty(el, 'No data yet.');
    const end = d3.max(series, (s) => s.data[s.data.length - 1][0]);
    const days = cfg.fixedDays ?? window.ocRange;
    if (days) {
      const start = d3.utcDay.offset(end, -days);
      series = series.map((s) => ({ ...s, data: s.data.filter((p) => p[0] >= start) }));
    }
    series = series.filter((s) => s.data.length);
    if (!series.length) return empty(el, 'No data for this range.');
    const markers = (cfg.markers || []).filter((m) => m.v != null && m.d);
    el.replaceChildren();

    const vals = series.flatMap((s) => s.data.map((p) => p[1])).concat(markers.map((m) => m.v)).concat((cfg.refs || []).map((r) => r.y));
    let lo = d3.min(vals), hi = d3.max(vals);
    if (cfg.zero || cfg.bars) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    const mt = 12, mb = 22, mr = cfg.mr ?? 16;
    const y = cfg.yDomain ? d3.scaleLinear().domain(cfg.yDomain) : cfg.log ? d3.scaleLog().domain([lo * 0.92, hi * 1.08]) : d3.scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice(4);
    y.range([H - mb, mt]);
    const yTicks = cfg.log ? logTicks(y.domain()) : y.ticks(H < 200 ? 3 : 5);

    const svg = d3.select(el).append('svg').attr('class', 'oc-svg').attr('width', W).attr('height', H)
      .attr('role', 'img').attr('aria-label', cfg.aria || '');
    const gy = svg.append('g').attr('class', 'oc-axis')
      .call(d3.axisLeft(y).tickValues(yTicks).tickFormat(cfg.yFmt || fmt.num).tickSize(0).tickPadding(6));
    gy.select('.domain').remove();
    let tw = 0;
    gy.selectAll('text').each(function () { tw = Math.max(tw, this.getComputedTextLength()); });
    const ml = Math.ceil(tw) + 12;
    gy.attr('transform', `translate(${ml},0)`);

    const xd = d3.extent(series.flatMap((s) => [s.data[0][0], s.data[s.data.length - 1][0]]).concat(markers.map((m) => m.d)));
    const x = d3.scaleUtc().domain(xd).range([ml, W - mr]);
    svg.insert('g', ':first-child').selectAll('line').data(yTicks).join('line')
      .attr('x1', ml).attr('x2', W - mr).attr('y1', (d) => y(d)).attr('y2', (d) => y(d))
      .style('stroke', 'var(--cds-chart-grid)');
    xAxis(svg, x, H, mb, W, ml);

    (cfg.bands || []).forEach((b) => {
      const y0 = y(Math.max(b.from, y.domain()[0])), y1 = y(Math.min(b.to, y.domain()[1]));
      if (y0 > y1) svg.append('rect').attr('x', ml).attr('width', W - mr - ml).attr('y', y1).attr('height', y0 - y1)
        .style('fill', b.color).style('opacity', b.opacity ?? 0.1);
    });
    (cfg.xBands || []).forEach((b) => {
      const x0 = x(Math.max(+b.from, +xd[0])), x1 = x(Math.min(+b.to, +xd[1]));
      if (x1 > x0) svg.append('rect').attr('x', x0).attr('width', Math.max(1, x1 - x0)).attr('y', mt).attr('height', H - mt - mb)
        .style('fill', b.color).style('opacity', b.opacity ?? 0.15);
    });
    if (cfg.shade) {
      const A = series[cfg.shade.a], B = series[cfg.shade.b];
      if (A && B) {
        const bmap = new Map(B.data.map((p) => [+p[0], p[1]]));
        const pts = A.data.filter((p) => bmap.has(+p[0])).map((p) => [p[0], p[1], bmap.get(+p[0])]);
        svg.append('path').datum(pts)
          .attr('d', d3.area().defined((p) => p[1] < p[2]).x((p) => x(p[0])).y0((p) => y(p[1])).y1((p) => y(p[2])))
          .style('fill', cfg.shade.color).style('opacity', 0.22);
      }
    }
    (cfg.refs || []).forEach((r) => {
      if (r.y < y.domain()[0] || r.y > y.domain()[1]) return;
      svg.append('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y(r.y)).attr('y2', y(r.y))
        .style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '3 3');
      if (r.label) svg.append('text').attr('class', 'oc-reflabel').attr('x', W - mr).attr('y', y(r.y) - 4)
        .attr('text-anchor', 'end').text(r.label);
    });
    (cfg.vlines || []).forEach((v) => {
      if (v.d < xd[0] || v.d > xd[1]) return;
      svg.append('line').attr('x1', x(v.d)).attr('x2', x(v.d)).attr('y1', mt).attr('y2', H - mb)
        .style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '2 3');
      svg.append('text').attr('class', 'oc-reflabel').attr('x', x(v.d) + 4).attr('y', mt + 10).text(v.label);
    });

    if (cfg.bars) {
      const s = series[0];
      const bw = Math.max(1, (W - ml - mr) / Math.max(1, s.data.length) - 1);
      svg.append('g').selectAll('rect').data(s.data).join('rect')
        .attr('x', (p) => x(p[0]) - bw / 2).attr('width', bw)
        .attr('y', (p) => y(Math.max(0, p[1]))).attr('height', (p) => Math.abs(y(p[1]) - y(0)))
        .style('fill', (p) => (p[1] >= 0 ? cfg.posColor : cfg.negColor));
    } else {
      series.forEach((s) => {
        svg.append('path').datum(s.data).attr('fill', 'none')
          .style('stroke', s.color).style('stroke-width', s.w || 1.75)
          .style('stroke-dasharray', s.dash ? '5 4' : null).style('stroke-linejoin', 'round')
          .attr('d', d3.line().x((p) => x(p[0])).y((p) => y(p[1])));
      });
    }
    markers.forEach((m) => {
      svg.append('circle').attr('cx', x(m.d)).attr('cy', y(m.v)).attr('r', 4)
        .style('fill', m.color).style('stroke', 'var(--color-bg)').style('stroke-width', 2);
      if (m.label) svg.append('text').attr('class', 'oc-mlabel').attr('x', x(m.d) - 7).attr('y', y(m.v) + 4)
        .attr('text-anchor', 'end').text(m.label);
    });

    // tooltip
    const tip = d3.select(el).append('div').attr('class', 'oc-tip').style('display', 'none');
    const vline = svg.append('line').attr('y1', mt).attr('y2', H - mb)
      .style('stroke', 'var(--cds-chart-axis)').style('display', 'none');
    const bis = d3.bisector((p) => p[0]);
    svg.append('rect').attr('x', ml).attr('y', mt).attr('width', Math.max(0, W - ml - mr)).attr('height', H - mt - mb)
      .style('fill', 'transparent').style('touch-action', 'pan-y')
      .on('pointermove', (ev) => {
        const [px] = d3.pointer(ev);
        const d = x.invert(px);
        const base = series[0].data[bis.center(series[0].data, d)];
        if (!base) return;
        const d0 = base[0];
        vline.attr('x1', x(d0)).attr('x2', x(d0)).style('display', null);
        tip.selectAll('*').remove();
        tip.append('div').attr('class', 'oc-tip-d').text(fDate(d0));
        series.forEach((s) => {
          const p = s.data[bis.center(s.data, d0)];
          if (!p || Math.abs(p[0] - d0) > 2 * 864e5) return;
          const r = tip.append('div').attr('class', 'oc-tip-r');
          r.append('span').attr('class', 'oc-sw').style('background', s.color || (p[1] >= 0 ? cfg.posColor : cfg.negColor));
          r.append('span').text(s.label);
          r.append('b').text((s.fmt || cfg.tipFmt || cfg.yFmt || fmt.num)(p[1]));
        });
        const tw2 = tip.node().offsetWidth || 160;
        let left = x(d0) + 12;
        if (left + tw2 > W) left = Math.max(0, x(d0) - tw2 - 12);
        tip.style('display', null).style('left', left + 'px').style('top', mt + 'px');
      })
      .on('pointerleave', () => { tip.style('display', 'none'); vline.style('display', 'none'); });
  }

  window.ocRange = window.ocRange ?? 0;
  window.ocCharts = window.ocCharts || [];
  function chart(name, fn) { window.ocCharts.push(name); dash.draw(name, fn); }
  function liveMarker(snapRows, asset, label = true) {
    const s = snapRows.find((r) => r.asset === asset);
    if (!s || s.price_usd == null) return [];
    return [{ d: parseDate(String(s.as_of).slice(0, 10)), v: +s.price_usd, color: color(asset), label: label ? 'now ' + fmt.price(+s.price_usd) : null }];
  }

  window.oc = { fmt, parseDate, fDate, color, rowsOf, state, settle, empty, col, kpi, lineChart, chart, liveMarker, axUsd, compact, FNG, fngClass, findRow };

  // ---------- single values: every element with data-draw="kv" ----------
  dash.draw('kv', (el) => {
    const d = dash.data(el.dataset.source);
    if (d.status === 'loading') { el.textContent = '—'; return; }
    el.classList.remove('dash-skeleton');
    if (d.status !== 'ok') { el.textContent = d.status === 'error' ? 'n/a' : '—'; return; }
    const row = findRow(Array.isArray(d.data) ? d.data : [], el);
    const v = row ? row[el.dataset.field] : null;
    if (v == null || v === '') { el.textContent = '—'; return; }
    const kind = el.dataset.fmt || 'text';
    const f = fmt[kind] || fmt.text;
    el.textContent = f(['text', 'date', 'month'].includes(kind) ? v : +v);
    if (el.dataset.good) {
      const good = el.dataset.good === 'up' ? v > 0 : v < 0;
      el.classList.toggle('oc-good', good && v !== 0);
      el.classList.toggle('oc-bad', !good && v !== 0);
    }
    if (el.dataset.tone === 'fng') {
      FNG.forEach((f2) => el.classList.remove(f2.cls));
      el.classList.add(fngClass(row.label).cls);
    }
  });

  // ---------- brief lists (watch items, news) ----------
  dash.draw('brief_list', (el) => {
    const d = dash.data('daily_brief');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    if (d.status !== 'ok') { const li = document.createElement('li'); li.textContent = 'The brief didn’t load.'; el.appendChild(li); return; }
    d.data.forEach((r, i) => {
      if (r.kind !== el.dataset.kind) return;
      const li = document.createElement('li');
      const t = document.createElement('span');
      t.textContent = r.text;
      t.dataset.source = 'daily_brief'; t.dataset.field = 'text'; t.dataset.row = String(i);
      li.appendChild(t);
      if (r.url && /^https?:\/\//.test(r.url)) {
        const a = document.createElement('a');
        a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = new URL(r.url).hostname.replace(/^www\./, '');
        a.className = 'oc-src';
        li.append(' ', a);
      }
      el.appendChild(li);
    });
  });

  // ---------- price sparklines ----------
  dash.draw('spark', (el) => {
    const a = el.dataset.asset;
    const src = a.toLowerCase() + '_daily';
    if (!settle(el, src, 'snapshot')) return;
    const rows = rowsOf(src).rows;
    const data = col(rows.slice(-90), 'price');
    const live = liveMarker(rowsOf('snapshot').rows, a, false);
    if (live.length && data.length && live[0].d > data[data.length - 1][0]) data.push([live[0].d, live[0].v]);
    if (data.length < 2) return empty(el, '—');
    el.replaceChildren();
    const W = Math.max(120, el.clientWidth), H = 56;
    const x = d3.scaleUtc().domain(d3.extent(data, (p) => p[0])).range([2, W - 6]);
    const y = d3.scaleLinear().domain(d3.extent(data, (p) => p[1])).range([H - 4, 4]);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', `${a} price, last 90 days`);
    svg.append('path').datum(data).attr('d', d3.area().x((p) => x(p[0])).y0(H).y1((p) => y(p[1])))
      .style('fill', color(a)).style('opacity', 0.12);
    svg.append('path').datum(data).attr('fill', 'none').style('stroke', color(a)).style('stroke-width', 1.5)
      .attr('d', d3.line().x((p) => x(p[0])).y((p) => y(p[1])));
    const last = data[data.length - 1];
    svg.append('circle').attr('cx', x(last[0])).attr('cy', y(last[1])).attr('r', 3).style('fill', color(a));
  });

  // ---------- Fear & Greed gauge ----------
  dash.draw('fng_gauge', (el) => {
    if (!settle(el, 'fear_greed')) return;
    const r0 = rowsOf('fear_greed').rows[0];
    if (!r0) return empty(el, '—');
    el.replaceChildren();
    const W = Math.min(300, Math.max(200, el.clientWidth)), H = W * 0.58;
    const cx = W / 2, cy = H - 8, R = W / 2 - 8;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', `Fear and Greed Index gauge at ${r0.value}, ${r0.label}`);
    const ang = d3.scaleLinear().domain([0, 100]).range([-Math.PI / 2, Math.PI / 2]);
    const segs = [[0, 25, FNG[0]], [25, 47, FNG[1]], [47, 55, FNG[2]], [55, 76, FNG[3]], [76, 100, FNG[4]]];
    const arc = d3.arc().innerRadius(R * 0.72).outerRadius(R).padAngle(0.012);
    svg.append('g').attr('transform', `translate(${cx},${cy})`).selectAll('path').data(segs).join('path')
      .attr('d', (s) => arc({ startAngle: ang(s[0]), endAngle: ang(s[1]) }))
      .style('fill', (s) => s[2].c).style('opacity', (s) => (s[2] === fngClass(r0.label) ? s[2].o : s[2].o * 0.35));
    const a = ang(+r0.value);
    const nx = cx + Math.sin(a) * R * 0.86, ny = cy - Math.cos(a) * R * 0.86;
    svg.append('line').attr('x1', cx).attr('y1', cy).attr('x2', nx).attr('y2', ny)
      .style('stroke', 'var(--color-fg)').style('stroke-width', 2.5).style('stroke-linecap', 'round');
    svg.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 5).style('fill', 'var(--color-fg)');
    svg.append('text').attr('class', 'oc-gauge-end').attr('x', cx - R + 4).attr('y', cy + 2).attr('text-anchor', 'start').text('0');
    svg.append('text').attr('class', 'oc-gauge-end').attr('x', cx + R - 4).attr('y', cy + 2).attr('text-anchor', 'end').text('100');
  });

  // ---------- Fear & Greed history vs BTC price ----------
  chart('fng_chart', (el) => {
    if (!settle(el, 'fear_greed', 'btc_daily')) return;
    let fng = rowsOf('fear_greed').rows.slice().reverse().map((r) => ({ d: parseDate(r.date), v: +r.value, label: r.label }));
    const px = col(rowsOf('btc_daily').rows, 'price');
    const days = window.ocRange || 0;
    const end = fng.length ? fng[fng.length - 1].d : null;
    const start = days ? d3.utcDay.offset(end, -days) : d3.max([px[0] && px[0][0], fng[0] && fng[0].d]);
    fng = fng.filter((r) => r.d >= start);
    const p2 = px.filter((p) => p[0] >= start);
    if (!fng.length) return empty(el, 'No data for this range.');
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), H = 280, mt = 12, stripH = 34, gap = 10, mb = 22;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', 'Daily Fear and Greed Index as colored strip under the Bitcoin price');
    const yLo = d3.min(p2, (p) => p[1]) || 1, yHi = d3.max(p2, (p) => p[1]) || 2;
    const y = d3.scaleLog().domain([yLo * 0.92, yHi * 1.08]).range([H - mb - stripH - gap, mt]);
    const ticks = logTicks(y.domain());
    const gy = svg.append('g').attr('class', 'oc-axis').call(d3.axisLeft(y).tickValues(ticks).tickFormat(axUsd).tickSize(0).tickPadding(6));
    gy.select('.domain').remove();
    let tw = 0; gy.selectAll('text').each(function () { tw = Math.max(tw, this.getComputedTextLength()); });
    const ml = Math.ceil(tw) + 12, mr = 16;
    gy.attr('transform', `translate(${ml},0)`);
    const x = d3.scaleUtc().domain([d3.min([fng[0].d, p2[0] && p2[0][0]].filter(Boolean)), end]).range([ml, W - mr]);
    svg.insert('g', ':first-child').selectAll('line').data(ticks).join('line').attr('x1', ml).attr('x2', W - mr)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', 'var(--cds-chart-grid)');
    const bw = Math.max(1, (W - ml - mr) / fng.length);
    const sy = H - mb - stripH;
    svg.append('g').selectAll('rect').data(fng).join('rect')
      .attr('x', (r) => x(r.d) - bw / 2).attr('width', bw + 0.5).attr('y', sy).attr('height', stripH)
      .style('fill', (r) => fngClass(r.label).c).style('opacity', (r) => fngClass(r.label).o);
    svg.append('text').attr('class', 'oc-reflabel').attr('x', ml).attr('y', sy - 3).text('Fear & Greed');
    svg.append('path').datum(p2).attr('fill', 'none').style('stroke', color('BTC')).style('stroke-width', 1.6)
      .attr('d', d3.line().x((p) => x(p[0])).y((p) => y(p[1])));
    xAxis(svg, x, H, mb, W, ml);
    const tip = d3.select(el).append('div').attr('class', 'oc-tip').style('display', 'none');
    const vline = svg.append('line').attr('y1', mt).attr('y2', H - mb).style('stroke', 'var(--cds-chart-axis)').style('display', 'none');
    const bf = d3.bisector((r) => r.d), bp = d3.bisector((p) => p[0]);
    svg.append('rect').attr('x', ml).attr('y', mt).attr('width', W - ml - mr).attr('height', H - mt - mb)
      .style('fill', 'transparent').style('touch-action', 'pan-y')
      .on('pointermove', (ev) => {
        const d = x.invert(d3.pointer(ev)[0]);
        const f = fng[bf.center(fng, d)];
        if (!f) return;
        vline.attr('x1', x(f.d)).attr('x2', x(f.d)).style('display', null);
        tip.selectAll('*').remove();
        tip.append('div').attr('class', 'oc-tip-d').text(fDate(f.d));
        const r1 = tip.append('div').attr('class', 'oc-tip-r');
        r1.append('span').attr('class', 'oc-sw').style('background', fngClass(f.label).c);
        r1.append('span').text(f.label);
        r1.append('b').text(f.v);
        const p = p2[bp.center(p2, f.d)];
        if (p && Math.abs(p[0] - f.d) < 2 * 864e5) {
          const r2 = tip.append('div').attr('class', 'oc-tip-r');
          r2.append('span').attr('class', 'oc-sw').style('background', color('BTC'));
          r2.append('span').text('BTC');
          r2.append('b').text(fmt.price(p[1]));
        }
        const tw2 = tip.node().offsetWidth || 150;
        let left = x(f.d) + 12; if (left + tw2 > W) left = Math.max(0, x(f.d) - tw2 - 12);
        tip.style('display', null).style('left', left + 'px').style('top', mt + 'px');
      })
      .on('pointerleave', () => { tip.style('display', 'none'); vline.style('display', 'none'); });
  });

  // ---------- BTC / ETH: price vs realized price, MVRV ----------
  ['BTC', 'ETH'].forEach((A) => {
    const a = A.toLowerCase();
    chart(a + '_rp_chart', (el) => {
      if (!settle(el, a + '_daily', 'snapshot')) return;
      const rows = rowsOf(a + '_daily').rows;
      lineChart(el, {
        log: true, yFmt: axUsd, tipFmt: fmt.price, height: 260,
        aria: `${A} price against its realized price, log scale; shaded where price is below realized price`,
        series: [
          { label: A + ' price', color: color(A), data: col(rows, 'price') },
          { label: 'Realized price', color: 'var(--color-fg-muted)', dash: true, data: col(rows, 'realized_price') },
        ],
        shade: { a: 0, b: 1, color: 'var(--color-bad)' },
        markers: liveMarker(rowsOf('snapshot').rows, A),
      });
    });
    chart(a + '_mvrv_chart', (el) => {
      if (!settle(el, a + '_daily')) return;
      lineChart(el, {
        height: 200, yFmt: (v) => v.toFixed(1), tipFmt: fmt.x,
        aria: `${A} MVRV ratio with a reference line at 1`,
        series: [{ label: 'MVRV', color: color(A), data: col(rowsOf(a + '_daily').rows, 'mvrv') }],
        refs: [{ y: 1, label: '1.0 = price at cost basis' }],
        bands: [{ from: 0, to: 1, color: 'var(--color-bad)', opacity: 0.08 }],
      });
    });
    chart(a + '_exch_chart', (el) => {
      if (!settle(el, a + '_daily')) return;
      lineChart(el, {
        height: 200, yFmt: (v) => v.toFixed(1) + '%', tipFmt: (v) => v.toFixed(2) + '%',
        aria: `Share of ${A} supply held on exchanges`,
        series: [{ label: 'On exchanges', color: color(A), data: col(rowsOf(a + '_daily').rows, 'exch_supply_pct') }],
      });
    });
    chart(a + '_flow_chart', (el) => {
      if (!settle(el, a + '_daily')) return;
      lineChart(el, {
        height: 200, bars: true, fixedDays: 120, yFmt: fmt.snum, tipFmt: (v) => fmt.snum(v) + ' ' + A,
        posColor: 'var(--color-bad)', negColor: 'var(--color-ok)',
        aria: `Daily ${A} exchange net flow, last 120 days; positive means coins moved onto exchanges`,
        series: [{ label: 'Net flow', data: col(rowsOf(a + '_daily').rows, 'exch_netflow') }],
      });
    });
  });

  // ---------- BTC miners and usage ----------
  chart('btc_hash_chart', (el) => {
    if (!settle(el, 'btc_daily')) return;
    const rows = rowsOf('btc_daily').rows;
    lineChart(el, {
      height: 200, yFmt: (v) => d3.format(',.0f')(v), tipFmt: (v) => d3.format(',.0f')(v) + ' EH/s', zero: false,
      aria: 'Bitcoin hash rate, 7-day average, EH/s',
      series: [{ label: 'Hash rate (7d avg)', color: color('BTC'), data: col(rows, 'hashrate_ehs', { roll: 7 }) }],
    });
  });
  chart('btc_hashprice_chart', (el) => {
    if (!settle(el, 'btc_daily')) return;
    lineChart(el, {
      height: 200, yFmt: (v) => '$' + d3.format(',.0f')(v), tipFmt: (v) => '$' + v.toFixed(2) + ' /PH/day',
      aria: 'Bitcoin hashprice, miner revenue per petahash per day, 7-day average',
      series: [{ label: 'Hashprice (7d avg)', color: 'var(--cds-chart-status-critical)', data: col(rowsOf('btc_daily').rows, 'hashprice_usd_ph', { roll: 7 }) }],
    });
  });
  chart('btc_usage_chart', (el) => {
    if (!settle(el, 'btc_daily')) return;
    lineChart(el, {
      height: 200, yFmt: fmt.num, tipFmt: fmt.int,
      aria: 'Bitcoin active addresses and transactions per day, 7-day averages',
      series: [
        { label: 'Active addresses', color: color('BTC'), data: col(rowsOf('btc_daily').rows, 'active_addr', { roll: 7 }) },
        { label: 'Transactions', color: 'var(--color-fg-muted)', dash: true, data: col(rowsOf('btc_daily').rows, 'tx_count', { roll: 7 }) },
      ],
    });
  });

  // ---------- ETH supply ----------
  chart('eth_supply_chart', (el) => {
    if (!settle(el, 'eth_daily')) return;
    const rows = rowsOf('eth_daily').rows.filter((r) => r.date >= '2022-01-01');
    lineChart(el, {
      height: 220, yFmt: (v) => (v / 1e6).toFixed(1) + 'M', tipFmt: (v) => d3.format(',.0f')(v) + ' ETH',
      aria: 'Total ETH supply since 2022, with the Merge marked',
      series: [{ label: 'ETH supply', color: color('ETH'), data: col(rows, 'supply') }],
      vlines: [{ d: parseDate('2022-09-15'), label: 'Merge' }],
    });
  });
  chart('eth_burn_chart', (el) => {
    if (!settle(el, 'eth_daily')) return;
    const rows = rowsOf('eth_daily').rows.filter((r) => r.date >= '2022-09-15');
    lineChart(el, {
      height: 220, yFmt: fmt.num, tipFmt: (v) => d3.format(',.0f')(v) + ' ETH/day', zero: true,
      aria: 'ETH issued versus ETH burned per day since the Merge, 7-day averages',
      series: [
        { label: 'Issued', color: color('ETH'), data: col(rows, 'issuance_eth', { roll: 7 }) },
        { label: 'Burned', color: 'var(--cds-chart-status-critical)', data: col(rows, 'burn_eth', { roll: 7 }) },
      ],
    });
  });
  chart('eth_usage_chart', (el) => {
    if (!settle(el, 'eth_daily')) return;
    const rows = rowsOf('eth_daily').rows;
    lineChart(el, {
      height: 220, log: true, yFmt: (v) => '$' + compactAxis(v), tipFmt: fmt.usd,
      aria: 'Ethereum fees paid per day in USD, 7-day average, log scale',
      series: [{ label: 'Fees paid (7d avg)', color: color('ETH'), data: col(rows, 'fees_usd', { roll: 7 }) }],
    });
  });
  chart('eth_tx_chart', (el) => {
    if (!settle(el, 'eth_daily')) return;
    lineChart(el, {
      height: 220, yFmt: fmt.num, tipFmt: fmt.int,
      aria: 'Ethereum transactions per day, 7-day average',
      series: [{ label: 'Transactions (7d avg)', color: color('ETH'), data: col(rowsOf('eth_daily').rows, 'tx_count', { roll: 7 }) }],
    });
  });
  function compactAxis(v) { return v >= 1e3 ? compact(v) : d3.format('~g')(v); }

  // ---------- ETH vs SOL activity ----------
  function pair(el, key, label, aria, opt = {}) {
    if (!settle(el, 'eth_daily', 'sol_daily')) return;
    lineChart(el, {
      height: 230, yFmt: (v) => '$' + compactAxis(v), tipFmt: fmt.usd, log: !!opt.log,
      aria,
      series: [
        { label: 'Ethereum', color: color('ETH'), data: col(rowsOf('eth_daily').rows.filter((r) => r.date >= '2021-01-01'), key, opt.roll ? { roll: opt.roll, sum: opt.sum } : {}) },
        { label: 'Solana', color: color('SOL'), data: col(rowsOf('sol_daily').rows.filter((r) => r.date >= '2021-01-01'), key, opt.roll ? { roll: opt.roll, sum: opt.sum } : {}) },
      ],
    });
  }
  chart('dex_chart', (el) => pair(el, 'dex_vol_usd', 'DEX volume', 'DEX volume, rolling 30-day total, Ethereum versus Solana', { roll: 30, sum: true }));
  chart('appfees_chart', (el) => pair(el, 'app_fees_usd', 'App fees', 'Fees paid to apps, rolling 30-day total, Ethereum versus Solana', { roll: 30, sum: true }));
  chart('stables_chart', (el) => pair(el, 'stables_usd', 'Stablecoins', 'Stablecoins on Ethereum versus Solana, log scale', { log: true }));
  chart('sol_rev_chart', (el) => {
    if (!settle(el, 'sol_daily')) return;
    const rows = rowsOf('sol_daily').rows.filter((r) => r.date >= '2023-01-01');
    lineChart(el, {
      height: 220, log: true, yFmt: (v) => '$' + compactAxis(v), tipFmt: fmt.usd,
      aria: 'Solana app fees, network fees and network revenue, rolling 30-day totals, log scale',
      series: [
        { label: 'App fees', color: color('SOL'), data: col(rows, 'app_fees_usd', { roll: 30, sum: true }) },
        { label: 'Network fees', color: 'var(--color-fg-muted)', data: col(rows, 'chain_fees_usd', { roll: 30, sum: true }) },
        { label: 'Network revenue', color: 'var(--cds-chart-status-critical)', dash: true, data: col(rows, 'chain_rev_usd', { roll: 30, sum: true }) },
      ],
    });
  });
  chart('sol_price_chart', (el) => {
    if (!settle(el, 'sol_daily', 'snapshot')) return;
    lineChart(el, {
      height: 230, log: true, yFmt: axUsd, tipFmt: fmt.price,
      aria: 'SOL price, log scale',
      series: [{ label: 'SOL price', color: color('SOL'), data: col(rowsOf('sol_daily').rows, 'price', { positive: true }) }],
      markers: liveMarker(rowsOf('snapshot').rows, 'SOL'),
    });
  });

  // ---------- drawdown from all-time high ----------
  dash.draw('ath_bars', (el) => {
    if (!settle(el, 'snapshot')) return;
    const rows = rowsOf('snapshot').rows.filter((r) => r.from_ath_pct != null);
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), rowH = 34, H = rows.length * rowH + 8;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', 'Drop from all-time high for BTC, ETH and SOL');
    const ml = 44, mr = 64;
    const x = d3.scaleLinear().domain([0, 100]).range([ml, W - mr]);
    rows.forEach((r, i) => {
      const yy = i * rowH + 6;
      svg.append('text').attr('class', 'oc-barlabel').attr('x', 0).attr('y', yy + 16).text(r.asset);
      svg.append('rect').attr('x', ml).attr('y', yy + 4).attr('width', x(100) - ml).attr('height', 16).style('fill', 'var(--cds-chart-grid)');
      svg.append('rect').attr('x', ml).attr('y', yy + 4).attr('width', x(Math.abs(r.from_ath_pct)) - ml).attr('height', 16).style('fill', color(r.asset));
      svg.append('text').attr('class', 'oc-barval').attr('x', x(Math.abs(r.from_ath_pct)) + 6).attr('y', yy + 16).text(fmt.spct(r.from_ath_pct));
    });
  });

  // ---------- side-by-side table ----------
  dash.draw('compare_body', (el) => {
    const d = dash.data('compare');
    if (d.status === 'loading') return;
    el.replaceChildren();
    if (d.status !== 'ok' || !Array.isArray(d.data)) {
      const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = 4; td.textContent = 'The comparison didn’t load.'; return;
    }
    d.data.forEach((r) => {
      const tr = el.insertRow();
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = r.metric; tr.appendChild(th);
      ['BTC', 'ETH', 'SOL'].forEach((a) => {
        const td = tr.insertCell();
        const v = r[a];
        td.textContent = v == null ? '–' : (fmt[r.fmt] || fmt.num)(v);
      });
    });
  });
})();
