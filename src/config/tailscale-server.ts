/**
 * TAILSCALE SERVER — its own file, per DeGarrius's design.
 *
 * Everything about the tailnet lives here and nowhere else:
 * which tailnet, which machine is the server, and how the embedded
 * Tailscale node in this app behaves.
 *
 * These are addresses and names, not credentials. No auth key or
 * secret is ever stored in this file (or anywhere in the app) —
 * the phone signs in once inside the app and Tailscale keeps its
 * own node state in the app's private storage.
 */

/** The server machine's full MagicDNS name. */
export const TAILSCALE_SERVER_HOSTNAME = 'scraftie.mongoose-minnow.ts.net';

/** The tailnet this app belongs to (the part after the machine name). */
export const TAILNET_NAME = 'mongoose-minnow.ts.net';

/** The server machine's short name on the tailnet. */
export const TAILSCALE_SERVER_NAME = 'scraftie';

/** Tailscale control server. Default SaaS control plane. */
export const TAILSCALE_CONTROL_URL = 'https://controlplane.tailscale.com';

/**
 * The name this phone appears under in the tailnet when the embedded
 * node joins. It is its own device — separate from the server and
 * from any other Tailscale install on the phone.
 */
export const EMBEDDED_NODE_HOSTNAME = 'scraftie-music';

/** The embedded node starts automatically when the app starts. */
export const EMBEDDED_NODE_AUTO_START = true;

/**
 * Where the embedded node keeps its Tailscale state, relative to the
 * app's private files directory. Persisted across restarts so the
 * one-time sign-in survives; wiped on logout / app data clear.
 */
export const EMBEDDED_NODE_STATE_DIR = 'tailscale-state';
