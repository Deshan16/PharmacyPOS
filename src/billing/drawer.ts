import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { mustGet } from "../utilities";
import { createPopup } from "./popups";
import { logout } from "../auth";

const drawer = mustGet<HTMLDivElement>("#drawer");

const drawerPopup = createPopup(drawer, {
    dismissible: true,
    openClass: "open",
    onOpen: () => drawer.setAttribute("aria-hidden", "false"),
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