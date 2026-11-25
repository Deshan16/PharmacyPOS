import { invoke } from "@tauri-apps/api/core";

export interface CurrentUser {
    user_name: string,
    role: "admin" | "pharmacist",
}

export function getCurrentUser(): Promise<CurrentUser | null> {
	return invoke<CurrentUser>("get_current_user");
}

export const isAdmin = (user: CurrentUser) => user.role === "admin";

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

export function login(formData: FormData): Promise<CurrentUser> {
	return invoke("login", { username: formData.get("username"), password: formData.get("password") });
}

export async function logout(): Promise<void> {
	await invoke("logout");
	window.location.href = "/index.html";
}