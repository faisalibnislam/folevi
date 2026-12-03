package proxy

import (
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// TrustedProxies are the addresses of reverse proxies in front of folevid (a NAS's own reverse proxy, nginx,
// Caddy, cloudflared). Only a request whose direct peer is one of them may name the visitor's address in
// X-Forwarded-For or X-Real-IP; from anyone else those headers are ignored.
type TrustedProxies []netip.Prefix

// LoopbackKeyword in the list stands for 127.0.0.0/8 and ::1.
const LoopbackKeyword = "loopback"

// MaxTrustedProxies bounds the list.
const MaxTrustedProxies = 64

// ParseTrustedProxies reads entries such as "192.168.1.10", "10.0.0.0/8", "fd00::/8" or "loopback". Blank
// entries are skipped. A prefix that covers every address (0.0.0.0/0, ::/0) is refused: it would let any
// visitor choose its own address.
func ParseTrustedProxies(entries []string) (TrustedProxies, error) {
	var out TrustedProxies
	n := 0
	for _, raw := range entries {
		e := strings.TrimSpace(raw)
		if e == "" {
			continue
		}
		n++
		if n > MaxTrustedProxies {
			return nil, fmt.Errorf("trustedProxies: at most %d entries", MaxTrustedProxies)
		}
		if strings.EqualFold(e, LoopbackKeyword) {
			out = append(out, netip.MustParsePrefix("127.0.0.0/8"), netip.MustParsePrefix("::1/128"))
			continue
		}
		if strings.Contains(e, "/") {
			p, err := netip.ParsePrefix(e)
			if err != nil {
				return nil, fmt.Errorf("trustedProxies: %q is not an address range such as 10.0.0.0/8", e)
			}
			if p.Addr().Is4In6() && p.Bits() >= 96 {
				p = netip.PrefixFrom(p.Addr().Unmap(), p.Bits()-96)
			}
			if p.Bits() == 0 {
				return nil, fmt.Errorf("trustedProxies: %q would trust every address", e)
			}
			out = append(out, p.Masked())
			continue
		}
		a, err := netip.ParseAddr(e)
		if err != nil || a.Zone() != "" {
			return nil, fmt.Errorf("trustedProxies: %q is not an IP address, a range or %q", e, LoopbackKeyword)
		}
		a = a.Unmap()
		out = append(out, netip.PrefixFrom(a, a.BitLen()))
	}
	return out, nil
}

// NormalizeTrustedProxies checks entries and returns them trimmed, without blanks, for storing.
func NormalizeTrustedProxies(entries []string) ([]string, error) {
	if _, err := ParseTrustedProxies(entries); err != nil {
		return nil, err
	}
	out := []string{}
	for _, e := range entries {
		if e = strings.TrimSpace(e); e != "" {
			if strings.EqualFold(e, LoopbackKeyword) {
				e = LoopbackKeyword
			}
			out = append(out, e)
		}
	}
	return out, nil
}

// Contains says whether a is one of the trusted proxies.
func (t TrustedProxies) Contains(a netip.Addr) bool {
	if !a.IsValid() {
		return false
	}
	a = a.Unmap().WithZone("")
	for _, p := range t {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// parseHop reads one X-Forwarded-For or X-Real-IP entry: "203.0.113.7", "2001:db8::1", "[2001:db8::1]:443"
// or "203.0.113.7:51234". Anything else (a name, "unknown", an obfuscated RFC 7239 id) is not valid.
func parseHop(s string) netip.Addr {
	s = strings.Trim(strings.TrimSpace(s), `"`)
	if s == "" || len(s) > 64 {
		return netip.Addr{}
	}
	if a, err := netip.ParseAddr(s); err == nil && a.Zone() == "" {
		return a.Unmap()
	}
	if host, _, err := net.SplitHostPort(s); err == nil {
		if a, err := netip.ParseAddr(host); err == nil && a.Zone() == "" {
			return a.Unmap()
		}
	}
	return netip.Addr{}
}

// ClientAddress works out the visitor's address for r and the forwarding chain to pass on.
//
// When the direct peer is not a trusted proxy (or none are set), it is the peer, and forwarded headers are
// ignored: a visitor cannot choose its address. When the peer is trusted, X-Forwarded-For is read from the
// right, skipping trusted proxies, and the first address that is not one of them is the visitor; with no
// X-Forwarded-For, X-Real-IP is used. If an entry cannot be read before an untrusted one is found, the last
// trusted hop is used instead (the trusted proxy wrote something unusable, so the visitor is unknown, but
// never chosen by the visitor). If every entry is trusted, the leftmost is used.
//
// chain is the X-Forwarded-For value to send upstream before the peer is appended: the visitor followed by
// the trusted hops between it and the peer (empty when forwarded headers were ignored).
func ClientAddress(r *http.Request, trusted TrustedProxies) (client string, chain []string) {
	peer := parseHop(remoteIP(r.RemoteAddr))
	if !peer.IsValid() {
		return remoteIP(r.RemoteAddr), nil
	}
	if len(trusted) == 0 || !trusted.Contains(peer) {
		return peer.String(), nil
	}
	var hops []string
	for _, v := range r.Header.Values("X-Forwarded-For") {
		hops = append(hops, strings.Split(v, ",")...)
	}
	if len(hops) == 0 {
		if a := parseHop(r.Header.Get("X-Real-Ip")); a.IsValid() {
			return a.String(), []string{a.String()}
		}
		return peer.String(), nil
	}
	if len(hops) > 32 {
		// More hops than any real chain: only the rightmost ones can matter.
		hops = hops[len(hops)-32:]
	}
	var seen []string // trusted hops, right to left
	for i := len(hops) - 1; i >= 0; i-- {
		a := parseHop(hops[i])
		if !a.IsValid() {
			break
		}
		if !trusted.Contains(a) {
			return a.String(), append([]string{a.String()}, reverse(seen)...)
		}
		seen = append(seen, a.String())
	}
	if len(seen) == 0 {
		return peer.String(), nil
	}
	// Either all hops are trusted (use the leftmost) or an unreadable entry stopped us (use the last trusted
	// hop read): both are the last element of seen.
	last := seen[len(seen)-1]
	return last, reverse(seen)
}

func reverse(s []string) []string {
	out := make([]string, len(s))
	for i, v := range s {
		out[len(s)-1-i] = v
	}
	return out
}
