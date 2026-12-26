"""Runs sign_release.py against a pretend Mozilla:  python3 good_music/tests/test_sign.py"""
import base64, hashlib, hmac, http.server, io, json, os, pathlib, subprocess, sys, tempfile, threading, zipfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
V = json.loads((ROOT / "extension/manifest.json").read_text())["version"]
b = io.BytesIO(); z = zipfile.ZipFile(b, "w"); z.writestr("manifest.json", json.dumps({"version": V})); z.writestr("META-INF/mozilla.rsa", "x"); z.close(); SIGNED = b.getvalue()
S = {}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, o, code=200):
        d = o if isinstance(o, bytes) else json.dumps(o).encode(); self.send_response(code); self.send_header("Content-Length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def ok(self):
        h, c, s = self.headers["Authorization"].removeprefix("JWT ").split("."); un = lambda x: base64.urlsafe_b64decode(x + "=" * (-len(x) % 4)); c2 = json.loads(un(c))
        return un(s) == hmac.new(b"sss", f"{h}.{c}".encode(), hashlib.sha256).digest() and c2["iss"] == "user:1:2" and c2["exp"] - c2["iat"] <= 300
    def file(self):
        S["n"] = S.get("n", 0) + 1
        return {"id": 7, "version": V, "file": {"status": "public" if S["n"] > 2 else "unreviewed", "url": S["host"] + "/f.xpi", "hash": "sha256:" + (S.get("hash") or hashlib.sha256(SIGNED).hexdigest())}}
    def do_GET(self):
        if not self.ok(): return self.out({"detail": "Unknown JWT iss"}, 401)
        p = self.path
        if p == "/f.xpi": return self.out(SIGNED)
        if "/upload/u1/" in p: return self.out({"processed": True, "valid": S.get("valid", True), "validation": {"messages": [{"type": "error", "message": "bad thing"}]}})
        if "/versions/7/" in p: return self.out(self.file())
        if "/versions/?" in p: return self.out({"results": [{"id": 7, "version": V}] if S.get("have") else [{"id": 1, "version": "0.0.1"}]})
        self.out({}, 404)
    def do_POST(self):
        d = self.rfile.read(int(self.headers["Content-Length"])); S["posts"] = S.get("posts", 0) + 1
        if self.path.endswith("/upload/"): S["sent"] = (ROOT / "good_music.xpi").read_bytes() in d and b"unlisted" in d; return self.out({"uuid": "u1"}, 201)
        self.out({"id": 7} if json.loads(d) == {"upload": "u1"} else {}, 201)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
def run(iss="user:1:2", sec="sss", **k):
    S.clear(); S.update(k, host=f"http://127.0.0.1:{srv.server_port}"); out = pathlib.Path(tempfile.mkdtemp()) / "o.xpi"
    r = subprocess.run([sys.executable, str(ROOT / "sign_release.py"), str(out)], capture_output=True, text=True, env={**os.environ, "NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1", "AMO_HOST": S["host"], "AMO_CHECK_EVERY": "0.01", "AMO_JWT_ISSUER": iss, "AMO_JWT_SECRET": sec})
    return r.returncode, r.stdout + r.stderr, out.exists()
r = run(); assert r[0] == 0 and r[2] and S["sent"], r
r = run(have=True); assert r[0] == 0 and r[2] and not S.get("posts"), r
r = run(sec="wrong"); assert r[0] and "refused the keys" in r[1] and "wrong" not in r[1], r
r = run(sec=""); assert r[0] and "is empty" in r[1], r
r = run(valid=False); assert r[0] and "bad thing" in r[1] and S["posts"] == 1, r
r = run(hash="0"); assert r[0] and "fingerprint" in r[1] and not r[2], r
print("6 signing tests passed")
