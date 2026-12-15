'use strict';
const { buildEnvelope } = require('../lib/envelope');
const { getSourceDb } = require('../../config/database');
const { filterDayKey } = require('../lib/checkoutDate');
const { parseTs, minutesBetween } = require('../lib/stopTimes');
const { netCents, taxCents, dollars } = require('../lib/invoiceMoney');
const { utilizationPct, utilizationBasis, availableMinutes, creditedMinutes } = require('../lib/utilization');
const { defaultTenantId, pairMapFor, drivingBetween } = require('../lib/drivePairs');

const clock = (ts) => {
  if (ts == null) return null;
  const d = new Date(ts);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const clean = (v) => { const s = v == null ? '' : String(v).trim(); return s || undefined; };
const round = (n, d = 1) => { const f = 10 ** d; return Math.round(n * f) / f; };
const CLOSED = { $or: [{ invoiceType: 'closed' }, { status: { $in: ['Closed', 'Completed'] } }] };
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const routeOf = (v) => (clean(v) ? String(v).trim().toUpperCase() : '(unassigned)');

function dateBound(dk, days) {
  const d = new Date(`${dk}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function badRequest(message) {
  const e = new Error(message);
  e.status = 400;
  e.code = 'BAD_REQUEST';
  return e;
}

const TTL_MS = 300000;
const cache = new Map();
function cacheGet(key) {
  const e = cache.get(key);
  if (e && Date.now() - e.at < TTL_MS) return e.payload;
  if (e) cache.delete(key);
  return null;
}
function cacheSet(key, payload) {
  cache.set(key, { at: Date.now(), payload });
  if (cache.size > 100) cache.delete(cache.keys().next().value);
}

async function loadStops(from, to, routeCode) {
  const and = [CLOSED, { dateCompleted: { $gte: dateBound(from, -2), $lte: dateBound(to, 2) } }];
  if (routeCode) and.push({ assignedTo: new RegExp(`^\\s*${escapeRegex(routeCode)}\\s*$`, 'i') });
  const invoices = await getSourceDb().collection('routestarinvoices')
    .find({ $and: and }, { projection: { _id: 0, assignedTo: 1, dateCompleted: 1, invoiceDate: 1, arrivalTime: 1, departureTime: 1, subtotal: 1, tax: 1, total: 1, 'customer.name': 1 } })
    .batchSize(5000)
    .limit(50000)
    .toArray();

  const stops = [];
  for (const inv of invoices) {
    const date = filterDayKey(inv);
    if (!date || date < from || date > to) continue;
    const route = routeOf(inv.assignedTo);
    if (routeCode && route !== routeCode) continue;
    const arr = parseTs(inv.arrivalTime, date);
    const dep = parseTs(inv.departureTime, date);
    stops.push({ route, date, arr, dep, customer: (inv.customer && inv.customer.name) || '', service: minutesBetween(arr, dep) || 0, net: netCents(inv), tax: taxCents(inv) });
  }
  return stops;
}

function summarizeDays(stops, pairMap) {
  const routeDays = new Map();
  for (const s of stops) {
    const key = `${s.route}||${s.date}`;
    let g = routeDays.get(key);
    if (!g) { g = { date: s.date, stops: 0, service: 0, net: 0, tax: 0, firstArr: null, lastDep: null, list: [] }; routeDays.set(key, g); }
    g.list.push(s);
    g.stops += 1;
    g.service += s.service;
    g.net += s.net;
    g.tax += s.tax;
    if (s.arr != null && (g.firstArr == null || s.arr < g.firstArr)) g.firstArr = s.arr;
    if (s.dep != null && (g.lastDep == null || s.dep > g.lastDep)) g.lastDep = s.dep;
  }

  const byDate = new Map();
  for (const g of routeDays.values()) {
    const ordered = g.list.slice().sort((a, b) => (a.arr ?? a.dep ?? Infinity) - (b.arr ?? b.dep ?? Infinity));
    let travel = 0; let legs = 0; let synced = 0;
    for (let i = 1; i < ordered.length; i += 1) {
      legs += 1;
      const m = drivingBetween(pairMap, ordered[i - 1].customer, ordered[i].customer);
      if (m != null) { travel += m; synced += 1; }
    }
    let d = byDate.get(g.date);
    if (!d) { d = { date: g.date, routes: 0, stops: 0, service: 0, span: 0, net: 0, tax: 0, travel: 0, legs: 0, synced: 0, open: null, close: null }; byDate.set(g.date, d); }
    d.travel += travel; d.legs += legs; d.synced += synced;
    if (g.firstArr != null && (d.open == null || g.firstArr < d.open)) d.open = g.firstArr;
    if (g.lastDep != null && (d.close == null || g.lastDep > d.close)) d.close = g.lastDep;
    d.routes += 1;
    d.stops += g.stops;
    d.service += g.service;
    d.span += minutesBetween(g.firstArr, g.lastDep) || 0;
    d.net += g.net;
    d.tax += g.tax;
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function buildCalendar(stops, from, to, routeCode, pairMap = new Map()) {
  const days = summarizeDays(stops, pairMap);
  const travelTotal = days.reduce((t, d) => t + d.travel, 0);
  const legsTotal = days.reduce((t, d) => t + d.legs, 0);
  const syncedTotal = days.reduce((t, d) => t + d.synced, 0);
  const tot = days.reduce((t, d) => ({ stops: t.stops + d.stops, service: t.service + d.service, span: t.span + d.span, net: t.net + d.net, tax: t.tax + d.tax }), { stops: 0, service: 0, span: 0, net: 0, tax: 0 });
  const kpis = {
    days: days.length,
    routes: new Set(stops.map((s) => s.route)).size,
    stops: tot.stops,
    serviceMinutes: round(tot.service),
    spanMinutes: round(tot.span),
    avgServiceMinutes: tot.stops ? round(tot.service / tot.stops) : 0,
    revenue: dollars(tot.net),
    tax: dollars(tot.tax),
    billed: dollars(tot.net + tot.tax),
    utilizationPct: utilizationPct(tot.service, days.reduce((t, d) => t + d.routes, 0)),
    routeDays: days.reduce((t, d) => t + d.routes, 0),
    creditedMinutes: creditedMinutes(tot.service, days.reduce((t, d) => t + d.routes, 0)),
    availableMinutes: availableMinutes(days.reduce((t, d) => t + d.routes, 0)),
    workdayMinutes: availableMinutes(1),
    travelMinutes: syncedTotal ? round(travelTotal) : null,
    travelLegs: legsTotal,
    travelLegsSynced: syncedTotal,
    avgStopsPerDay: days.length ? round(tot.stops / days.length) : 0,
    avgRevenuePerDay: days.length ? round(dollars(tot.net) / days.length, 2) : 0,
  };
  const rows = days.map((d) => ({
    date: d.date,
    routes: d.routes,
    stops: d.stops,
    serviceMinutes: round(d.service),
    spanMinutes: round(d.span),
    avgServiceMinutes: d.stops ? round(d.service / d.stops) : 0,
    revenue: dollars(d.net),
    tax: dollars(d.tax),
    billed: dollars(d.net + d.tax),
    utilizationPct: utilizationPct(d.service, d.routes),
    creditedMinutes: creditedMinutes(d.service, d.routes),
    availableMinutes: availableMinutes(d.routes),
    openingTime: clock(d.open),
    closingTime: clock(d.close),
    travelMinutes: d.synced ? round(d.travel) : (d.legs ? null : 0),
    travelLegs: d.legs,
    travelLegsSynced: d.synced,
  }));
  return { from, to, routeCode: routeCode || null, basis: 'net: invoice subtotal before tax', utilizationBasis: utilizationBasis(), kpis, days: rows };
}

async function routeCalendar(req, res) {
  const from = clean(req.query.from);
  const to = clean(req.query.to);
  if (!ISO_DAY.test(from || '') || !ISO_DAY.test(to || '')) throw badRequest('from and to are required (YYYY-MM-DD)');
  if (from > to) throw badRequest('from must be on or before to');
  const rc = (clean(req.query.routeCode) || '').toUpperCase();
  const routeCode = rc && rc !== 'ALL' ? rc : undefined;

  const key = `${from}|${to}|${routeCode || ''}`;
  const cached = cacheGet(key);
  if (cached) { res.set('X-Cache', 'HIT'); return res.json(cached); }
  const stops = await loadStops(from, to, routeCode);
  const names = [...new Set(stops.map((s) => s.customer).filter(Boolean))];
  const pairMap = await pairMapFor(await defaultTenantId(), names).catch(() => new Map());
  const payload = buildEnvelope(buildCalendar(stops, from, to, routeCode, pairMap), { meta: { source: 'inventory_db', from, to, routeCode: routeCode || null } });
  cacheSet(key, payload);
  res.set('X-Cache', 'MISS');
  res.json(payload);
}

function invalidate() { cache.clear(); }

module.exports = { routeCalendar, invalidate };
