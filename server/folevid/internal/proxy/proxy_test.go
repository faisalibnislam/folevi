package proxy

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func upstream(t *testing.T, name string) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Upgrade") == "websocket" {
			c, err := websocket.Accept(w, r, nil)
			if err != nil {
				return
			}
			defer c.CloseNow()
			ctx := r.Context()
			for {
				typ, msg, err := c.Read(ctx)
				if err != nil {
					return
				}
				_ = c.Write(ctx, typ, append([]byte(name+":"+r.URL.Path+":"), msg...))
			}
		}
		w.Header().Set("X-Upstream", name)
		w.Header().Set("X-Seen-Path", r.URL.RequestURI())
		w.Header().Set("X-Seen-Host", r.Host)
		w.Header().Set("X-Seen-Proto", r.Header.Get("X-Forwarded-Proto"))
		w.Header().Set("X-Seen-For", r.Header.Get("X-Forwarded-For"))
		w.Header().Set("X-Seen-Real", r.Header.Get("X-Real-Ip"))
		w.Header().Set("X-Seen-Cf", r.Header.Get("Cf-Connecting-Ip"))
		w.Header().Set("X-Seen-True", r.Header.Get("True-Client-Ip"))
		body, _ := io.ReadAll(r.Body)
		_, _ = w.Write([]byte(name + " " + string(body)))
	}))
	t.Cleanup(s.Close)
	return s
}

func targets(t *testing.T) (*Targets, *httptest.Server) {
	web, cv, site := upstream(t, "web"), upstream(t, "convex"), upstream(t, "site")
	tg := &Targets{Web: mustParse(web.URL), Convex: mustParse(cv.URL), Site: mustParse(site.URL), Scheme: "http"}
	front := httptest.NewServer(New(tg))
	t.Cleanup(front.Close)
	return tg, front
}

func mustParse(s string) *url.URL { u, _ := url.Parse(s); return u }

func TestRoute(t *testing.T) {
	tg := &Targets{Web: mustParse("http://w"), Convex: mustParse("http://c"), Site: mustParse("http://s")}
	cases := []struct{ in, host, path string }{
		{"/", "w", "/"},
		{"/documents/x", "w", "/documents/x"},
		{"/convex", "c", "/"},
		{"/convex/", "c", "/"},
		{"/convex/api/1.0/sync", "c", "/api/1.0/sync"},
		{"/convex-site", "s", "/"},
		{"/convex-site/files/abc", "s", "/files/abc"},
		{"/convexity", "w", "/convexity"},
		{"/convex-sites/x", "w", "/convex-sites/x"},
		{"/setup", "w", "/setup"},
	}
	for _, c := range cases {
		u, p := Route(tg, c.in)
		if u.Host != c.host || p != c.path {
			t.Errorf("Route(%q) = %s %s, want %s %s", c.in, u.Host, p, c.host, c.path)
		}
	}
}

func TestProxyHTTP(t *testing.T) {
	_, front := targets(t)
	cases := []struct{ path, upstream, seen string }{
		{"/documents?x=1", "web", "/documents?x=1"},
		{"/convex/version", "convex", "/version"},
		{"/convex-site/api/auth/convex/jwks?a=b", "site", "/api/auth/convex/jwks?a=b"},
		{"/convex", "convex", "/"},
	}
	for _, c := range cases {
		resp, err := http.Post(front.URL+c.path, "text/plain", strings.NewReader("hi"))
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if got := resp.Header.Get("X-Upstream"); got != c.upstream {
			t.Errorf("%s went to %q, want %q", c.path, got, c.upstream)
		}
		if got := resp.Header.Get("X-Seen-Path"); got != c.seen {
			t.Errorf("%s arrived as %q, want %q", c.path, got, c.seen)
		}
		if string(body) != c.upstream+" hi" {
			t.Errorf("%s body %q", c.path, body)
		}
		if resp.Header.Get("X-Seen-Proto") != "http" || resp.Header.Get("X-Seen-For") == "" {
			t.Errorf("forwarded headers missing: %v", resp.Header)
		}
		if !strings.HasPrefix(resp.Header.Get("X-Seen-Host"), "127.0.0.1:") {
			t.Errorf("host header not kept: %q", resp.Header.Get("X-Seen-Host"))
		}
	}
}

// A visitor must not be able to choose the address the web server keys its sign-in rate limits on.
func TestProxyDropsClientAddressHeaders(t *testing.T) {
	_, front := targets(t)
	for _, path := range []string{"/api/auth/sign-in/email", "/convex-site/api/auth/sign-in/email", "/convex/version"} {
		req, _ := http.NewRequest(http.MethodPost, front.URL+path, strings.NewReader("hi"))
		req.Header.Set("X-Real-IP", "203.0.113.7")
		req.Header.Set("X-Forwarded-For", "203.0.113.8")
		req.Header.Set("CF-Connecting-IP", "203.0.113.9")
		req.Header.Set("True-Client-IP", "203.0.113.10")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if got := resp.Header.Get("X-Seen-Real"); got != "127.0.0.1" {
			t.Errorf("%s: X-Real-Ip reached the upstream as %q, want the peer address 127.0.0.1", path, got)
		}
		if got := resp.Header.Get("X-Seen-For"); got != "127.0.0.1" {
			t.Errorf("%s: X-Forwarded-For reached the upstream as %q, want 127.0.0.1", path, got)
		}
		if cf, tc := resp.Header.Get("X-Seen-Cf"), resp.Header.Get("X-Seen-True"); cf != "" || tc != "" {
			t.Errorf("%s: client address headers passed through: cf=%q true=%q", path, cf, tc)
		}
	}
}

func TestRemoteIP(t *testing.T) {
	for in, want := range map[string]string{"192.168.1.5:4000": "192.168.1.5", "[fd00::1]:4000": "fd00::1", "10.0.0.1": "10.0.0.1", "": ""} {
		if got := remoteIP(in); got != want {
			t.Errorf("remoteIP(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestProxyWebSocket(t *testing.T) {
	_, front := targets(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	wsURL := "ws" + strings.TrimPrefix(front.URL, "http") + "/convex/api/1.0/sync"
	c, _, err := websocket.Dial(ctx, wsURL, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	for _, msg := range []string{"one", "two"} {
		if err := c.Write(ctx, websocket.MessageText, []byte(msg)); err != nil {
			t.Fatal(err)
		}
		_, got, err := c.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != "convex:/api/1.0/sync:"+msg {
			t.Fatalf("got %q", got)
		}
	}
}

func TestProxyStartingPage(t *testing.T) {
	starting := true
	dead := mustParse("http://127.0.0.1:1")
	h := New(&Targets{Web: dead, Convex: dead, Site: dead, Scheme: "http", Starting: func() bool { return starting }})
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("Accept", "text/html")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 503 || !strings.Contains(rec.Body.String(), "starting") {
		t.Fatalf("starting: %d %q", rec.Code, rec.Body.String())
	}
	starting = false
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
	if rec.Code != 502 {
		t.Fatalf("after start: %d", rec.Code)
	}
}

func mustTrust(t *testing.T, entries ...string) TrustedProxies {
	t.Helper()
	tp, err := ParseTrustedProxies(entries)
	if err != nil {
		t.Fatal(err)
	}
	return tp
}

func TestParseTrustedProxies(t *testing.T) {
	tp := mustTrust(t, " loopback ", "", "192.168.1.10", "10.0.0.0/8", "fd00::/8", "::ffff:172.16.0.0/108")
	for addr, want := range map[string]bool{
		"127.0.0.1": true, "127.9.9.9": true, "::1": true, "::ffff:127.0.0.1": true,
		"192.168.1.10": true, "192.168.1.11": false, "10.200.3.4": true, "fd12::5": true, "fe80::1": false,
		"172.16.4.4": true, "172.32.0.1": false, "203.0.113.7": false,
	} {
		if got := tp.Contains(netip.MustParseAddr(addr)); got != want {
			t.Errorf("Contains(%s) = %v, want %v", addr, got, want)
		}
	}
	for _, bad := range []string{"0.0.0.0/0", "::/0", "nas.local", "10.0.0.0/33", "1.2.3", "fe80::1%eth0", "*"} {
		if _, err := ParseTrustedProxies([]string{bad}); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	norm, err := NormalizeTrustedProxies([]string{" LOOPBACK", "", "10.0.0.1 "})
	if err != nil || strings.Join(norm, ",") != "loopback,10.0.0.1" {
		t.Errorf("normalize: %q %v", norm, err)
	}
	if norm, _ := NormalizeTrustedProxies(nil); norm == nil || len(norm) != 0 {
		t.Errorf("normalize nil: %#v", norm)
	}
}

func TestClientAddress(t *testing.T) {
	nas := mustTrust(t, "loopback", "192.168.1.2", "10.0.0.0/8", "fd00::/8")
	cases := []struct {
		name, peer, xff, real string
		trusted               TrustedProxies
		client, chain         string
	}{
		{"no list: XFF ignored", "192.168.1.2:5000", "203.0.113.7", "", nil, "192.168.1.2", ""},
		{"untrusted peer sending XFF", "198.51.100.9:5000", "203.0.113.7", "203.0.113.8", nas, "198.51.100.9", ""},
		{"untrusted IPv6 peer", "[2001:db8::9]:5000", "203.0.113.7", "", nas, "2001:db8::9", ""},
		{"trusted peer, one hop", "192.168.1.2:5000", "203.0.113.7", "", nas, "203.0.113.7", "203.0.113.7"},
		{"visitor prepends a fake", "192.168.1.2:5000", "1.1.1.1, 203.0.113.7", "", nas, "203.0.113.7", "203.0.113.7"},
		{"chain of trusted proxies", "127.0.0.1:5000", "6.6.6.6, 203.0.113.7, 10.1.1.1, 10.2.2.2", "", nas,
			"203.0.113.7", "203.0.113.7, 10.1.1.1, 10.2.2.2"},
		{"several headers", "127.0.0.1:5000", "6.6.6.6", "", nas, "6.6.6.6", "6.6.6.6"},
		{"IPv6 visitor and proxy", "[fd00::2]:443", "2001:db8::7, fd00::3", "", nas, "2001:db8::7", "2001:db8::7, fd00::3"},
		{"bracketed IPv6 with port", "127.0.0.1:1", "[2001:db8::7]:51234", "", nas, "2001:db8::7", "2001:db8::7"},
		{"IPv4 with port", "127.0.0.1:1", "203.0.113.7:51234", "", nas, "203.0.113.7", "203.0.113.7"},
		{"mapped peer", "[::ffff:192.168.1.2]:1", "203.0.113.7", "", nas, "203.0.113.7", "203.0.113.7"},
		{"X-Real-IP when no XFF", "127.0.0.1:1", "", "203.0.113.7", nas, "203.0.113.7", "203.0.113.7"},
		{"garbage X-Real-IP", "127.0.0.1:1", "", "not-an-ip", nas, "127.0.0.1", ""},
		{"garbage only", "127.0.0.1:1", "unknown", "", nas, "127.0.0.1", ""},
		{"garbage left of visitor", "127.0.0.1:1", "<script>, 203.0.113.7", "", nas, "203.0.113.7", "203.0.113.7"},
		{"garbage right of visitor", "127.0.0.1:1", "203.0.113.7, bogus, 10.1.1.1", "", nas, "10.1.1.1", "10.1.1.1"},
		{"empty entries", "127.0.0.1:1", " , ", "", nas, "127.0.0.1", ""},
		{"zone id refused", "127.0.0.1:1", "fe80::1%eth0", "", nas, "127.0.0.1", ""},
		{"all trusted: leftmost", "127.0.0.1:1", "10.9.9.9, 10.1.1.1", "", nas, "10.9.9.9", "10.9.9.9, 10.1.1.1"},
		{"no peer address", "", "203.0.113.7", "", nas, "", ""},
	}
	for _, c := range cases {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.peer
		if c.xff != "" {
			r.Header.Set("X-Forwarded-For", c.xff)
		}
		if c.name == "several headers" {
			r.Header.Set("X-Forwarded-For", "1.2.3.4")
			r.Header.Add("X-Forwarded-For", "6.6.6.6")
		}
		if c.real != "" {
			r.Header.Set("X-Real-IP", c.real)
		}
		client, chain := ClientAddress(r, c.trusted)
		if client != c.client || strings.Join(chain, ", ") != c.chain {
			t.Errorf("%s: got %q [%s], want %q [%s]", c.name, client, strings.Join(chain, ", "), c.client, c.chain)
		}
	}
	// A long forged chain does not make the work unbounded and still finds the visitor.
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "127.0.0.1:1"
	r.Header.Set("X-Forwarded-For", strings.Repeat("9.9.9.9, ", 10000)+"203.0.113.7")
	if client, _ := ClientAddress(r, nas); client != "203.0.113.7" {
		t.Errorf("long chain: %q", client)
	}
}

// End to end: the test client connects from 127.0.0.1, so trusting loopback makes folevid a proxy's backend.
func TestProxyTrustedProxy(t *testing.T) {
	web := upstream(t, "web")
	var trusted TrustedProxies
	tg := &Targets{Web: mustParse(web.URL), Convex: mustParse(web.URL), Site: mustParse(web.URL), Scheme: "http",
		Trusted: func() TrustedProxies { return trusted }}
	front := httptest.NewServer(New(tg))
	t.Cleanup(front.Close)
	get := func() (real, xff string) {
		req, _ := http.NewRequest(http.MethodGet, front.URL+"/api/auth/sign-in/email", nil)
		req.Header.Set("X-Forwarded-For", "6.6.6.6, 203.0.113.7")
		req.Header.Set("X-Real-IP", "198.51.100.1")
		req.Header.Set("CF-Connecting-IP", "203.0.113.9")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.Header.Get("X-Seen-Cf") != "" {
			t.Errorf("CF-Connecting-IP passed through")
		}
		return resp.Header.Get("X-Seen-Real"), resp.Header.Get("X-Seen-For")
	}
	if real, xff := get(); real != "127.0.0.1" || xff != "127.0.0.1" {
		t.Errorf("untrusted: real=%q xff=%q", real, xff)
	}
	trusted = mustTrust(t, "loopback")
	if real, xff := get(); real != "203.0.113.7" || xff != "203.0.113.7, 127.0.0.1" {
		t.Errorf("trusted: real=%q xff=%q", real, xff)
	}
	trusted = mustTrust(t, "192.168.0.0/16") // not the peer
	if real, _ := get(); real != "127.0.0.1" {
		t.Errorf("other list: real=%q", real)
	}
}
