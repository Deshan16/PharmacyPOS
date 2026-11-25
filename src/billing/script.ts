import { requireUser } from "../auth";
import { addRow, initBillingTable } from "./billing_table";
import { initBottomBar } from "./bottom_bar";
import { initCancelOrder } from "./cancel_order";
import { initCheckout } from "./checkout/view";
import { initDrawer } from "./drawer";
import { initPopup } from "./popups";
import { initSearch } from "./search";

await requireUser();


initPopup();
initBillingTable();
initSearch({ onPick: addRow });
initBottomBar();
initCheckout();
initCancelOrder();
initDrawer();