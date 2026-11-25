import Decimal from "decimal.js";
import { requireUser } from "../auth";
import { mustGet } from "../utilities";
import { getSalesSummary, SalesBucket, SalesRange, SalesSummary } from "./utility";
import { formatMoney, formatPeriod, formatQuantity, toIso } from "./format";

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

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let range: SalesRange = "daily";
let anchor = new Date();        // any day inside the period being shown
let requestCounter = 0;         // so a slow old response can't overwrite a newer one



// [start]=======================================[animation helpers]================================================================

/** Count a number up (or down) from what is on screen now to the new value. */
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

function render(summary: SalesSummary): void {
    periodLabel.textContent = formatPeriod(summary, range);
    prevButton.disabled = false;
    nextButton.disabled = summary.range_end >= toIso(new Date());   // can't go past today
    
    animateNumber(totalSales, new Decimal(summary.total_sales), formatMoney);
    animateNumber(orderCount, new Decimal(summary.order_count), (d) => d.toFixed(0));
    animateNumber(itemsSold, new Decimal(summary.items_sold), formatQuantity);
    animateNumber(avgOrder, new Decimal(summary.average_order), formatMoney);
    animateNumber(discountTotal, new Decimal(summary.discount_total), formatMoney);
    
    chartTitle.textContent = range === "daily" ? "Sales by hour" : "Sales by day";
    renderChart(visibleBuckets(summary.buckets));
    renderSplit(new Decimal(summary.cash_total), new Decimal(summary.card_total));
    renderTopProducts(summary);
}

/** A day has 24 hour buckets; show only the hours around the sales (at least 8 hours). */
function visibleBuckets(buckets: SalesBucket[]): SalesBucket[] {
    if (range !== "daily") return buckets;
    const busy = buckets.map((b, hour) => (new Decimal(b.total).isZero() ? -1 : hour)).filter((hour) => hour >= 0);
    if (busy.length === 0) return buckets.slice(8, 19);                        // no sales: show a normal shop day
    const first = busy[0];
    const last = Math.max(busy[busy.length - 1], Math.min(first + 7, 23));
    return buckets.slice(first, last + 1);
}

function renderChart(buckets: SalesBucket[]): void {
    chart.innerHTML = "";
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
}

function renderSplit(cash: Decimal, card: Decimal): void {
    const total = cash.plus(card);
    const percent = (part: Decimal) => (total.isZero() ? "0" : part.div(total).times(100).toFixed(1));
    cashTotal.textContent = formatMoney(cash);
    cardTotal.textContent = formatMoney(card);
    cashBar.style.setProperty("--w", `${percent(cash)}%`);     // the bars stay on the page, so the CSS animates the change
    cardBar.style.setProperty("--w", `${percent(card)}%`);
}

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

/** Move the date by one day, week or month. */
function shift(date: Date, direction: -1 | 1): Date {
    const d = new Date(date);
    if (range === "daily") d.setDate(d.getDate() + direction);
    else if (range === "weekly") d.setDate(d.getDate() + 7 * direction);
    else {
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

prevButton.addEventListener("click", () => { anchor = shift(anchor, -1); void load(); });
nextButton.addEventListener("click", () => { anchor = shift(anchor, 1); void load(); });

// [end]=======================================[loading + controls]================================================================


void load(); // init