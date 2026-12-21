/** Settings window (admins only). For now: when and how often the cheque reminder shows. */

import { invoke } from "@tauri-apps/api/core";
import { isAdmin, requireUser } from "../auth";
import { mustGet } from "../utilities";

interface ReminderSettings {
    /** Minutes after midnight when reminders start each day. 0 means all day. */
    start_minute: number;
    repeat_minutes: number;
}

/** Quick picks for the start time, as minutes after midnight. */
const PRESETS = [18 * 60, 19 * 60, 19 * 60 + 30, 20 * 60, 21 * 60];
const REPEAT_CHOICES = [15, 30, 45, 60, 90, 120, 180];

const form = mustGet<HTMLFormElement>("#reminder_form");
const modeInputs = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="start_mode"]'));
const timeRow = mustGet<HTMLDivElement>("#time_row");
const timeInput = mustGet<HTMLInputElement>("#start_time");
const presetsBox = mustGet<HTMLDivElement>("#presets");
const repeatSelect = mustGet<HTMLSelectElement>("#repeat_minutes");
const summary = mustGet<HTMLParagraphElement>("#summary");
const message = mustGet<HTMLParagraphElement>("#settings_msg");
const saveButton = mustGet<HTMLButtonElement>("#save_button");

const clock = (minute: number): string =>
    `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** "8:00 PM" */
function clockText(minute: number): string {
    const hours = Math.floor(minute / 60);
    return `${hours % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

function repeatText(minutes: number): string {
    if (minutes < 60) return `${minutes} minutes`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const hourText = `${hours} hour${hours === 1 ? "" : "s"}`;
    return rest === 0 ? hourText : `${hourText} ${rest} minutes`;
}

const allDay = (): boolean => modeInputs.find((input) => input.checked)?.value === "all_day";

/** The chosen start in minutes after midnight, or `null` while the time box is empty. */
function startMinute(): number | null {
    if (allDay()) return 0;
    const [hours, minutes] = timeInput.value.split(":").map(Number);
    return timeInput.value === "" || Number.isNaN(hours) ? null : hours * 60 + minutes;
}

function refresh(): void {
    timeRow.hidden = allDay();
    const start = startMinute();
    presetsBox.querySelectorAll<HTMLButtonElement>(".preset").forEach((button) => {
        button.setAttribute("aria-pressed", String(start !== null && Number(button.dataset.minute) === start));
    });
    const every = repeatText(Number(repeatSelect.value));
    summary.textContent = start === null ? "Pick the time reminders should start."
        : allDay() ? `You will be reminded all day, then every ${every}, until all cheques are written.`
            : `You will be reminded from ${clockText(start)} each day, then every ${every}, until all cheques are written.`;
    saveButton.disabled = start === null;
    message.hidden = true;
}

function fill(settings: ReminderSettings): void {
    const choices = REPEAT_CHOICES.includes(settings.repeat_minutes)
        ? REPEAT_CHOICES : [...REPEAT_CHOICES, settings.repeat_minutes].sort((a, b) => a - b);
    repeatSelect.replaceChildren(...choices.map((minutes) => new Option(`${repeatText(minutes)}`, String(minutes))));
    repeatSelect.value = String(settings.repeat_minutes);

    const everyDay = settings.start_minute === 0;
    modeInputs.forEach((input) => { input.checked = (input.value === "all_day") === everyDay; });
    timeInput.value = clock(everyDay ? 20 * 60 : settings.start_minute);
    refresh();
}

function showMessage(text: string, isError: boolean): void {
    message.textContent = text;
    message.classList.toggle("error", isError);
    message.hidden = false;
}

async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const start = startMinute();
    if (start === null) return;

    saveButton.disabled = true;
    try {
        await invoke("update_reminder_settings", { startMinute: start, repeatMinutes: Number(repeatSelect.value) });
        showMessage("Saved. The new times apply from the next reminder check.", false);
    } catch (err) {
        showMessage(String(err), true);
    } finally {
        saveButton.disabled = startMinute() === null;
    }
}

const user = await requireUser();
if (!isAdmin(user)) {
    document.body.textContent = "Only an admin can change settings.";
    await new Promise<never>(() => {});
}

for (const minute of PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset";
    button.dataset.minute = String(minute);
    button.textContent = clockText(minute);
    button.addEventListener("click", () => {
        timeInput.value = clock(minute);
        refresh();
    });
    presetsBox.appendChild(button);
}
modeInputs.forEach((input) => input.addEventListener("change", refresh));
timeInput.addEventListener("input", refresh);
repeatSelect.addEventListener("change", refresh);
form.addEventListener("submit", (event) => void save(event));

try {
    fill(await invoke<ReminderSettings>("get_reminder_settings"));
} catch (err) {
    showMessage(String(err), true);
    saveButton.disabled = true;
}
