/**
 * NAVIDROME SERVER — its own file, per DeGarrius's design.
 *
 * Everything about the Navidrome service lives here and nowhere else.
 * It is built from the Tailscale server's address (see
 * tailscale-server.ts) because Navidrome is reached through the
 * tailnet — there is no public address for it in this app.
 */

import { TAILSCALE_SERVER_HOSTNAME } from './tailscale-server';

/** Navidrome's port on the server. */
export const NAVIDROME_PORT = 4533;

/** Scheme used to reach Navidrome over the tailnet. */
export const NAVIDROME_SCHEME = 'http';

/**
 * The one and only server address this app talks to.
 * Hardcoded: the login screen never asks for a server again.
 */
export const NAVIDROME_SERVER_URL = `${NAVIDROME_SCHEME}://${TAILSCALE_SERVER_HOSTNAME}:${NAVIDROME_PORT}`;

/**
 * Login session lifetime for Navidrome: one week after the last
 * activity. Using the app slides the window forward; a full week
 * of inactivity ends the session and the stored token is wiped.
 */
export const NAVIDROME_SESSION_INACTIVITY_MS = 7 * 24 * 60 * 60 * 1000;
