package com.quecian.scraftiemusic.tailnet

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import tailnetbridge.Tailnetbridge

/**
 * Thin Kotlin bridge over the gomobile-built tailnet.aar.
 *
 * The Go library (native/tailnet-bridge) does the real work: it runs
 * the userspace Tailscale node and the localhost proxy. This module
 * only exposes Start / Status / Stop to TypeScript and resolves the
 * app-private state directory.
 *
 * All functions return the Go side's JSON status string as-is:
 * { started, needsAuth, authURL?, proxyPort?, target?, error? }
 */
class ScraftieTailnetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ScraftieTailnet")

    AsyncFunction("startNode") { controlURL: String, hostname: String, stateDirName: String, targetAddr: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("No Android context available")
      val stateDir = File(context.filesDir, stateDirName)
      if (!stateDir.exists()) stateDir.mkdirs()
      Tailnetbridge.start(stateDir.absolutePath, controlURL, hostname, targetAddr)
    }

    AsyncFunction("nodeStatus") {
      Tailnetbridge.status()
    }

    AsyncFunction("stopNode") {
      Tailnetbridge.stop()
    }
  }
}
