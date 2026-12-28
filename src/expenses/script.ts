/** Entry point of the Expenses window: checks who is logged in, then starts each part. */

import { isAdmin, requireUser } from "../auth";
import { mustGet } from "../utilities";
import { initDueDialog } from "./due/day_dialog";
import { initDailyLimit, loadSettings } from "./daily_limit";
import { updateCreditHint } from "./form/credit";
import { initExpenseForm } from "./form/expense_form";
import { formatDay } from "./format";
import { forgetExpanded } from "./list/expense_table";
import { initRowMenu } from "./list/row_menu";
import { initPeriodBar, reload, showToday } from "./period";
import { initSearch } from "./search";

const user = await requireUser();
if (!isAdmin(user)) {
    document.body.textContent = "Only an admin can manage expenses.";
    await new Promise<never>(() => {});
}

mustGet<HTMLElement>("#today_hint").textContent =
    `Recorded for today, ${formatDay(new Date())}, by ${user.full_name?.trim() || user.username}`;

initExpenseForm(showToday);
initRowMenu(reload, forgetExpanded);
initDailyLimit();
initPeriodBar();
initDueDialog();
initSearch();
updateCreditHint();
await loadSettings();
void reload();
