'use strict';
const env = require('../../config/env');

function utilizationPct(serviceMinutes, routeDays) {
  if (!routeDays) return null;
  const { workdayMinutes, lunchMinutes } = env.utilization;
  return Math.round((((Number(serviceMinutes) || 0) + lunchMinutes * routeDays) / (workdayMinutes * routeDays)) * 1000) / 10;
}

function availableMinutes(routeDays) {
  return env.utilization.workdayMinutes * (routeDays || 0);
}

function creditedMinutes(serviceMinutes, routeDays) {
  return Math.round((Number(serviceMinutes) || 0) + env.utilization.lunchMinutes * (routeDays || 0));
}

function utilizationBasis() {
  const { workdayMinutes, lunchMinutes } = env.utilization;
  return `(on-site service + ${lunchMinutes} min lunch) ÷ ${workdayMinutes / 60} hrs per route-day`;
}

module.exports = { utilizationPct, utilizationBasis, availableMinutes, creditedMinutes };
