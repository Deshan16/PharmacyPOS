import { mustGet } from "../utilities"

export interface Popup {
    open(): void,
    close(): void,
    isOpen(): boolean
}

export interface PopupOptions {
    dismissible?: boolean,
    openClass?: string,
    onOpen?: () => void,
    onClose?: () => void
}

const overlay = mustGet<HTMLDivElement>(".overlay");
const stack: { popup: Popup, dismissible: boolean }[] = [];

export function createPopup(element: HTMLElement, options: PopupOptions = {}): Popup {
    const setVisible = (visible: boolean) => {
        if (options.openClass) element.classList.toggle(options.openClass, visible);
        else element.hidden = !visible;
    }
    
    const popup: Popup = {
        open(): void {
            if (popup.isOpen()) return;
            setVisible(true);
            stack.push({ popup, dismissible: options.dismissible ?? false });
            syncOverlay();
            options.onOpen?.();
        },
        close() {
            const index = stack.findIndex((entry) => entry.popup === popup);
            if (index === -1) return;
            stack.splice(index, 1);
            setVisible(false);
            syncOverlay();
            options.onClose?.();
        },
        isOpen: ()=> stack.some((entry) => entry.popup === popup)
    }
    
    return popup;
}

function syncOverlay(): void {
    overlay.classList.toggle("active", stack.length > 0);
}

function closeTop(): void {
    const top = stack[stack.length - 1];
    if (top?.dismissible) top.popup.close();
}

export function initPopup(): void {
    overlay.addEventListener("click", closeTop);
    document.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Escape") closeTop();
    });
}