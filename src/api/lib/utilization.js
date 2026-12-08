'use strict';
const env = require('../../config/env');

function utilizationPct(serviceMinutes, routeDays) {
  if (!routeDays) return null;
  const { workdayMinutes, lunchMinutes } = env.utilization;
  return Math.round((((Number(serviceMinutes) || 0) + lunchMinutes * routeDays) / (workdayMinutes * routeDays)) * 1000) / 10;
}

function utilizationBasis() {
  const { workdayMinutes, lunchMinutes } = env.utilization;
  return `(on-site service + ${lunchMinutes} min lunch) ÷ ${workdayMinutes / 60} hrs per route-day`;
}

module.exports = { utilizationPct, utilizationBasis };
