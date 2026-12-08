/**
 * @fileoverview Frontend controller for the sales analytics dashboard.
 * Manages period navigation (daily, weekly, monthly, yearly), animated KPI counters,
 * staggered bar chart rendering, payment method split bars, and top-selling product tables.
 */


import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { formatMoney, formatQuantity, mustGet } from "../utilities";
import { getSalesSummary, SalesBucket, SalesRange, SalesSummary } from "./utility";
import { formatPeriod, toIso } from "./format";

await requireUser();

const page = mustGet<HTMLElement>(".sales_page");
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
const drawerCash = mustGet<HTMLSpanElement>("#drawer_cash");
const expensesTotal = mustGet<HTMLSpanElement>("#expenses_total");
const cashInHand = mustGet<HTMLSpanElement>("#cash_in_hand");
const drawerNet = mustGet<HTMLDivElement>(".drawer_net");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let range: SalesRange = "daily";
let anchor = new Date();        // any day inside the period being shown
let requestCounter = 0;         // so a slow old response can't overwrite a newer one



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
    renderSplit(new Decimal(summary.cash_total), new Decimal(summary.card_total), new Decimal(summary.qr_total));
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
 * Updates the cash / card / QR revenue totals and animates their proportional bar widths.
 *
 * @param cash - Net revenue collected via cash payments.
 * @param card - Net revenue collected via card payments.
 * @param qr - Net revenue collected via QR payments.
 */
function renderSplit(cash: Decimal, card: Decimal, qr: Decimal): void {
    const total = cash.plus(card).plus(qr);
    const percent = (part: Decimal) => (total.isZero() ? "0" : part.div(total).times(100).toFixed(1));
    cashTotal.textContent = formatMoney(cash);
    cardTotal.textContent = formatMoney(card);
    qrTotal.textContent = formatMoney(qr);
    cashBar.style.setProperty("--w", `${percent(cash)}%`);
    cardBar.style.setProperty("--w", `${percent(card)}%`);
    qrBar.style.setProperty("--w", `${percent(qr)}%`);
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
        void load();
    });
});

// a mouse wheel only scrolls up and down, so turn it into sideways scrolling over the hourly chart
chart.addEventListener("wheel", (event: WheelEvent) => {
    if (!chart.classList.contains("scrollable")) return;
    event.preventDefault();
    chart.scrollLeft += event.deltaY;
}, { passive: false });

prevButton.addEventListener("click", () => { anchor = shift(anchor, -1); void load(); });
nextButton.addEventListener("click", () => { anchor = shift(anchor, 1); void load(); });

// [end]=======================================[loading + controls]================================================================


void load(); // init