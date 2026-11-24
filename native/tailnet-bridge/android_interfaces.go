//go:build android

package tailnetbridge

/*
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#include <sys/socket.h>
*/
import "C"

import (
	"fmt"
	"net"
	"net/netip"
	"unsafe"

	"tailscale.com/net/netmon"
)

// Android's SELinux policy denies untrusted apps the NETLINK_ROUTE
// socket, so Go's net.Interfaces() — which Tailscale's network monitor
// calls while the node starts — dies with
// "route ip+net: netlinkrib: permission denied" and takes tsnet down
// with it. Tailscale provides netmon.RegisterInterfaceGetter exactly
// for this: an embedder-supplied way to enumerate interfaces.
//
// This getter enumerates interfaces through libc getifaddrs(3)
// instead. On Android's bionic libc (API 24+) getifaddrs is built on
// ioctl(SIOCGIFCONF) over a UDP socket — the same path Java's
// NetworkInterface.getNetworkInterfaces() takes — which the app
// sandbox is allowed to use. No netlink, no /proc, no VPN permission.
func init() {
	netmon.RegisterInterfaceGetter(androidInterfaces)
}

func androidInterfaces() ([]netmon.Interface, error) {
	// Prefer the stdlib where it works (it doesn't on modern Android,
	// but costs nothing to try); its Addrs() has the same netlink
	// problem, so addresses are re-fetched via getifaddrs either way.
	if ifs, err := net.Interfaces(); err == nil && len(ifs) > 0 {
		out := make([]netmon.Interface, len(ifs))
		for i := range ifs {
			out[i].Interface = &ifs[i]
			out[i].AltAddrs, _ = addrsFor(ifs[i].Name)
		}
		return out, nil
	}
	return getifaddrsInterfaces()
}

// ifaceAccum groups getifaddrs results: it returns one entry per
// (interface, address) pair; netmon wants one entry per interface.
type ifaceAccum struct {
	flags net.Flags
	addrs []net.Addr
}

func getifaddrsInterfaces() ([]netmon.Interface, error) {
	var head *C.struct_ifaddrs
	if rc, err := C.getifaddrs(&head); rc != 0 {
		return nil, fmt.Errorf("getifaddrs: %w", err)
	}
	defer C.freeifaddrs(head)

	byName := map[string]*ifaceAccum{}
	var order []string
	for ifa := head; ifa != nil; ifa = ifa.ifa_next {
		name := C.GoString(ifa.ifa_name)
		acc := byName[name]
		if acc == nil {
			acc = &ifaceAccum{flags: translateFlags(uint32(ifa.ifa_flags))}
			byName[name] = acc
			order = append(order, name)
		}
		if a := sockaddrToAddr(ifa.ifa_addr, ifa.ifa_netmask); a != nil {
			acc.addrs = append(acc.addrs, a)
		}
	}

	out := make([]netmon.Interface, 0, len(order))
	for _, name := range order {
		acc := byName[name]
		out = append(out, netmon.Interface{
			Interface: &net.Interface{Name: name, Flags: acc.flags},
			AltAddrs:  acc.addrs,
		})
	}
	return out, nil
}

func addrsFor(name string) ([]net.Addr, error) {
	var head *C.struct_ifaddrs
	if rc, err := C.getifaddrs(&head); rc != 0 {
		return nil, fmt.Errorf("getifaddrs: %w", err)
	}
	defer C.freeifaddrs(head)
	var addrs []net.Addr
	for ifa := head; ifa != nil; ifa = ifa.ifa_next {
		if C.GoString(ifa.ifa_name) != name {
			continue
		}
		if a := sockaddrToAddr(ifa.ifa_addr, ifa.ifa_netmask); a != nil {
			addrs = append(addrs, a)
		}
	}
	return addrs, nil
}

// translateFlags maps Linux IFF_* bits to Go's net.Flags.
func translateFlags(f uint32) net.Flags {
	var out net.Flags
	if f&C.IFF_UP != 0 {
		out |= net.FlagUp
	}
	if f&C.IFF_BROADCAST != 0 {
		out |= net.FlagBroadcast
	}
	if f&C.IFF_LOOPBACK != 0 {
		out |= net.FlagLoopback
	}
	if f&C.IFF_POINTOPOINT != 0 {
		out |= net.FlagPointToPoint
	}
	if f&C.IFF_MULTICAST != 0 {
		out |= net.FlagMulticast
	}
	if f&C.IFF_RUNNING != 0 {
		out |= net.FlagRunning
	}
	return out
}

// sockaddrToAddr converts an IPv4/IPv6 sockaddr plus its netmask into
// a *net.IPNet. Other families (e.g. AF_PACKET hardware addresses)
// return nil.
func sockaddrToAddr(sa, nm *C.struct_sockaddr) net.Addr {
	if sa == nil {
		return nil
	}
	switch sa.sa_family {
	case C.AF_INET:
		sin := (*C.struct_sockaddr_in)(unsafe.Pointer(sa))
		raw := (*[4]byte)(unsafe.Pointer(&sin.sin_addr))
		ip := netip.AddrFrom4(*raw)
		prefix := 32
		if nm != nil && nm.sa_family == C.AF_INET {
			mask := (*C.struct_sockaddr_in)(unsafe.Pointer(nm))
			prefix = countLeadingOnes((*[4]byte)(unsafe.Pointer(&mask.sin_addr))[:])
		}
		return &net.IPNet{IP: ip.AsSlice(), Mask: net.CIDRMask(prefix, 32)}
	case C.AF_INET6:
		sin := (*C.struct_sockaddr_in6)(unsafe.Pointer(sa))
		raw := (*[16]byte)(unsafe.Pointer(&sin.sin6_addr))
		ip := netip.AddrFrom16(*raw)
		prefix := 128
		if nm != nil && nm.sa_family == C.AF_INET6 {
			mask := (*C.struct_sockaddr_in6)(unsafe.Pointer(nm))
			prefix = countLeadingOnes((*[16]byte)(unsafe.Pointer(&mask.sin6_addr))[:])
		}
		return &net.IPNet{IP: ip.AsSlice(), Mask: net.CIDRMask(prefix, 128)}
	}
	return nil
}

func countLeadingOnes(mask []byte) int {
	ones := 0
	for _, b := range mask {
		if b == 0xff {
			ones += 8
			continue
		}
		for b&0x80 != 0 {
			ones++
			b <<= 1
		}
		break
	}
	return ones
}
