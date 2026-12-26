#!/usr/bin/env python3
"""Has Mozilla sign good_music.xpi and saves the signed copy:  python3 good_music/sign_release.py OUTPUT.xpi

Run by .github/workflows/sign_good_music.yml. Uses only Python's own library, so no outside code handles the keys.
Needs AMO_JWT_ISSUER and AMO_JWT_SECRET in the environment (GitHub's repository secrets). They are never printed.
Mozilla's API: https://mozilla.github.io/addons-server/topics/api/addons.html"""
import base64, hashlib, hmac, json, os, pathlib, sys, time, urllib.error, urllib.parse, urllib.request, uuid, zipfile

HOST = os.environ.get("AMO_HOST", "https://addons.mozilla.org")   # changed only by the test
API = HOST + "/api/v5/addons/"
CHECK_EVERY_SECS = float(os.environ.get("AMO_CHECK_EVERY", "10"))
WAIT_MAX_SECS = 25 * 60
HERE = pathlib.Path(__file__).resolve().parent


def stop(message):
    sys.exit("STOPPED: " + message)


def token():   # a fresh pass for each request, good for 4 minutes
    def b64(raw): return base64.urlsafe_b64encode(raw).rstrip(b"=")
    now = int(time.time())
    claims = {"iss": ISSUER, "jti": uuid.uuid4().hex, "iat": now, "exp": now + 240}
    body = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()) + b"." + b64(json.dumps(claims).encode())
    return (body + b"." + b64(hmac.new(SECRET.encode(), body, hashlib.sha256).digest())).decode()


def call(url, data=None, kind=None):
    if not url.startswith(HOST + "/"): stop(f"Mozilla's reply pointed to an unexpected address, {url}. Nothing was sent there.")
    req = urllib.request.Request(url, data=data, headers={"Authorization": "JWT " + token(), "User-Agent": "good-music-signing"})
    if kind: req.add_header("Content-Type", kind)
    try:
        with urllib.request.urlopen(req, timeout=120) as r: return r.read()
    except urllib.error.HTTPError as e:
        said = e.read().decode("utf-8", "replace")[:1000]
        if e.code == 401: stop(f"Mozilla refused the keys (401: {said}). Check AMO_JWT_ISSUER (starts with user:) and AMO_JWT_SECRET in the repo's Settings > Secrets and variables > Actions.")
        stop(f"Mozilla answered {e.code} for {urllib.parse.urlsplit(url).path}: {said}")
    except urllib.error.URLError as e:
        stop(f"Couldn't reach Mozilla ({e.reason}). Run the workflow again later.")


def get(url): return json.loads(call(url))


def upload(xpi):
    edge = uuid.uuid4().hex
    body = (f'--{edge}\r\nContent-Disposition: form-data; name="channel"\r\n\r\nunlisted\r\n'
            f'--{edge}\r\nContent-Disposition: form-data; name="upload"; filename="good_music.xpi"\r\nContent-Type: application/x-xpinstall\r\n\r\n').encode() + xpi + f"\r\n--{edge}--\r\n".encode()
    return json.loads(call(API + "upload/", body, "multipart/form-data; boundary=" + edge))["uuid"]


def wait_for(what, check):
    end = time.time() + WAIT_MAX_SECS
    while time.time() < end:
        found = check()
        if found: return found
        time.sleep(CHECK_EVERY_SECS)
    stop(f"{what} took over {WAIT_MAX_SECS // 60} minutes. Mozilla may be checking it by hand. Run the workflow again later: it carries on from here.")


def main():
    if len(sys.argv) != 2: stop("Say where to save the signed file: sign_release.py OUTPUT.xpi")
    manifest = json.loads((HERE / "extension/manifest.json").read_text())
    version, addon = manifest["version"], urllib.parse.quote(manifest["browser_specific_settings"]["gecko"]["id"], safe="@")
    versions = API + f"addon/{addon}/versions/"
    old = [v for v in get(versions + "?filter=all_with_unlisted&page_size=50")["results"] if v["version"] == version]
    if old:
        print(f"Mozilla already has version {version}; getting its signed copy.")
        made = old[0]["id"]
    else:
        up = upload((HERE / "good_music.xpi").read_bytes())
        print(f"Version {version} uploaded. Waiting for Mozilla's checks.")
        def checked():
            r = get(API + f"upload/{up}/")
            return r if r["processed"] else None
        r = wait_for("Mozilla's checks", checked)
        if not r["valid"]:
            bad = [m.get("message") for m in (r.get("validation") or {}).get("messages", []) if m.get("type") == "error"]
            stop(f"Mozilla's checks found problems in version {version}: {bad or r.get('validation')}")
        made = json.loads(call(versions, json.dumps({"upload": up}).encode(), "application/json"))["id"]
        print("Checks passed. Waiting for the signature.")
    def signed():
        f = get(versions + f"{made}/")["file"]
        if f["status"] == "disabled": stop(f"Mozilla has disabled version {version}. See it at {HOST}/developers/, then raise the version in good_music/extension/manifest.json.")
        return f if f["status"] == "public" else None
    f = wait_for("Signing", signed)
    data = call(f["url"])
    kind, _, want = f["hash"].partition(":")
    if kind != "sha256" or hashlib.sha256(data).hexdigest() != want: stop("The signed file doesn't match Mozilla's fingerprint for it. Run the workflow again.")
    out = pathlib.Path(sys.argv[1]); out.write_bytes(data)
    with zipfile.ZipFile(out) as z:
        if not any(n.startswith("META-INF/") for n in z.namelist()): stop("The file from Mozilla has no signature in it.")
        got = json.loads(z.read("manifest.json"))["version"]
        if got != version: stop(f"The file from Mozilla is version {got}, not {version}.")
    print(f"Signed version {version} saved.")


if __name__ == "__main__":
    ISSUER, SECRET = os.environ.get("AMO_JWT_ISSUER", "").strip(), os.environ.get("AMO_JWT_SECRET", "").strip()
    if not ISSUER or not SECRET: stop("AMO_JWT_ISSUER or AMO_JWT_SECRET is empty. Add both in the repo's Settings > Secrets and variables > Actions.")
    main()
