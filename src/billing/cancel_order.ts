import { mustGet } from "../utilities";
import { cart } from "./cart";
import { createPopup } from "./popups";

const cancelPopup = createPopup(mustGet("#cancel_confirm"), { dismissible: true });

export function initCancelOrder(): void {
    mustGet<HTMLButtonElement>("#cancel_order").addEventListener("click", () => cancelPopup.open());
    mustGet<HTMLButtonElement>("#confirm_no").addEventListener("click", () => cancelPopup.close());
    mustGet<HTMLButtonElement>("#confirm_yes").addEventListener("click", () => {
        cart.clear();
        cancelPopup.close()
    });
}