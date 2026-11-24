# Building the embedded Tailscale bridge (tailnet.aar)

This is a one-time-per-release native build. It needs a machine with
Go, gomobile, JDK 17, and the Android SDK/NDK — DeGarrius's Windows
machine with Android Studio installed qualifies after step 1.

## 1. Install Go + gomobile (Windows, PowerShell)

```powershell
winget install GoLang.Go
# close and reopen the terminal
go install golang.org/x/mobile/cmd/gomobile@latest
gomobile init
```

## 2. Build the AAR

```powershell
cd native\tailnet-bridge
go mod tidy
gomobile bind -target=android/arm64,android/amd64 -androidapi 24 -javapkg=com.quecian.scraftiemusic -o tailnet.aar .
```

## 3. Drop it into the Expo module

Copy `tailnet.aar` (and `tailnet-sources.jar` if produced) into:

```
modules\scraftie-tailnet\android\libs\
```

## 4. Build the app as usual

```powershell
cd ..\..
npx expo prebuild
npx expo run:android
```

## How it fits together

- `tailnet.go` — tsnet node + localhost proxy (this folder)
- `modules/scraftie-tailnet` — Expo module exposing the Go library
  to TypeScript as `ScraftieTailnet`
- `src/services/tailnet.ts` — app-side wrapper: starts the node on
  app startup, exposes the proxy base URL, and surfaces the one-time
  sign-in URL when the node has never authenticated
- `src/lib/subsonic.ts` — talks to `http://127.0.0.1:<proxyPort>`
  whenever the embedded node is up, so API calls, cover art, and
  streams all ride the tunnel

## Honest status

This bridge source has NOT been compiled or run on a device yet —
the machine that wrote it has no Go/Android toolchain. The first
`gomobile bind` + `expo run:android` on the Windows machine is the
real test. Expected first-run friction: gomobile/Go version pairing,
and tsnet API details if the pinned Tailscale version has drifted.
