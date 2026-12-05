/*
 * dash-shim.js - a tiny stand-in for the Claude artifact "dash" runtime, so the
 * dashboard runs as a plain static site.
 *
 * API used by the page (and only this):
 *   dash.data(id)              -> { status: 'loading' | 'ok' | 'error', data: rows[] }
 *   dash.draw(name, fn)        registers fn(el) for every [data-draw="name"] element and runs it
 *   dash.draw(name)            re-runs a registered drawing
 *   dash.calc(id, {inputs, fn}) a dataset computed in the browser from other datasets
 *   dash.colors                categorical chart colors (0 BTC, 1 ETH, 2 SOL, 3 value axis, 4 flow axis)
 *
 * Datasets are fetched from  <DATA_URL><id>.json, each shaped {rows: [...], meta: [...]}.
 * Override the folder with  <script>window.OC_DATA_URL = '/onchain/data/'</script>  before this file.
 */
(function () {
  'use strict';
  var DATA_URL = window.OC_DATA_URL || 'data/';
  var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var COLORS = dark
    ? ['#F0A257', '#9D8CFF', '#3DD5C0', '#E3B341', '#60A5FA']
    : ['#D9732B', '#6A56E8', '#0F9C8A', '#B7860B', '#2F74D0'];

  var store = {};   // id -> { status, data }
  var calcs = {};   // id -> { inputs, fn }
  var draws = {};   // name -> fn
  var order = [];   // registration order of drawings
  var pending = false;

  function runOne(name) {
    var fn = draws[name];
    if (!fn) return;
    var els = document.querySelectorAll('[data-draw="' + name + '"]');
    for (var i = 0; i < els.length; i++) {
      try { fn(els[i]); } catch (e) { console.error('[dash] drawing "' + name + '" failed:', e); }
    }
  }
  function runAll() { pending = false; order.forEach(runOne); }
  function schedule() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || setTimeout)(runAll);
  }

  function data(id) {
    var c = calcs[id];
    if (c) {
      var ins = c.inputs.map(data);
      for (var i = 0; i < ins.length; i++) {
        if (ins[i].status === 'loading') return { status: 'loading', data: null };
        if (ins[i].status !== 'ok') return { status: 'error', data: null };
      }
      try {
        return { status: 'ok', data: c.fn.apply(null, ins.map(function (x) { return x.data; })) };
      } catch (e) {
        console.error('[dash] calc "' + id + '" failed:', e);
        return { status: 'error', data: null };
      }
    }
    return store[id] || { status: 'loading', data: null };
  }

  function load(id) {
    if (store[id] || calcs[id]) return;
    store[id] = { status: 'loading', data: null };
    // cache-bust once per hour so a fresh daily refresh shows up without a hard reload
    var v = Math.floor(Date.now() / 3600000);
    fetch(DATA_URL + id + '.json?v=' + v, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status + ' ' + r.statusText); return r.json(); })
      .then(function (j) { store[id] = { status: 'ok', data: Array.isArray(j) ? j : (j.rows || []) }; })
      .catch(function (e) { console.warn('[dash] dataset "' + id + '" did not load:', e.message); store[id] = { status: 'error', data: null }; })
      .then(schedule);
  }

  function start() {
    var ids = {};
    var els = document.querySelectorAll('[data-source]');
    for (var i = 0; i < els.length; i++) {
      els[i].getAttribute('data-source').split(/\s+/).forEach(function (s) { if (s) ids[s] = 1; });
    }
    Object.keys(calcs).forEach(function (k) { calcs[k].inputs.forEach(function (s) { ids[s] = 1; }); delete ids[k]; });
    Object.keys(ids).forEach(load);
    schedule();
    // redraw charts when the page width changes (phones rotating, window resizing)
    var lastW = document.documentElement.clientWidth, t = null;
    window.addEventListener('resize', function () {
      var w = document.documentElement.clientWidth;
      if (w === lastW) return;
      lastW = w;
      clearTimeout(t);
      t = setTimeout(schedule, 150);
    });
  }

  window.dash = {
    colors: COLORS,
    data: data,
    calc: function (id, def) { calcs[id] = { inputs: def.inputs || [], fn: def.fn }; },
    draw: function (name, fn) {
      if (fn) {
        if (!draws[name]) order.push(name);
        draws[name] = fn;
      }
      runOne(name);
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 0);
})();
