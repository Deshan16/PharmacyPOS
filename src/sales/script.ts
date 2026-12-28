/**
 * @fileoverview Frontend controller for the sales analytics dashboard.
 * Manages period navigation (daily, weekly, monthly, yearly), animated KPI counters,
 * staggered bar chart rendering, payment method split bars, and top-selling product tables.
 */


import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { formatMoney, formatQuantity, mustGet } from "../utilities";
import { getProfitSummary, getSalesSummary, ProfitBucket, ProfitSummary, SalesBucket, SalesRange, SalesSummary } from "./utility";
import { formatPeriod, toIso } from "./format";

await requireUser();

const page = mustGet<HTMLElement>("#sales_view");
const profitPage = mustGet<HTMLElement>("#profit_view");
const viewButtons = document.querySelectorAll<HTMLButtonElement>(".view_btn");
const tabs = document.querySelectorAll<HTMLButtonElement>(".tab");
const periodLabel = mustGet<HTMLSpanElement>("#period_label");
const prevButton = mustGet<HTMLButtonElement>("#period_prev");
const nextButton = mustGet<HTMLButtonElement>("#period_next");

const totalSales = mustGet<HTMLSpanElement>("#total_sales");
const orderCount = mustGet<HTMLSpanElement>("#order_count");
const itemsSold = mustGet<HTMLSpanElement>("#items_sold");
const avgOrder = mustGet<HTMLSpanElement>("#avg_order");
const discountTotal = mustGet<HTMLSpanElement>("#discount_total");

const chart = mustGet<HTMLDivElement>("#sales_chart");
const chartTitle = mustGet<HTMLHeadingElement>("#chart_title");
const cashTotal = mustGet<HTMLSpanElement>("#cash_total");
const cardTotal = mustGet<HTMLSpanElement>("#card_total");
const cashBar = mustGet<HTMLDivElement>("#cash_bar");
const cardBar = mustGet<HTMLDivElement>("#card_bar");
const topProducts = mustGet<HTMLTableSectionElement>("#top_products");
const emptyMessage = mustGet<HTMLParagraphElement>("#empty");

const qrTotal = mustGet<HTMLSpanElement>("#qr_total");
const qrBar = mustGet<HTMLDivElement>("#qr_bar");
const onlineTotal = mustGet<HTMLSpanElement>("#online_total");
const onlineBar = mustGet<HTMLDivElement>("#online_bar");
const drawerCash = mustGet<HTMLSpanElement>("#drawer_cash");
const expensesTotal = mustGet<HTMLSpanElement>("#expenses_total");
const cashInHand = mustGet<HTMLSpanElement>("#cash_in_hand");
const drawerNet = mustGet<HTMLDivElement>(".drawer_net");

const netCard = mustGet<HTMLDivElement>("#net_card");
const netProfit = mustGet<HTMLSpanElement>("#net_profit");
const profitSales = mustGet<HTMLSpanElement>("#profit_sales");
const profitCashExpenses = mustGet<HTMLSpanElement>("#profit_cash_expenses");
const profitCheques = mustGet<HTMLSpanElement>("#profit_cheques");
const profitChart = mustGet<HTMLDivElement>("#profit_chart");
const profitChartTitle = mustGet<HTMLSpanElement>("#profit_chart_title");
const profitLegend = mustGet<HTMLDivElement>(".profit_legend");
const calcSales = mustGet<HTMLSpanElement>("#calc_sales");
const calcCash = mustGet<HTMLSpanElement>("#calc_cash");
const calcCheques = mustGet<HTMLSpanElement>("#calc_cheques");
const calcNet = mustGet<HTMLSpanElement>("#calc_net");
const calcNetRow = mustGet<HTMLDivElement>("#calc_net_row");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let view: "sales" | "profit" = "sales";
let range: SalesRange = "daily";
let anchor = new Date();        // any day inside the period being shown
let requestCounter = 0;         // so a slow old response can't overwrite a newer one
let profitRequestCounter = 0;   // same, for the profit view



// [start]=======================================[animation helpers]================================================================

/**
 * Smoothly animates a numeric KPI element from its previously rendered value to `to`
 * using a cubic ease-out curve.
 *
 * Cancels any in-flight animation on the same element via a timestamp token in `dataset.animation`
 * and skips animation immediately if `reducedMotion` is enabled or the value is unchanged.
 *
 * @param el - Target DOM element whose text content will be updated.
 * @param to - Target {@link Decimal} value to animate toward.
 * @param format - Formatter function applied to intermediate and final values.
 * @param duration - Animation duration in milliseconds (defaults to `700`).
 */
function animateNumber(el: HTMLElement, to: Decimal, format: (value: Decimal) => string, duration = 700): void {
    const from = Number(el.dataset.value ?? "0");
    const target = to.toNumber();
    el.dataset.value = String(target);
    
    const token = String(performance.now());
    el.dataset.animation = token;                    // a newer animation on this element cancels this one
    
    if (reducedMotion || from === target) {
        el.textContent = format(to);
        return;
    }
    
    const startTime = performance.now();
    const step = (now: number): void => {
        if (el.dataset.animation !== token) return;
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);    // fast at first, slow at the end
        el.textContent = progress < 1 ? format(new Decimal(from + (target - from) * eased)) : format(to);
        if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

// [end]=========================================[animation helpers]================================================================

// [start]=======================================[rendering]================================================================
/**
 * Updates all dashboard UI sections with data from a {@link SalesSummary} response,
 * including navigation button states, animated KPI cards, the sales chart, payment split,
 * and the top-selling products table.
 *
 * @param summary - Aggregated sales data for the active reporting period.
 */
function render(summary: SalesSummary): void {
    periodLabel.textContent = formatPeriod(summary, range);
    prevButton.disabled = false;
    nextButton.disabled = summary.range_end >= toIso(new Date());   // can't go past today
    
    animateNumber(totalSales, new Decimal(summary.total_sales), formatMoney);
    animateNumber(orderCount, new Decimal(summary.order_count), (d) => d.toFixed(0));
    animateNumber(itemsSold, new Decimal(summary.items_sold), formatQuantity);
    animateNumber(avgOrder, new Decimal(summary.average_order), formatMoney);
    animateNumber(discountTotal, new Decimal(summary.discount_total), formatMoney);
    
    chartTitle.textContent = range === "daily" ? "Sales by hour" : range === "yearly" ? "Sales by month" : "Sales by day";
    renderChart(summary.buckets);
    renderSplit(new Decimal(summary.cash_total), new Decimal(summary.card_total), new Decimal(summary.qr_total), new Decimal(summary.online_total));
    renderDrawer(summary);
    renderTopProducts(summary);
}

/**
 * Renders the vertical bar chart for time-series sales buckets with staggered CSS fill animations.
 *
 * Enables horizontal scrolling for 24-hour `"daily"` charts and automatically scrolls to the
 * first hour containing sales (defaulting to 08:00 if no sales occurred).
 *
 * @param buckets - Chronological list of {@link SalesBucket} items to plot.
 */
function renderChart(buckets: SalesBucket[]): void {
    chart.innerHTML = "";
    chart.classList.toggle("scrollable", range === "daily");
    const totals = buckets.map((b) => new Decimal(b.total));
    const max = totals.reduce((m, t) => Decimal.max(m, t), new Decimal(0));
    const fills: HTMLDivElement[] = [];
    
    buckets.forEach((bucket, i) => {
        const bar = document.createElement("div");
        bar.className = "bar";
        bar.title = `${bucket.full_label}: ${formatMoney(totals[i])}`;
        
        const track = document.createElement("div");
        track.className = "bar_track";
        
        const fill = document.createElement("div");
        fill.className = "bar_fill";
        fill.style.setProperty("--h", "0%");                       // start flat
        fill.style.setProperty("--d", reducedMotion ? "0ms" : `${i * 25}ms`);   // each bar starts a little later
        fills.push(fill);
        
        const label = document.createElement("span");
        label.className = "bar_label";
        label.textContent = bucket.label;
        
        track.appendChild(fill);
        bar.append(track, label);
        chart.appendChild(bar);
    });
    
    void chart.offsetHeight;      // make the browser draw the flat bars first, so the next change animates
    fills.forEach((fill, i) => {
        const percent = max.isZero() ? "0" : totals[i].div(max).times(100).toFixed(1);
        fill.style.setProperty("--h", `${percent}%`);
    });
    
    // open the hourly chart at the first hour with sales (or 8 AM on an empty day)
    chart.scrollLeft = 0;
    if (range === "daily") {
        const firstSale = totals.findIndex((total) => !total.isZero());
        const bar = chart.children[firstSale === -1 ? 8 : firstSale] as HTMLElement | undefined;
        if (bar) chart.scrollLeft = Math.max(0, bar.offsetLeft - 20);
    }
}

/**
 * Updates the cash / card / QR / online revenue totals and animates their proportional bar widths.
 *
 * @param cash - Net revenue collected via cash payments.
 * @param card - Net revenue collected via card payments.
 * @param qr - Net revenue collected via QR payments.
 * @param online - Net revenue collected via online payments.
 */
function renderSplit(cash: Decimal, card: Decimal, qr: Decimal, online: Decimal): void {
    const total = cash.plus(card).plus(qr).plus(online);
    const percent = (part: Decimal) => (total.isZero() ? "0" : part.div(total).times(100).toFixed(1));
    cashTotal.textContent = formatMoney(cash);
    cardTotal.textContent = formatMoney(card);
    qrTotal.textContent = formatMoney(qr);
    onlineTotal.textContent = formatMoney(online);
    cashBar.style.setProperty("--w", `${percent(cash)}%`);
    cardBar.style.setProperty("--w", `${percent(card)}%`);
    qrBar.style.setProperty("--w", `${percent(qr)}%`);
    onlineBar.style.setProperty("--w", `${percent(online)}%`);
}

/**
 * Shows the cash drawer: cash sales, expenses paid from cash, and what is left (cash sales - expenses).
 * The "Cash in hand" value turns red when it is negative.
 *
 * @param summary - Sales summary containing `cash_total`, `expenses_total` and `cash_in_hand`.
 */
function renderDrawer(summary: SalesSummary): void {
    const net = new Decimal(summary.cash_in_hand);
    animateNumber(drawerCash, new Decimal(summary.cash_total), formatMoney);
    animateNumber(expensesTotal, new Decimal(summary.expenses_total), formatMoney);
    animateNumber(cashInHand, net, formatMoney);
    drawerNet.classList.toggle("negative", net.isNegative());
}

/**
 * Populates the top-selling products table with ranked rows and staggered entrance delays,
 * or displays the empty-state message when no products were sold in the period.
 *
 * @param summary - Sales summary containing the `top_products` list.
 */
function renderTopProducts(summary: SalesSummary): void {
    topProducts.innerHTML = "";
    emptyMessage.hidden = summary.top_products.length > 0;
    
    summary.top_products.forEach((product, i) => {
        const row = topProducts.insertRow();
        row.style.setProperty("--d", reducedMotion ? "0ms" : `${i * 40}ms`);
        row.insertCell().textContent = String(i + 1);
        row.insertCell().textContent = product.product;
        
        const quantityCell = row.insertCell();
        quantityCell.className = "num";
        quantityCell.textContent = formatQuantity(new Decimal(product.quantity));
        
        const revenueCell = row.insertCell();
        revenueCell.className = "num";
        revenueCell.textContent = formatMoney(new Decimal(product.revenue));
    });
}

// [end]=========================================[rendering]================================================================


// [start]=======================================[profit view]================================================================
/**
 * Renders the profit view: headline cards, the calculation breakdown and the net profit chart.
 *
 * Net profit = total sales (cash + card + QR + online) - cash expenses - cheques due.
 *
 * @param summary - Profit summary for the active reporting period.
 */
function renderProfit(summary: ProfitSummary): void {
    const net = new Decimal(summary.net_profit);
    periodLabel.textContent = formatPeriod({ range_start: summary.range_start, range_end: summary.range_end } as SalesSummary, range);
    prevButton.disabled = false;
    nextButton.disabled = summary.range_end >= toIso(new Date());
    
    animateNumber(netProfit, net, formatMoney);
    animateNumber(profitSales, new Decimal(summary.total_sales), formatMoney);
    animateNumber(profitCashExpenses, new Decimal(summary.cash_expenses), formatMoney);
    animateNumber(profitCheques, new Decimal(summary.cheques_due), formatMoney);
    netCard.classList.toggle("negative", net.isNegative());
    
    animateNumber(calcSales, new Decimal(summary.total_sales), formatMoney);
    animateNumber(calcCash, new Decimal(summary.cash_expenses), formatMoney);
    animateNumber(calcCheques, new Decimal(summary.cheques_due), formatMoney);
    animateNumber(calcNet, net, formatMoney);
    calcNetRow.classList.toggle("negative", net.isNegative());
    
    profitChart.classList.toggle("breakdown", range === "daily");
    profitLegend.hidden = range === "daily";           // the daily bars are labelled, so no key is needed
    if (range === "daily") {
        profitChartTitle.textContent = "Daily breakdown";
        renderBreakdownChart(new Decimal(summary.total_sales), new Decimal(summary.cash_expenses), new Decimal(summary.cheques_due), net);
    } else {
        profitChartTitle.textContent = range === "yearly" ? "Net profit by month" : "Net profit by day";
        renderProfitChart(summary.buckets);
    }
}

/**
 * Renders the net profit chart. Profit bars grow up from a zero line in green, losses grow
 * down from it in red, so one chart shows both.
 *
 * @param buckets - Chronological {@link ProfitBucket} items to plot.
 */
function renderProfitChart(buckets: ProfitBucket[]): void {
    profitChart.innerHTML = "";
    profitChart.classList.toggle("scrollable", buckets.length > 14);
    const nets = buckets.map((b) => new Decimal(b.net_profit));
    const maxUp = nets.reduce((m, n) => Decimal.max(m, n), new Decimal(0));
    const maxDown = nets.reduce((m, n) => Decimal.max(m, n.negated()), new Decimal(0));
    const span = maxUp.plus(maxDown);
    const zero = span.isZero() ? "100" : maxUp.div(span).times(100).toFixed(2);   // zero line, % from the top
    const fills: { fill: HTMLDivElement, percent: string }[] = [];
    
    buckets.forEach((bucket, i) => {
        const net = nets[i];
        const bar = document.createElement("div");
        bar.className = "pbar";
        bar.title = `${bucket.full_label}\nSales: ${formatMoney(new Decimal(bucket.sales))}\n`
            + `Cash expenses: ${formatMoney(new Decimal(bucket.cash_expenses))}\n`
            + `Cheques due: ${formatMoney(new Decimal(bucket.cheques_due))}\n`
            + `Net profit: ${formatMoney(net)}`;
        
        const track = document.createElement("div");
        track.className = "pbar_track";
        track.style.setProperty("--zero", `${zero}%`);
        
        const fill = document.createElement("div");
        fill.className = net.isNegative() ? "pbar_fill neg" : "pbar_fill pos";
        fill.style.setProperty("--h", "0%");
        fill.style.setProperty("--d", reducedMotion ? "0ms" : `${i * 25}ms`);
        fills.push({ fill, percent: span.isZero() ? "0" : net.abs().div(span).times(100).toFixed(1) });
        
        const label = document.createElement("span");
        label.className = "pbar_label";
        label.textContent = bucket.label;
        
        track.appendChild(fill);
        bar.append(track, label);
        profitChart.appendChild(bar);
    });
    
    void profitChart.offsetHeight;
    fills.forEach(({ fill, percent }) => fill.style.setProperty("--h", `${percent}%`));
    profitChart.scrollLeft = profitChart.scrollWidth;      // open on the most recent bars
}

/**
 * Draws one day as a waterfall: total sales, then the cash expenses and the cheques due
 * stepping down from it, ending at the net profit (green above zero, red below).
 *
 * @param sales - Total sales of the day.
 * @param cash - Cash expenses paid that day.
 * @param cheques - Cheques falling due that day.
 * @param net - `sales - cash - cheques`.
 */
function renderBreakdownChart(sales: Decimal, cash: Decimal, cheques: Decimal, net: Decimal): void {
    profitChart.innerHTML = "";
    profitChart.classList.remove("scrollable");
    const afterCash = sales.minus(cash);
    const zero = new Decimal(0);
    // each bar spans from one value to another: sales and net start at zero, the expenses float
    const steps = [
        { label: "Sales", cls: "c-sales", from: zero, to: sales, value: sales },
        { label: "Cash expenses", cls: "c-cash", from: sales, to: afterCash, value: cash },
        { label: "Cheques due", cls: "c-cheque", from: afterCash, to: net, value: cheques },
        { label: "Net profit", cls: net.isNegative() ? "c-loss" : "c-profit", from: zero, to: net, value: net },
    ];
    const values = steps.flatMap((step) => [step.from, step.to]);
    const top = values.reduce((m, v) => Decimal.max(m, v), zero);
    const bottom = values.reduce((m, v) => Decimal.min(m, v), zero);
    const span = top.minus(bottom);
    const fromTop = (v: Decimal) => (span.isZero() ? 100 : top.minus(v).div(span).times(100).toNumber());   // % from the top
    const fills: { fill: HTMLDivElement, height: number }[] = [];
    
    steps.forEach((step, i) => {
        const bar = document.createElement("div");
        bar.className = "pbar";
        bar.title = `${step.label}: ${formatMoney(step.value)}`;
        
        const track = document.createElement("div");
        track.className = "pbar_track";
        track.style.setProperty("--zero", `${fromTop(zero)}%`);
        
        const upper = Decimal.max(step.from, step.to);
        const lower = Decimal.min(step.from, step.to);
        const fill = document.createElement("div");
        fill.className = `pbar_fill float ${step.cls}`;
        fill.style.setProperty("--top", `${fromTop(upper)}%`);
        fill.style.setProperty("--h", "0%");
        fill.style.setProperty("--d", reducedMotion ? "0ms" : `${i * 90}ms`);
        fills.push({ fill, height: fromTop(lower) - fromTop(upper) });
        
        const label = document.createElement("span");
        label.className = "pbar_label";
        label.textContent = step.label;
        const amount = document.createElement("span");
        amount.className = "pbar_value";
        amount.textContent = formatMoney(step.value);
        
        track.appendChild(fill);
        bar.append(track, label, amount);
        profitChart.appendChild(bar);
    });
    
    void profitChart.offsetHeight;
    fills.forEach(({ fill, height }) => fill.style.setProperty("--h", `${height}%`));
    profitChart.scrollLeft = 0;
}

/**
 * Fetches the profit summary for the current `range` and `anchor` date and renders it.
 * Stale responses are discarded with `profitRequestCounter`.
 */
async function loadProfit(): Promise<void> {
    const thisRequest = ++profitRequestCounter;
    profitPage.classList.add("loading");
    try {
        const summary = await getProfitSummary(range, toIso(anchor));
        if (thisRequest !== profitRequestCounter) return;
        renderProfit(summary);
    } catch (err) {
        if (thisRequest === profitRequestCounter) alert(err);
    } finally {
        if (thisRequest === profitRequestCounter) profitPage.classList.remove("loading");
    }
}

/** Loads whichever view is showing. */
function reload(): void {
    if (view === "profit") void loadProfit();
    else void load();
}

// [end]=========================================[profit view]================================================================


// [start]=======================================[loading + controls]================================================================
/**
 * Fetches the sales summary for the current `range` and `anchor` date and renders the dashboard.
 *
 * Uses `requestCounter` to discard stale responses if the user switches tabs or dates rapidly.
 */
async function load(): Promise<void> {
    const thisRequest = ++requestCounter;
    page.classList.add("loading");
    try {
        const summary = await getSalesSummary(range, toIso(anchor));
        if (thisRequest !== requestCounter) return;
        render(summary);
    } catch (err) {
        if (thisRequest === requestCounter) alert(err);
    } finally {
        if (thisRequest === requestCounter) page.classList.remove("loading");
    }
}

/**
 * Returns a new {@link Date} shifted backward (`-1`) or forward (`1`) by one reporting period
 * according to the active `range`.
 *
 * Normalizes monthly and yearly shifts to the 1st of the month/year to prevent calendar rollover
 * bugs (e.g., Jan 31 + 1 month overflowing into March, or Feb 29 + 1 year overflowing).
 *
 * @param date - Anchor date to shift from.
 * @param direction - `-1` for the previous period, or `1` for the next period.
 * @returns A new {@link Date} falling inside the adjacent period.
 */
function shift(date: Date, direction: -1 | 1): Date {
    const d = new Date(date);
    if (range === "daily") d.setDate(d.getDate() + direction);
    else if (range === "weekly") d.setDate(d.getDate() + 7 * direction);
    else if (range === "yearly") {
        d.setMonth(0, 1);                       // 1 Jan, so "29 Feb + 1 year" can't overflow
        d.setFullYear(d.getFullYear() + direction);
    }
    else if (range === "monthly") {
        d.setDate(1);                          // avoids "31 Jan + 1 month" landing in March
        d.setMonth(d.getMonth() + direction);
    }
    return d;
}

tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
        range = tab.getAttribute("data-range") as SalesRange;
        tabs.forEach((t) => {
            const active = t === tab;
            t.classList.toggle("active", active);
            t.setAttribute("aria-selected", String(active));
        });
        reload();
    });
});

// a mouse wheel only scrolls up and down, so turn it into sideways scrolling over the hourly chart
chart.addEventListener("wheel", (event: WheelEvent) => {
    if (!chart.classList.contains("scrollable")) return;
    event.preventDefault();
    chart.scrollLeft += event.deltaY;
}, { passive: false });

prevButton.addEventListener("click", () => { anchor = shift(anchor, -1); reload(); });
nextButton.addEventListener("click", () => { anchor = shift(anchor, 1); reload(); });

// Sales / Profit switch: the period tabs and date are shared, only the content changes
viewButtons.forEach((button) => {
    button.addEventListener("click", () => {
        view = button.dataset.view as "sales" | "profit";
        viewButtons.forEach((b) => {
            const active = b === button;
            b.classList.toggle("active", active);
            b.setAttribute("aria-selected", String(active));
        });
        page.hidden = view !== "sales";
        profitPage.hidden = view !== "profit";
        reload();
    });
});

// [end]=======================================[loading + controls]================================================================


void load(); // init