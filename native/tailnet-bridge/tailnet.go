// Package tailnetbridge is the Go side of Scraftie Music's embedded
// Tailscale node. It is compiled with gomobile bind into tailnet.aar
// and called from Kotlin (see modules/scraftie-tailnet).
//
// Design (userspace tsnet — no Android VPN slot, no second app):
//   - Start brings up an in-process Tailscale node (tsnet.Server).
//     Its state lives in a directory inside the app's private storage,
//     so the one-time sign-in survives restarts and the node comes
//     back automatically on app startup.
//   - Once the node is up, Start opens a TCP listener on
//     127.0.0.1:<random port> and forwards every connection through
//     the tunnel to the target (the Navidrome server, host:4533).
//   - The React Native side then talks plain HTTP to
//     http://127.0.0.1:<port> exactly as if it were the server —
//     API calls, cover art, and audio streams all flow through it.
//
// gomobile rules: exported functions take and return only string /
// int / bool / error. Structured results cross as JSON strings.
//
// SECURITY: there is deliberately NO auth-key parameter baked in at
// build time and no key in this source. If the node has never signed
// in, Status/Start report an AuthURL; the app opens it, the user
// signs in to their own tailnet once, and Tailscale persists the
// node state. An auth key hardcoded into an APK is a leaked key.
package tailnetbridge

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"sync"
	"time"

	"tailscale.com/tsnet"
)

var (
	mu        sync.Mutex
	server    *tsnet.Server
	listener  net.Listener
	proxyPort int
	target    string
	started   bool
)

// statusJSON is the only shape that crosses the gomobile boundary.
type statusJSON struct {
	Started   bool   `json:"started"`
	NeedsAuth bool   `json:"needsAuth"`
	AuthURL   string `json:"authURL,omitempty"`
	ProxyPort int    `json:"proxyPort,omitempty"`
	Target    string `json:"target,omitempty"`
	Error     string `json:"error,omitempty"`
}

func currentStatus(ctx context.Context) statusJSON {
	st := statusJSON{Started: started, ProxyPort: proxyPort, Target: target}
	if server == nil {
		return st
	}
	lc, err := server.LocalClient()
	if err != nil {
		st.Error = err.Error()
		return st
	}
	s, err := lc.Status(ctx)
	if err != nil {
		st.Error = err.Error()
		return st
	}
	if s.AuthURL != "" && s.BackendState != "Running" {
		st.NeedsAuth = true
		st.AuthURL = s.AuthURL
	}
	return st
}

func pollStatus() statusJSON {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	return currentStatus(ctx)
}

func isRunning() bool {
	if server == nil {
		return false
	}
	lc, err := server.LocalClient()
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	s, err := lc.Status(ctx)
	if err != nil {
		return false
	}
	return s.BackendState == "Running"
}

// Start brings the embedded node up and starts the local proxy.
// stateDir: app-private directory for Tailscale state (persist it).
// controlURL: e.g. https://controlplane.tailscale.com
// hostname: this device's name on the tailnet (e.g. scraftie-music).
// targetAddr: host:port to forward to (the Navidrome server).
// Returns a JSON status string.
//
// Flow: the engine is booted with Server.Start(), which returns
// immediately, and the node status is then polled. Server.Up() is
// deliberately NOT used: Up waits for the Running state, which a
// node that still needs its one-time sign-in can never reach, so Up
// would burn its whole context and report a timeout — hiding the
// AuthURL the app needs to show. Polling surfaces three outcomes:
//   - NeedsAuth + AuthURL: first run ever; the node stays alive in
//     the background waiting, the app shows the sign-in, and the
//     next Start call (after the user approves) finds it Running.
//   - Running: open the proxy listener (once) and report started.
//   - Neither within the wait window: report "still connecting";
//     the node keeps trying in the background and a later call
//     picks it up.
func Start(stateDir, controlURL, hostname, targetAddr string) (string, error) {
	mu.Lock()
	defer mu.Unlock()

	target = targetAddr

	if server == nil {
		// Tailscale's log machinery looks for a writable directory
		// and its fallback chain ends at /tmp, which does not exist
		// inside the Android app sandbox — left alone it can panic
		// while the node starts. Point it at a directory inside our
		// own state dir (TS_LOGS_DIR is only honored if the
		// directory already exists).
		logsDir := filepath.Join(stateDir, "logs")
		_ = os.MkdirAll(logsDir, 0o755)
		_ = os.Setenv("TS_LOGS_DIR", logsDir)

		srv := &tsnet.Server{
			Dir:        stateDir,
			ControlURL: controlURL,
			Hostname:   hostname,
			Ephemeral:  false,
		}
		server = srv
		if err := srv.Start(); err != nil {
			st := pollStatus()
			st.Error = err.Error()
			out, _ := json.Marshal(st)
			return string(out), nil
		}
	}

	deadline := time.Now().Add(25 * time.Second)
	for {
		st := pollStatus()
		if st.NeedsAuth {
			out, _ := json.Marshal(st)
			return string(out), nil
		}
		if isRunning() {
			break
		}
		if time.Now().After(deadline) {
			st.Error = "node is still connecting — try again in a moment"
			out, _ := json.Marshal(st)
			return string(out), nil
		}
		time.Sleep(500 * time.Millisecond)
	}

	if listener == nil {
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			return "", fmt.Errorf("proxy listen: %w", err)
		}
		listener = ln
		proxyPort = ln.Addr().(*net.TCPAddr).Port
		go acceptLoop(server, ln, targetAddr)
	}
	started = true

	out, _ := json.Marshal(pollStatus())
	return string(out), nil
}

// Status returns the current JSON status without changing anything.
func Status() string {
	mu.Lock()
	defer mu.Unlock()
	out, _ := json.Marshal(pollStatus())
	return string(out)
}

// Stop closes the proxy listener and the embedded node.
func Stop() error {
	mu.Lock()
	defer mu.Unlock()
	if listener != nil {
		_ = listener.Close()
		listener = nil
	}
	proxyPort = 0
	started = false
	if server != nil {
		err := server.Close()
		server = nil
		return err
	}
	return nil
}

func acceptLoop(srv *tsnet.Server, ln net.Listener, targetAddr string) {
	for {
		client, err := ln.Accept()
		if err != nil {
			return // listener closed
		}
		go handleConn(srv, client, targetAddr)
	}
}

func handleConn(srv *tsnet.Server, client net.Conn, targetAddr string) {
	defer client.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	remote, err := srv.Dial(ctx, "tcp", targetAddr)
	cancel()
	if err != nil {
		return
	}
	defer remote.Close()
	done := make(chan struct{}, 2)
	go func() { _, _ = io.Copy(remote, client); done <- struct{}{} }()
	go func() { _, _ = io.Copy(client, remote); done <- struct{}{} }()
	<-done
}
