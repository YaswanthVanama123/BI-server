'use strict';
const env = require('../../config/env');
const { models } = require('../../models');

const normName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

async function defaultTenantId() {
  const t = await models.Tenant.findOne({ tenantCode: env.api.defaultTenantCode }, { _id: 1 }).lean();
  return t ? t._id : null;
}

async function pairMapFor(tid, names) {
  const map = new Map();
  if (!tid) return map;
  const q = { tenantId: tid, drivingMinutes: { $ne: null } };
  if (Array.isArray(names) && names.length) { q.fromCompany = { $in: names }; q.toCompany = { $in: names }; }
  const pairs = await models.CompanyDistance.find(q, { fromCompany: 1, toCompany: 1, drivingMinutes: 1 }).lean();
  for (const p of pairs) {
    const a = normName(p.fromCompany); const b = normName(p.toCompany);
    if (!map.has(`${a}||${b}`)) map.set(`${a}||${b}`, p);
    if (!map.has(`${b}||${a}`)) map.set(`${b}||${a}`, p);
  }
  return map;
}

function drivingBetween(pairMap, fromName, toName) {
  const p = pairMap.get(`${normName(fromName)}||${normName(toName)}`);
  return p && p.drivingMinutes != null ? Number(p.drivingMinutes) || 0 : null;
}

module.exports = { normName, defaultTenantId, pairMapFor, drivingBetween };
