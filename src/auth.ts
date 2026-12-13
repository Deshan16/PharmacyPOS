/**
 * @fileoverview Frontend authentication and session management utilities.
 * Wraps Tauri login, logout, and session-check commands, provides role helpers,
 * and enforces page-level access control and admin UI visibility.
 */


import { invoke } from "@tauri-apps/api/core";

/**
 * Represents the currently authenticated user returned by the Tauri backend.
 */
export interface CurrentUser {
    /** Unique ID of the signed-in user. */
	user_id: number,
    /** username of the signed-in user. */
    username: string,
    /** The person's real name; `null` for an account that has none saved yet. */
    full_name: string | null,
    /** Assigned authorization role determining access permissions. */
    role: "admin" | "pharmacist",
}

/**
 * Retrieves the currently authenticated user from the backend session state.
 *
 * @returns A promise resolving to the active {@link CurrentUser}, or `null` if no user is signed in.
 */
export function getCurrentUser(): Promise<CurrentUser | null> {
	return invoke<CurrentUser>("get_current_user");
}

/**
 * Checks whether the given user has administrator privileges.
 *
 * @param user - Authenticated {@link CurrentUser} object to inspect.
 * @returns `true` if `user.role` is `"admin"`; otherwise `false`.
 */
export const isAdmin = (user: CurrentUser) => user.role === "admin";

/**
 * Ensures an authenticated user session exists before allowing page execution.
 *
 * Redirects to `../index.html` and returns a never-resolving promise if no user is logged in.
 * When a non-admin user is signed in, hides all DOM elements marked with `[data-admin-only]`.
 *
 * @returns A promise resolving to the authenticated {@link CurrentUser}.
 */
export async function requireUser(): Promise<CurrentUser> {
	const user = await getCurrentUser();
	if (!user) {
		window.location.href = "../index.html";
		return new Promise<never>(() => {});
	}
	if (!isAdmin(user))
		document.querySelectorAll<HTMLElement>('[data-admin-only]').forEach((element) => element.hidden = true);
	return user;
}

/**
 * Authenticates a user against the backend using credentials from a login form.
 *
 * @param formData - {@link FormData} instance containing `"username"` and `"password"` fields.
 * @returns A promise resolving to the newly authenticated {@link CurrentUser}.
 * @throws Rejects if credentials are invalid or the backend authentication query fails.
 */
export function login(formData: FormData): Promise<CurrentUser> {
	return invoke("login", { username: formData.get("username"), password: formData.get("password") });
}

/**
 * Ends the active user session on the backend and redirects the tauri app to `/index.html`.
 *
 * @returns A promise that resolves once the backend session is cleared.
 */
export async function logout(): Promise<void> {
	await invoke("logout");
	window.location.href = "/index.html";
}