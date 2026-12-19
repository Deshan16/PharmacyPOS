/** Limits shared by the form, the tables and the daily limit. Keep in step with the backend. */

import Decimal from "decimal.js";

/** The bill type that needs a company, an invoice number and a credit period. Same text as the form's option and the backend. */
export const CREDIT_BILL = "Credit bill";
export const NOTE_MAX = 2000;
export const NAME_MAX = 400;
export const CHECK_NUMBER_MAX = 30;
export const CREDIT_PERIOD_MAX = 3650;
export const CHECKS_MAX = 50;
export const PRICE_MAX = new Decimal("99999999.99");
