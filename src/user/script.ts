/**
 * @fileoverview Frontend controller for the administrator user-management page.
 * Handles admin-only access verification, live credential validation against
 * backend constraints, new user creation, and rendering the registered users table.
 */


import { invoke } from "@tauri-apps/api/core";
import { CurrentUser, isAdmin, requireUser } from "../auth";
import { mustGet } from "../utilities";


/**
 * Supported user authorization roles in the application.
 */
type Role = "admin" | "pharmacist";

/**
 * Payload sent to the backend `add_user` command when registering a new user account.
 */
interface NewUser {
    /** The person's real name (1–100 characters), shown on receipts and expense lists. */
    full_name: string,
    /** Unique login username (3–32 characters: letters, numbers, `.`, `_`, or `-`). */
    username: string,
    /** Plaintext password (8–128 characters, must differ from `username`). */
    password: string,
    /** Authorization role assigned to the new account. */
    role: Role,
}

const user = await requireUser();
if (!isAdmin(user)) {
    // this page is for admins only (the backend refuses non admins anyway): stop here
    document.body.textContent = "Only an admin can manage users.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#user_form");
const fullNameInput = mustGet<HTMLInputElement>("#full_name");
const nameInput = mustGet<HTMLInputElement>("#user_name");
const roleSelect = mustGet<HTMLSelectElement>("#role");
const passwordInput = mustGet<HTMLInputElement>("#password");
const confirmInput = mustGet<HTMLInputElement>("#confirm_password");
const toggleButton = mustGet<HTMLButtonElement>("#toggle_password");
const submitButton = mustGet<HTMLButtonElement>("#submit_user");
const formMessage = mustGet<HTMLParagraphElement>("#form_msg");
const usersBody = mustGet<HTMLTableSectionElement>("#users_body");
const userCount = mustGet<HTMLSpanElement>("#user_count");
const usersEmpty = mustGet<HTMLParagraphElement>("#users_empty");

const errors = {
    fullName: mustGet<HTMLElement>("#err_full_name"),
    name: mustGet<HTMLElement>("#err_user_name"),
    password: mustGet<HTMLElement>("#err_password"),
    confirm: mustGet<HTMLElement>("#err_confirm"),
};

const FULL_NAME_MAX = 100;
const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const NAME_MIN = 3;
const NAME_MAX = 32;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

let saving = false;


/* ---------- backend ---------- */

/**
 * Invokes the backend `add_user` command to create a new user account.
 *
 * @param newUser - {@link NewUser} payload containing validated username, password, and role.
 * @returns A promise that resolves once the user is persisted in the database.
 * @throws Rejects if the caller is not an admin, the username is taken, or the database update fails.
 */
function addUser(newUser: NewUser): Promise<void> {
    return invoke("add_user", { user: newUser });
}

/**
 * Invokes the backend `get_all_users` command to retrieve all registered user accounts.
 *
 * @returns A promise resolving to an array of {@link CurrentUser} records.
 * @throws Rejects if the caller is not an admin or the database query fails.
 */
function listUsers(): Promise<CurrentUser[]> {
    return invoke<CurrentUser[]>("get_all_users");
}


/* ---------- validation (the same rules as users.rs) ---------- */

/**
 * Counts Unicode code points in `text`, matching Rust's `str::chars().count()`
 * so multi-byte characters (such as emojis) count as a single character.
 *
 * @param text - String whose Unicode character length should be measured.
 * @returns Number of Unicode code points in `text`.
 */
const length = (text: string): number => Array.from(text).length;

/**
 * Validates the person's full name: required, at most `FULL_NAME_MAX` characters.
 *
 * @param fullName - Trimmed full name candidate to validate.
 * @returns A validation error message, or `null` if `fullName` is valid.
 */
function fullNameProblem(fullName: string): string | null {
    if (fullName === "") return "Enter the full name";
    if (length(fullName) > FULL_NAME_MAX) return `Full name must be ${FULL_NAME_MAX} characters at most`;
    return null;
}

/**
 * Validates a proposed username against length (`NAME_MIN`..=`NAME_MAX`) and allowed-character rules.
 *
 * @param name - Trimmed username candidate to validate.
 * @returns A validation error message, or `null` if `name` is valid.
 */
function nameProblem(name: string): string | null {
    if (length(name) < NAME_MIN || length(name) > NAME_MAX) return `User name must be ${NAME_MIN} to ${NAME_MAX} characters`;
    if (!NAME_PATTERN.test(name)) return "User name can only have letters, numbers, . _ and -";
    return null;
}

/**
 * Validates a proposed password against length constraints (`PASSWORD_MIN`..=`PASSWORD_MAX`)
 * and ensures it does not match the username (case-insensitively).
 *
 * @param password - Raw password candidate to validate.
 * @param name - Trimmed username used to prevent identical username/password pairs.
 * @returns A validation error message, or `null` if `password` is valid.
 */
function passwordProblem(password: string, name: string): string | null {
    if (length(password) < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`;
    if (length(password) > PASSWORD_MAX) return `Password can be at most ${PASSWORD_MAX} characters`;
    if (password.toLowerCase() === name.toLowerCase()) return "Password cannot be the same as the user name";
    return null;
}

/**
 * Verifies that the confirmation password matches the primary password input.
 *
 * @param password - Primary password value.
 * @param confirm - Confirmation password value.
 * @returns `"Passwords do not match"` if they differ, or `null` if they match.
 */
function confirmProblem(password: string, confirm: string): string | null {
    return password === confirm ? null : "Passwords do not match";
}

/**
 * Displays or clears an inline validation error message and `.invalid` styling for a form field.
 *
 * @param input - Target `<input>` element to toggle invalid styling on.
 * @param errorEl - Element displaying the field's error text.
 * @param message - Error message to show, or `null` to hide and clear the error.
 */
function setFieldError(input: HTMLInputElement, errorEl: HTMLElement, message: string | null): void {
    errorEl.hidden = message === null;
    errorEl.textContent = message ?? "";
    input.classList.toggle("invalid", message !== null);
}

/**
 * Evaluates live input values and toggles the `.ok` class on checklist items in `#rules`
 * (`name`, `length`, and `match`) as the admin types.
 */
function updateRules(): void {
    const name = nameInput.value.trim();
    const ruleState: Record<string, boolean> = {
        full: fullNameProblem(fullNameInput.value.trim()) === null,
        name: nameProblem(name) === null,
        length: length(passwordInput.value) >= PASSWORD_MIN,
        match: passwordInput.value !== "" && passwordInput.value === confirmInput.value,
    };
    document.querySelectorAll<HTMLLIElement>("#rules li").forEach((li) => {
        li.classList.toggle("ok", ruleState[li.dataset.rule ?? ""] === true);
    });
}

/**
 * Validates all user creation form fields, displays any field-level error messages,
 * and focuses the first invalid input.
 *
 * @returns A sanitized {@link NewUser} payload if all fields pass validation, or `null` otherwise.
 */
function validateForm(): NewUser | null {
    const fullName = fullNameInput.value.trim();
    const name = nameInput.value.trim();
    const password = passwordInput.value;
    
    const fullNameError = fullNameProblem(fullName);
    const nameError = nameProblem(name);
    const passwordError = passwordProblem(password, name);
    const confirmError = confirmProblem(password, confirmInput.value);
    
    setFieldError(fullNameInput, errors.fullName, fullNameError);
    setFieldError(nameInput, errors.name, nameError);
    setFieldError(passwordInput, errors.password, passwordError);
    setFieldError(confirmInput, errors.confirm, confirmError);
    
    if (fullNameError) fullNameInput.focus();
    else if (nameError) nameInput.focus();
    else if (passwordError) passwordInput.focus();
    else if (confirmError) confirmInput.focus();
    
    if (fullNameError || nameError || passwordError || confirmError) return null;
    return { full_name: fullName, username: name, password: password, role: roleSelect.value as Role };
}


/* ---------- messages ---------- */
/**
 * Displays a status or error banner message above/below the user form.
 *
 * @param text - Message content to display.
 * @param isError - Applies error styling when `true`, or success styling when `false`.
 */
function showMessage(text: string, isError: boolean): void {
    formMessage.textContent = text;
    formMessage.classList.toggle("error", isError);
    formMessage.hidden = false;
}

/**
 * Hides the form status/error banner message.
 */
function clearMessage(): void {
    formMessage.hidden = true;
}

/**
 * Clears inline validation errors and `.invalid` styling across all user form inputs.
 */
function clearFieldErrors(): void {
    setFieldError(fullNameInput, errors.fullName, null);
    setFieldError(nameInput, errors.name, null);
    setFieldError(passwordInput, errors.password, null);
    setFieldError(confirmInput, errors.confirm, null);
}


/* ---------- users list ---------- */
/**
 * Fetches all registered users from the backend, updates the user count badge,
 * toggles the empty-state message, and renders each user with a role badge into `#users_body`.
 */
async function loadUsers(): Promise<void> {
    try {
        const users = await listUsers();
        usersBody.innerHTML = "";
        userCount.textContent = String(users.length);
        usersEmpty.hidden = users.length > 0;
        
        users.forEach((u) => {
            const row = usersBody.insertRow();
            row.insertCell().textContent = u.full_name ?? "-";       // old accounts may have none yet
            row.insertCell().textContent = u.username;
            
            const chip = document.createElement("span");
            chip.className = u.role === "admin" ? "role_chip admin" : "role_chip";
            chip.textContent = u.role;
            row.insertCell().appendChild(chip);
        });
    } catch (err) {
        showMessage(String(err), true);
    }
}


/* ---------- events ---------- */

// the rules tick while typing; old errors and messages go away as soon as the admin edits
form.addEventListener("input", () => {
    updateRules();
    clearMessage();
    clearFieldErrors();
});

toggleButton.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    confirmInput.type = show ? "text" : "password";
    toggleButton.textContent = show ? "Hide" : "Show";
    toggleButton.setAttribute("aria-pressed", String(show));
    toggleButton.setAttribute("aria-label", show ? "Hide password" : "Show password");
});

form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();                  // otherwise the page reloads
    if (saving) return;
    
    const newUser = validateForm();
    if (!newUser) return;
    
    saving = true;                           // a double click must not send the request twice
    submitButton.disabled = true;
    try {
        await addUser(newUser);
        form.reset();                        // the password is not kept anywhere
        passwordInput.type = "password";
        confirmInput.type = "password";
        toggleButton.textContent = "Show";
        updateRules();
        showMessage(`User ${newUser.username} (${newUser.full_name}) was added`, false);
        fullNameInput.focus();
        await loadUsers();
    } catch (err) {
        // e.g. "That user name is already taken". The fields stay filled so the admin can fix them.
        showMessage(String(err), true);
    } finally {
        saving = false;
        submitButton.disabled = false;
    }
});

updateRules();
void loadUsers();