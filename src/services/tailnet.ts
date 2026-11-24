import { requireNativeModule } from 'expo-modules-core';

import { NAVIDROME_PORT } from '@/config/navidrome-server';
import {
  EMBEDDED_NODE_AUTO_START,
  EMBEDDED_NODE_HOSTNAME,
  EMBEDDED_NODE_STATE_DIR,
  TAILSCALE_CONTROL_URL,
  TAILSCALE_SERVER_HOSTNAME,
} from '@/config/tailscale-server';
import {
  setTailnetStatus,
  type TailnetStatus,
} from './tailnet-state';

interface NativeTailnet {
  startNode(
    controlURL: string,
    hostname: string,
    stateDirName: string,
    targetAddr: string,
  ): Promise<string>;
  nodeStatus(): Promise<string>;
  stopNode(): Promise<void>;
}

function nativeModule(): NativeTailnet | null {
  try {
    return requireNativeModule<NativeTailnet>('ScraftieTailnet');
  } catch {
    // Native module absent: this build has no embedded node
    // (e.g. the AAR has not been built yet, or running in Expo Go).
    return null;
  }
}

function parseStatus(json: string): TailnetStatus {
  try {
    return JSON.parse(json) as TailnetStatus;
  } catch {
    return { started: false, needsAuth: false, error: 'Unparseable node status' };
  }
}

/**
 * Start the embedded Tailscale node. Called on app startup when
 * EMBEDDED_NODE_AUTO_START is set in the Tailscale server file.
 *
 * Returns the node status. Three normal outcomes:
 * - started + proxyPort: tunnel is up, app talks via 127.0.0.1 proxy
 * - needsAuth + authURL: first run ever — user opens authURL once
 *   and signs in to their tailnet; after that this never appears again
 * - native module unavailable: build without the embedded node;
 *   the app falls back to reaching the server address directly
 *   (works when the system Tailscale app is on, or on the home LAN
 *   if the name resolves there — otherwise it just won't connect)
 */
export async function startTailnet(): Promise<TailnetStatus> {
  const native = nativeModule();
  if (!native) {
    const status: TailnetStatus = {
      started: false,
      needsAuth: false,
      error: 'Embedded Tailscale not built into this app build',
    };
    setTailnetStatus(status);
    return status;
  }
  try {
    const json = await native.startNode(
      TAILSCALE_CONTROL_URL,
      EMBEDDED_NODE_HOSTNAME,
      EMBEDDED_NODE_STATE_DIR,
      `${TAILSCALE_SERVER_HOSTNAME}:${NAVIDROME_PORT}`,
    );
    const status = parseStatus(json);
    setTailnetStatus(status);
    return status;
  } catch (e) {
    const status: TailnetStatus = {
      started: false,
      needsAuth: false,
      error: e instanceof Error ? e.message : 'Embedded node failed to start',
    };
    setTailnetStatus(status);
    return status;
  }
}

export async function refreshTailnetStatus(): Promise<TailnetStatus> {
  const native = nativeModule();
  if (!native) return startTailnet();
  const status = parseStatus(await native.nodeStatus());
  setTailnetStatus(status);
  return status;
}

export async function stopTailnet(): Promise<void> {
  const native = nativeModule();
  if (native) await native.stopNode();
  setTailnetStatus({ started: false, needsAuth: false });
}

export { EMBEDDED_NODE_AUTO_START };
