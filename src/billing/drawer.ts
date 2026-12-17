import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { mustGet } from "../utilities";
import { createPopup } from "./popups";
import { logout } from "../auth";
import { invoke } from "@tauri-apps/api/core";

const drawer = mustGet<HTMLDivElement>("#drawer");

const drawerPopup = createPopup(drawer, {
    dismissible: true,
    openClass: "open",
    onOpen: () => {
        drawer.setAttribute("aria-hidden", "false");
        void refreshBadges();
        setInterval(() => void refreshBadges(), 5 * 60_000);
    },
    onClose: () => drawer.setAttribute("aria-hidden", "true"),
});

const logoutPopup = createPopup(mustGet<HTMLDivElement>("#logout_confirm"));

export function initDrawer(): void {
    mustGet<HTMLButtonElement>("#menu_btn").addEventListener("click", () => drawerPopup.open());
    mustGet<HTMLButtonElement>("#drawer_close").addEventListener("click", () => drawerPopup.close());
    
    drawer.querySelectorAll<HTMLButtonElement>(".drawer_item").forEach((btn) => {
        const label = btn.getAttribute("data-label")!;
        const url = btn.getAttribute("data-url")!;
        const title = btn.getAttribute("data-title")!;
        btn.addEventListener("click", () => openWindow(label, url, title));
        drawerPopup.close();
    });
    
    mustGet<HTMLButtonElement>("#logout_btn").addEventListener("click", () => {
        drawerPopup.close();
        logoutPopup.open();
    });
    
    mustGet<HTMLButtonElement>("#logout_stay").addEventListener("click", () => logoutPopup.close());
    mustGet<HTMLButtonElement>("#logout_confirm_yes").addEventListener("click", logout);
}

async function openWindow(label: string, url: string, title: string): Promise<void> {
    const existing = await WebviewWindow.getByLabel(label);
    if (existing) {
        await existing.setFocus();
        return;
    }
    
    const win = new WebviewWindow(label, { url, title, width: 1000, height: 650, center: true });
    win.once("tauri://error", (event) => console.error(`Failed to open ${label}`, event));
}

function setBadge(label: string, count: number): void {
    const item = mustGet<HTMLButtonElement>(`.drawer_item[data-label="${label}"]`);
    let badge = item.querySelector<HTMLSpanElement>(".drawer_badge");
    if (!badge) {
        badge = document.createElement("span");
        badge.className = "drawer_badge";
        item.append(badge);
    }
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.hidden = count === 0;
}

async function refreshBadges(): Promise<void> {
    try {
        const [expired, low, cheques] = await Promise.all([
            invoke<{ current_stock: string }[]>("generate_expired_list", { text: "" }),
            invoke<unknown[]>("generate_reorder_list", { text: "" }),
            // admin only, so pharmacists get 0
            invoke<number>("count_due_checks").catch(() => 0),
        ]);
        const expiredCount = expired.filter((b) => Number(b.current_stock) > 0).length;

        setBadge("expired", expiredCount);
        setBadge("reorder", low.length);
        setBadge("expense", cheques);
        mustGet<HTMLButtonElement>("#menu_btn")
            .classList.toggle("has_alert", expiredCount + low.length + cheques > 0);
    } catch (e) {
        console.error("Failed to load drawer badges", e);
    }
}