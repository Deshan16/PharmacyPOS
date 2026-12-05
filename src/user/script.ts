import { invoke } from "@tauri-apps/api/core";
import { CurrentUser, isAdmin, requireUser } from "../auth";
import { mustGet } from "../utilities";

type Role = "admin" | "pharmacist";

/** Same shape the Rust `add_user` command receives. */
interface NewUser {
    username: string,
    password: string,
    role: Role,
}

const user = await requireUser();
if (!isAdmin(user)) {
    // this page is for admins only (the backend refuses non admins anyway): stop here
    document.body.textContent = "Only an admin can manage users.";
    await new Promise<never>(() => {});
}

const form = mustGet<HTMLFormElement>("#user_form");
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
    name: mustGet<HTMLElement>("#err_user_name"),
    password: mustGet<HTMLElement>("#err_password"),
    confirm: mustGet<HTMLElement>("#err_confirm"),
};

const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const NAME_MIN = 3;
const NAME_MAX = 32;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

let saving = false;


/* ---------- backend ---------- */

function addUser(newUser: NewUser): Promise<void> {
    return invoke("add_user", { user: newUser });
}

function listUsers(): Promise<CurrentUser[]> {
    return invoke<CurrentUser[]>("get_all_users");
}


/* ---------- validation (the same rules as users.rs) ---------- */

/** Length in characters, like Rust's `chars().count()` (an emoji counts as 1, not 2). */
const length = (text: string): number => Array.from(text).length;

function nameProblem(name: string): string | null {
    if (length(name) < NAME_MIN || length(name) > NAME_MAX) return `User name must be ${NAME_MIN} to ${NAME_MAX} characters`;
    if (!NAME_PATTERN.test(name)) return "User name can only have letters, numbers, . _ and -";
    return null;
}

function passwordProblem(password: string, name: string): string | null {
    if (length(password) < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`;
    if (length(password) > PASSWORD_MAX) return `Password can be at most ${PASSWORD_MAX} characters`;
    if (password.toLowerCase() === name.toLowerCase()) return "Password cannot be the same as the user name";
    return null;
}

function confirmProblem(password: string, confirm: string): string | null {
    return password === confirm ? null : "Passwords do not match";
}

/** Show (or clear) the red text and border of one field. */
function setFieldError(input: HTMLInputElement, errorEl: HTMLElement, message: string | null): void {
    errorEl.hidden = message === null;
    errorEl.textContent = message ?? "";
    input.classList.toggle("invalid", message !== null);
}

/** Tick the rules list while the admin types. */
function updateRules(): void {
    const name = nameInput.value.trim();
    const ruleState: Record<string, boolean> = {
        name: nameProblem(name) === null,
        length: length(passwordInput.value) >= PASSWORD_MIN,
        match: passwordInput.value !== "" && passwordInput.value === confirmInput.value,
    };
    document.querySelectorAll<HTMLLIElement>("#rules li").forEach((li) => {
        li.classList.toggle("ok", ruleState[li.dataset.rule ?? ""] === true);
    });
}

/**
 *  Check the whole form and show every problem.
 * @returns the clean values to send, or null when something is wrong.
 */
function validateForm(): NewUser | null {
    const name = nameInput.value.trim();
    const password = passwordInput.value;
    
    const nameError = nameProblem(name);
    const passwordError = passwordProblem(password, name);
    const confirmError = confirmProblem(password, confirmInput.value);
    
    setFieldError(nameInput, errors.name, nameError);
    setFieldError(passwordInput, errors.password, passwordError);
    setFieldError(confirmInput, errors.confirm, confirmError);
    
    if (nameError) nameInput.focus();
    else if (passwordError) passwordInput.focus();
    else if (confirmError) confirmInput.focus();
    
    if (nameError || passwordError || confirmError) return null;
    return { username: name, password: password, role: roleSelect.value as Role };
}


/* ---------- messages ---------- */

function showMessage(text: string, isError: boolean): void {
    formMessage.textContent = text;
    formMessage.classList.toggle("error", isError);
    formMessage.hidden = false;
}

function clearMessage(): void {
    formMessage.hidden = true;
}

function clearFieldErrors(): void {
    setFieldError(nameInput, errors.name, null);
    setFieldError(passwordInput, errors.password, null);
    setFieldError(confirmInput, errors.confirm, null);
}


/* ---------- users list ---------- */

async function loadUsers(): Promise<void> {
    try {
        const users = await listUsers();
        usersBody.innerHTML = "";
        userCount.textContent = String(users.length);
        usersEmpty.hidden = users.length > 0;
        
        users.forEach((u) => {
            const row = usersBody.insertRow();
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
        showMessage(`User ${newUser.username} was added`, false);
        nameInput.focus();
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