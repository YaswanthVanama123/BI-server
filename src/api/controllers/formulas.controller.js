'use strict';
const env = require('../../config/env');
const { buildEnvelope } = require('../lib/envelope');

function catalogue() {
  const workH = env.utilization.workdayMinutes / 60;
  const lunch = env.utilization.lunchMinutes;
  const tz = env.reporting.timezone;
  const exUtil = Math.round(((300 + lunch) / env.utilization.workdayMinutes) * 1000) / 10;

  return {
    settings: [
      { label: 'Revenue basis', value: 'Before sales tax (invoice subtotal)' },
      { label: 'Work day for utilization', value: `${workH} hours` },
      { label: 'Lunch credited per day', value: `${lunch} minutes` },
      { label: 'Reporting time zone', value: tz },
      { label: 'Data source', value: 'RouteStar closed invoices, read daily' },
    ],
    sections: [
      {
        key: 'basics',
        title: 'The building blocks',
        summary: 'Every report starts from RouteStar closed invoices. These rules decide what an invoice counts as and which day and route it belongs to.',
        items: [
          { key: 'stop', name: 'Stop', formula: '1 stop = 1 closed invoice', plain: 'Each closed RouteStar invoice counts as one stop, including invoices for $0. It is not a count of physical visits.', example: 'A route closes 9 invoices on Monday, one of them for $0 → 9 stops.', where: ['Dashboard', 'Stops per Technician', 'Revenue per Stop'] },
          { key: 'day', name: 'Service day', formula: 'Check-out date → else check-in date → else date completed', plain: `An invoice belongs to the day the technician checked out. If no times were recorded, the RouteStar "date completed" is used, read in ${tz} time.`, example: 'Checked out 10/12 at 9:15 PM → counted on Oct 12, even though it is already Oct 13 in UTC.', where: ['All dated screens'] },
          { key: 'route', name: 'Route of an invoice', formula: 'Route = the invoice\'s "Assigned To" in RouteStar (NRV1, NRV2 …)', plain: 'Revenue, stops and time always count for the route the invoice was assigned to, never for the route the customer is "usually" on.', example: 'A customer serviced once by NRV1 and once by NRV2 → each invoice counts on its own route.', where: ['Every route filter'] },
          { key: 'onsite', name: 'On-site (service) time', formula: 'Service time = check-out time − check-in time', plain: 'How long the technician was at the customer, taken from the RouteStar arrival and departure times.', example: 'Arrived 9:00 AM, left 9:40 AM → 40 minutes on site.', where: ['Dashboard', 'Check-in / Check-out', 'Utilization'] },
        ],
      },
      {
        key: 'revenue',
        title: 'Revenue',
        summary: 'All revenue figures use the same amount, so totals match from screen to screen.',
        items: [
          { key: 'net', name: 'Revenue', formula: 'Revenue = invoice subtotal (before tax)', plain: 'The amount charged for the work, before sales tax. If an invoice has no subtotal, the total minus tax is used.', example: 'Subtotal $100.00, tax $5.00 → revenue $100.00.', where: ['Dashboard', 'Revenue screens', 'Customer Overview'] },
          { key: 'billed', name: 'Tax and billed amount', formula: 'Billed = revenue + sales tax = invoice total', plain: 'Shown next to revenue so you can see what the customer was actually billed.', example: '$100.00 revenue + $5.00 tax → $105.00 billed.', where: ['Revenue by Route', 'Drill-downs', 'Exports'] },
          { key: 'perstop', name: 'Revenue per stop', formula: 'Revenue per stop = revenue ÷ stops', plain: 'Average revenue per closed invoice. $0 invoices are included in the stop count.', example: '$1,200 from 10 stops → $120 per stop.', where: ['Revenue per Stop', 'Dashboard'] },
          { key: 'items', name: 'Revenue by item / category', formula: 'Item revenue = sum of that item\'s line amounts', plain: 'Built from invoice line items. If an invoice\'s lines don\'t add up to its subtotal, the gap is shown as "Not matched to line items", so the item rows always add up to the same total revenue.', example: 'Subtotal $83.50, lines $54.50 → $29.00 shown as "Not matched to line items".', where: ['Revenue by Category', 'Item Frequency'] },
        ],
      },
      {
        key: 'expected',
        title: 'Expected revenue & collection',
        summary: 'Compares what each customer\'s pricing says they should pay in a year with what was actually invoiced.',
        items: [
          { key: 'visits', name: 'Visits per year', formula: 'Visits per year comes from the pricing frequency', plain: 'Each pricing line\'s frequency is turned into a number of visits per year.', example: 'Bi-weekly → 26 visits a year.', where: ['Revenue screens (All time)'],
            table: { columns: ['Frequency', 'Visits / year'], rows: [['Weekly', '52'], ['Bi-weekly / every other week', '26'], ['Every 4 weeks', '13'], ['Every 6 weeks', '8.67'], ['Every 8 weeks', '6.5'], ['Monthly', '12'], ['Bi-monthly', '6'], ['Quarterly', '4'], ['Semi-annual', '2'], ['Annual / one time', '1'], ['Every N weeks', '52 ÷ N'], ['Every N months', '12 ÷ N']] } },
          { key: 'expected', name: 'Expected annual revenue', formula: 'Expected = Σ (sales price × quantity × visits per year)', plain: 'Adds up every item on the customer\'s RouteStar pricing for a full year. Expected revenue belongs to the customer\'s main route (the route with most of their invoices in the period).', example: '$50 × 1 × 26 (bi-weekly) = $1,300 a year.', where: ['Revenue by Customer', 'Revenue by Category', 'Revenue by Route'] },
          { key: 'remaining', name: 'Remaining', formula: 'Remaining = expected − invoiced', plain: 'How much of the expected yearly revenue has not been invoiced yet. Shown on "All time" only, so a year of pricing isn\'t compared with a single month.', example: 'Expected $1,300, invoiced $1,000 → $300 remaining.', where: ['Revenue screens'] },
          { key: 'collected', name: 'Collected %', formula: 'Collected % = invoiced ÷ expected × 100', plain: 'Green at 90% or more, amber from 50%, red below 50%.', example: '$1,000 ÷ $1,300 → 76.9% (amber).', where: ['Revenue screens'] },
        ],
      },
      {
        key: 'time',
        title: 'Time & utilization',
        summary: 'How busy each route is during the working day.',
        items: [
          { key: 'avgtime', name: 'Average time per stop', formula: 'Avg time = total on-site minutes ÷ stops', plain: 'The average time spent at each customer.', example: '300 minutes over 10 stops → 30 minutes per stop.', where: ['Dashboard', 'Check-in / Check-out', 'Utilization'] },
          { key: 'util', name: 'Utilization', formula: `Utilization = (service time + ${lunch} min lunch) ÷ ${workH} hours`, plain: `Worked out for each route on each day it ran: on-site time plus a ${lunch}-minute lunch ("service + lunch"), compared with a ${workH}-hour day ("hours counted" = ${workH} h × days worked). Over several days or routes, every worked route-day adds its lunch and its ${workH} hours. Above 100% means the day ran past ${workH} hours.`, example: `5 hours on site → (300 + ${lunch}) ÷ ${workH * 60} = ${exUtil}%.`, where: ['Dashboard', 'Technician Utilization'] },
          { key: 'colors', name: 'Utilization colors', formula: 'Green ≥ 60% · Amber 40–60% · Red < 40%', plain: 'Used on dashboard tiles, progress bars and badges.', example: '72% → green, 45% → amber, 30% → red.', where: ['Dashboard', 'Technician Utilization'] },
          { key: 'span', name: 'Day span', formula: 'Day span = last check-out − first check-in', plain: 'How long the route\'s working day lasted, from the first arrival to the last departure.', example: 'First in 7:30 AM, last out 3:30 PM → 8 hours.', where: ['Check-in / Check-out'] },
          { key: 'servicepct', name: 'Service % of day', formula: 'Service % = on-site time ÷ day span', plain: 'Share of the working day spent at customers. Idle time = day span − on-site time.', example: '6 hours on site in an 8-hour span → 75%, 2 hours idle.', where: ['Check-in / Check-out'] },
          { key: 'stopsday', name: 'Average stops per day', formula: 'Stops per day = stops ÷ days worked', plain: 'Only days with at least one stop count as days worked.', example: '90 stops over 9 working days → 10 per day.', where: ['Stops per Technician', 'Dashboard'] },
        ],
      },
      {
        key: 'drive',
        title: 'Driving & idle time',
        summary: 'Uses Mapbox driving times between consecutive customers.',
        items: [
          { key: 'gap', name: 'Gap between stops', formula: 'Gap = next check-in − previous check-out', plain: 'Time between leaving one customer and arriving at the next, on the same route and day.', example: 'Left 10:00, arrived 10:35 → 35-minute gap.', where: ['Drive Time by Route', 'Service vs Drive Time'] },
          { key: 'driving', name: 'Driving time', formula: 'Driving time = Mapbox route time between the two addresses', plain: 'Calculated once per customer pair and saved, then reused.', example: 'Mapbox says 20 minutes between the two addresses.', where: ['Distances / Driving Time', 'Drive Time by Route'] },
          { key: 'idle', name: 'Extra / idle time', formula: 'Idle = gap − driving time (never below 0)', plain: 'Time between stops that is not explained by driving: waiting, breaks, paperwork.', example: '35-minute gap − 20 minutes driving → 15 minutes idle.', where: ['Drive Time by Route', 'Service vs Drive Time'] },
          { key: 'split', name: 'Service / drive / idle split', formula: 'Share = part ÷ (service + drive + idle)', plain: 'How the active day divides between working, driving and idle time.', example: '6 h service, 1 h drive, 1 h idle → 75% / 12.5% / 12.5%.', where: ['Service vs Drive Time', 'Dashboard'] },
          { key: 'payrollhours', name: 'Payroll hours', formula: 'Hours = service + driving + 60 min lunch per day', plain: 'Estimated paid hours per technician, from on-site time, Mapbox driving between stops and a 1-hour lunch for each day worked.', example: '6 h service + 1 h driving + 1 h lunch → 8 hours.', where: ['Payroll Hours'] },
        ],
      },
      {
        key: 'calendar',
        title: 'Dashboard calendar',
        summary: 'Rules for how each day looks on the route calendar.',
        items: [
          { key: 'tile', name: 'Day tile', formula: 'Tile = that day\'s stops, avg time, revenue and utilization', plain: 'Computed from the closed invoices of the selected route (or all routes) for that day. Click a day to see its invoices.', example: 'Oct 6: 45 stops, 32 min, $7,654.22, 76.8%.', where: ['Dashboard'] },
          { key: 'norecord', name: '"No record" days', formula: 'No record = a weekday before today with no closed invoices', plain: 'Weekends without work, today and future days stay blank. Saturday and Sunday columns appear only in months with weekend work.', example: 'Wednesday with no invoices → "No record". Empty Saturday → blank.', where: ['Dashboard'] },
          { key: 'openclose', name: 'Opening, closing & travel', formula: 'Opening = first check-in · Closing = last check-out · Travel = Σ Mapbox driving time between consecutive stops', plain: 'Shown on every day tile. With all routes selected, opening is the earliest check-in of any route, closing the latest check-out, and travel adds up every route\'s driving. Travel shows "—" until the driving times are synced on Distances / Driving Time.', example: 'First in 7:30 AM, last out 3:10 PM, 5 legs of 9 min → open 7:30 AM, close 3:10 PM, travel 45m.', where: ['Dashboard'] },
          { key: 'week', name: 'Week total', formula: 'Week utilization = Σ (service + lunch) ÷ Σ hours counted', plain: 'Revenue and stops are added up. Utilization uses the same formula as each day: all service + lunch time in the week divided by 8 hours for every route-day worked.', example: 'Five days of $1,000 → $5,000 week total.', where: ['Dashboard'] },
          { key: 'top', name: 'Top revenue day ★', formula: '★ = the day with the highest revenue in the month', plain: 'Marked with a star on the calendar.', example: 'Oct 6 had the most revenue → ★.', where: ['Dashboard'] },
        ],
      },
      {
        key: 'quality',
        title: 'Data quality checks',
        summary: 'How the BI spots and corrects problems in the source data.',
        items: [
          { key: 'stale', name: 'Out-of-date line items', formula: 'Stale = line items total ≠ invoice subtotal, or edited in RouteStar since last read', plain: 'Such invoices are re-read from RouteStar every night (and on demand from Closed Invoices). Revenue totals always use the subtotal, so they are correct even before the refresh.', example: 'Lines add up to $136, subtotal $68 → re-read from RouteStar.', where: ['Closed Invoices', 'Revenue by Category'] },
          { key: 'elapsed', name: 'Elapsed-time check', formula: 'Flag when |RouteStar elapsed − (check-out − check-in)| > 10 minutes', plain: 'Highlights stops where the recorded times don\'t agree with each other.', example: 'RouteStar says 60 min, times say 40 min → flagged.', where: ['Check-in / Check-out'] },
          { key: 'frequency', name: 'Line frequency', formula: 'Frequency = matching pricing line (same item name and price)', plain: 'Each invoice line is matched to the customer\'s pricing by item name and price to find how often it is billed.', example: 'Invoice line "400-W" at $100 matches pricing "Monthly" → monthly.', where: ['Item Frequency', 'Invoice details'] },
          { key: 'routeuser', name: 'Route user', formula: 'Route user = today\'s RouteStar user for that route', plain: 'Shown next to the route code. It is the current user, not proof of who did past work.', example: 'NRV1 · Frank Diaz.', where: ['Dashboard', 'Revenue by Route'] },
        ],
      },
      {
        key: 'cost',
        title: 'Payroll & cost',
        summary: 'Uses uploaded payroll (ADP) data.',
        items: [
          { key: 'labor', name: 'Labor cost', formula: 'Labor cost = rate × regular hours + rate × 1.5 × overtime hours + salary + bonus + commission', plain: 'Overtime is paid at 1.5× the hourly rate.', example: '$20 × 40 h + $30 × 5 h = $950.', where: ['Payroll Cost'] },
          { key: 'burden', name: 'Burdened cost', formula: 'Burdened cost = labor cost (or gross pay × 1.35 when not provided)', plain: 'Adds employer costs on top of pay.', example: '$1,000 gross → $1,350 burdened.', where: ['Payroll Cost'] },
          { key: 'laborstop', name: 'Labor cost per stop', formula: 'Labor cost per stop = labor cost ÷ stops', plain: 'What each stop costs in labor on that route.', example: '$950 ÷ 50 stops → $19 per stop.', where: ['Labor per Stop'] },
          { key: 'margin', name: 'Contribution margin', formula: 'Margin = revenue − labor − supplies − vehicle;  Margin % = margin ÷ revenue', plain: 'Estimated profit before overhead.', example: '$5,000 − $1,500 − $300 − $200 = $3,000 → 60%.', where: ['Route Profitability'] },
        ],
      },
    ],
  };
}

async function formulas(req, res) {
  res.json(buildEnvelope(catalogue()));
}

module.exports = { formulas, catalogue };
