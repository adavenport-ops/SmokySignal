"use server";

import { cookies } from "next/headers";
import {
  CONTRAST_COOKIE,
  TIME_FORMAT_COOKIE,
  type ContrastMode,
  type TimeFormat,
} from "@/lib/user-prefs";
import { PALETTE_COOKIE } from "@/lib/radar-palettes";
import { HOME_STATE_COOKIE, parseHomeState } from "@/lib/states";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

// No revalidatePath here. Setting a cookie in a Server Action already
// clears the client router cache and re-renders the current page, and the
// pages that show these prefs read them on the client (html[data-hour12],
// body[data-contrast]) or are dynamic. revalidatePath("/", "layout") also
// purged every ISR page and cached KV read site-wide on each tap, for
// anyone who posted the form.

/** Persist the rider's 24h/12h pref. Pages read it on the client from
 *  html[data-hour12] (root layout pre-paint script), not on the server. */
export async function setTimeFormatAction(formData: FormData): Promise<void> {
  const raw = formData.get("format");
  const next: TimeFormat = raw === "12" ? "12" : "24";
  cookies().set({
    name: TIME_FORMAT_COOKIE,
    value: next,
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
    httpOnly: false,
  });
}

/** Persist the rider's home state. Only a populated state sticks; anything
 *  else (a hand-edited form, a state not lit yet) stores Washington. */
export async function setHomeStateAction(formData: FormData): Promise<void> {
  const raw = formData.get("state");
  const next = parseHomeState(typeof raw === "string" ? raw : null);
  cookies().set({
    name: HOME_STATE_COOKIE,
    value: next,
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
    httpOnly: false,
  });
}

/** Persist contrast variant. Same cookie pattern as time format. */
export async function setContrastAction(formData: FormData): Promise<void> {
  const raw = formData.get("contrast");
  const next: ContrastMode = raw === "high" ? "high" : "normal";
  cookies().set({
    name: CONTRAST_COOKIE,
    value: next,
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
    httpOnly: false,
  });
}

/** Clear every server-readable preference cookie. Pairs with the
 *  client-side localStorage clear in ResetPreferencesButton — together
 *  they restore a fresh-install state for the rider. */
export async function resetPreferenceCookiesAction(): Promise<void> {
  const jar = cookies();
  jar.delete(TIME_FORMAT_COOKIE);
  jar.delete(CONTRAST_COOKIE);
  jar.delete(PALETTE_COOKIE);
  jar.delete(HOME_STATE_COOKIE);
}
