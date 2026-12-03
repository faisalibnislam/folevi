package logs

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRedact(t *testing.T) {
	r := NewRedactor("s3cr3t-value-123", "abc") // "abc" is too short to redact
	cases := []struct{ in, mustNot, must string }{
		{"key s3cr3t-value-123 used", "s3cr3t-value-123", "[redacted]"},
		{"Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload", "eyJhbGci", "[redacted]"},
		{"authorization: Convex folevi-server|0123abcd", "0123abcd", "[redacted]"},
		{"run --instance-secret deadbeefdeadbeef --port 1", "deadbeef", "--port 1"},
		{`{"password":"hunter22hunter"}`, "hunter22", "[redacted]"},
		{"token=abcdefghijk&x=1", "abcdefghijk", "[redacted]"},
		{"admin folevi-server|" + strings.Repeat("ab", 40), strings.Repeat("ab", 40), "folevi-server|[redacted]"},
		{"-----BEGIN EC PRIVATE KEY-----\nMHcCAQEE\n-----END EC PRIVATE KEY-----", "MHcCAQEE", "[redacted private key]"},
	}
	for _, c := range cases {
		got := r.Redact(c.in)
		if strings.Contains(got, c.mustNot) || !strings.Contains(got, c.must) {
			t.Errorf("Redact(%q) = %q", c.in, got)
		}
	}
	if got := r.Redact("abc is fine"); got != "abc is fine" {
		t.Errorf("short value redacted: %q", got)
	}
	r.Add("later-secret-xyz")
	if strings.Contains(r.Redact("x later-secret-xyz"), "later-secret") {
		t.Error("added secret not redacted")
	}
}

// URL tokens in access-log style lines, as the web server, the backend and folevid's own proxy write them.
func TestRedactURLTokens(t *testing.T) {
	r := NewRedactor()
	cases := []struct{ in, want string }{
		{`GET /setup?token=Q7xk2LmP9vR4tY8w 200 in 12ms`, // gitleaks:allow
			`GET /setup?token=[redacted] 200 in 12ms`},
		{`GET /join/inv_8fK2mQ9xLp3RtV7w 200`, // gitleaks:allow
			`GET /join/[redacted] 200`},
		{`GET /reset-password?token=Zx9Lq2Wm8Pv4Rt7Y&email=a%40b.c 200`, // gitleaks:allow
			`GET /reset-password?token=[redacted]&email=a%40b.c 200`},
		{`GET https://notes.example.com/s/shr_4Hk9Lm2Qp8Xv3Rz7?ref=x 200`, // gitleaks:allow
			`GET https://notes.example.com/s/[redacted]?ref=x 200`},
		{`GET /api/auth/verify-email?token=eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6ImEifQ.c2ln&callbackURL=%2F 302`, // gitleaks:allow
			`GET /api/auth/verify-email?token=[redacted]&callbackURL=%2F 302`},
		{`GET /convex-site/files/kg2abc?exp=1765000000&sig=9f86d081884c7d659a2feaa0c55ad015 200`, // gitleaks:allow
			`GET /convex-site/files/kg2abc?exp=1765000000&sig=[redacted] 200`},
		{`level=WARN msg="proxy upstream error" path=/join/abc123XYZ err="connection refused"`, // gitleaks:allow
			`level=WARN msg="proxy upstream error" path=/join/[redacted] err="connection refused"`},
		{`GET /api/calendar/cal_7Yh3Kq9Lm2Px.ics 200`, // gitleaks:allow
			`GET /api/calendar/[redacted] 200`},
		{`GET /api/auth/reset-password/rst_Mq8Lx2Kp9Vw4?callbackURL=%2Freset-password 302`, // gitleaks:allow
			`GET /api/auth/reset-password/[redacted]?callbackURL=%2Freset-password 302`},
		{`GET /api/auth/callback/google?state=abc&code=4%2F0AeanS0b&scope=email 302`, // gitleaks:allow
			`GET /api/auth/callback/google?state=abc&code=[redacted]&scope=email 302`},
		{`GET /x?api_key=k1&secret=s2;access_token=t3#frag`, // gitleaks:allow
			`GET /x?api_key=[redacted]&secret=[redacted];access_token=[redacted]#frag`},
		// A token URL percent-encoded inside another parameter.
		{`GET /sign-in?callbackURL=%2Freset-password%3Ftoken%3DAbC123xyz%26next%3D%2F 200`, // gitleaks:allow
			`GET /sign-in?callbackURL=%2Freset-password%3Ftoken%3D[redacted]%26next%3D%2F 200`},
		// Nothing secret: left alone.
		{`GET /documents/abc?view=list&sort=asc 200`, `GET /documents/abc?view=list&sort=asc 200`},
		{`GET /settings/security 200`, `GET /settings/security 200`},
		{`GET /join 404`, `GET /join 404`},
	}
	for _, c := range cases {
		if got := r.Redact(c.in); got != c.want {
			t.Errorf("Redact(%q)\n got %q\nwant %q", c.in, got, c.want)
		}
	}
}

// Lines written before a pattern existed (or by an older folevid) are redacted again when read.
func TestTailRedactsURLTokens(t *testing.T) {
	p := filepath.Join(t.TempDir(), "web.log")
	f, err := OpenRotating(p, 200, 3)
	if err != nil {
		t.Fatal(err)
	}
	w := &LineWriter{Out: f, Redactor: NewRedactor()}
	for i := 0; i < 8; i++ {
		fmt.Fprintf(w, "GET /join/inv%02dSecretTok 200 %s\n", i, strings.Repeat("-", 40)) // gitleaks:allow
	}
	f.Close()
	// Also an unredacted line straight into a rotated file, as an older version would have left it.
	if err := os.WriteFile(p+".2", []byte("GET /s/oldShareToken99 200\n"), 0o600); err != nil { // gitleaks:allow
		t.Fatal(err)
	}
	files, _ := filepath.Glob(p + "*")
	for _, fn := range files {
		b, _ := os.ReadFile(fn)
		if strings.Contains(string(b), "SecretTok") {
			t.Fatalf("%s holds a token: %q", fn, b)
		}
	}
	lines, err := Tail(p, 100, NewRedactor())
	if err != nil {
		t.Fatal(err)
	}
	all := strings.Join(lines, "\n")
	if strings.Contains(all, "oldShareToken") || strings.Contains(all, "SecretTok") || !strings.Contains(all, "/s/[redacted]") {
		t.Fatalf("tail: %q", all)
	}
}

func TestRotatingFile(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "x.log")
	f, err := OpenRotating(p, 100, 3)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 20; i++ {
		fmt.Fprintf(f, "line %02d %s\n", i, strings.Repeat("-", 20))
	}
	f.Close()
	files, _ := filepath.Glob(p + "*")
	if len(files) != 3 {
		t.Fatalf("want 3 files, got %v", files)
	}
	for _, fn := range files {
		st, _ := os.Stat(fn)
		if st.Size() > 100 {
			t.Fatalf("%s is %d bytes", fn, st.Size())
		}
	}
	lines, err := Tail(p, 5, NewRedactor())
	if err != nil {
		t.Fatal(err)
	}
	if len(lines) != 5 || !strings.HasPrefix(lines[4], "line 19") || !strings.HasPrefix(lines[0], "line 15") {
		t.Fatalf("tail: %q", lines)
	}
	// Reaches into rotated files when the live one is short.
	all, _ := Tail(p, 100, NewRedactor())
	if len(all) < 6 {
		t.Fatalf("tail across files: %d", len(all))
	}
}

func TestLineWriter(t *testing.T) {
	var buf bytes.Buffer
	w := &LineWriter{Out: &buf, Redactor: NewRedactor("topsecretvalue"), Prefix: "> "}
	fmt.Fprint(w, "first topsecret")
	fmt.Fprint(w, "value here\nsecond\r\nthird")
	if got := buf.String(); got != "> first [redacted] here\n> second\n" {
		t.Fatalf("got %q", got)
	}
	w.Flush()
	if !strings.HasSuffix(buf.String(), "> third\n") {
		t.Fatalf("flush: %q", buf.String())
	}
}
