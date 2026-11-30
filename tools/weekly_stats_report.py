#!/usr/bin/env python3
"""
Kalamo Bhala — Stats & System Health Dispatcher (weekly and daily reports to Discord)
Runs standalone in GitHub Actions, GitLab CI, Linux crontab, or local machine.
Zero vendor lock-in: see docs/AUTOMATION.md for migration instructions.

Secrets (otter-9): nothing secret is written in this file. They come only from the environment (or the command line):
  DISCORD_WEBHOOK_URL  where the report is posted (required unless --dry-run)
  GOATCOUNTER_TOKEN    a GoatCounter API key with only "Read statistics" (optional: without it the report says so)
Neither is ever printed. The Discord message allows no @mentions, so text from GitHub issues cannot ping anyone.

  python tools/weekly_stats_report.py                  weekly report (downloads, users, site health)
  python tools/weekly_stats_report.py --daily --state report_state.json
                                                       daily report (+ downloads since the last report, the
                                                       public repo's issues and comments of the last 24 hours)
  python tools/weekly_stats_report.py --dry-run        print the message instead of posting it
"""

import sys
import os
import argparse
import urllib.error
import urllib.parse
import urllib.request
import json
import time
from datetime import datetime, timedelta, timezone

PUBLIC_REPO = "theCJMan/Kalamo-Bhala"
GITHUB_API = "https://api.github.com"
GITHUB_RELEASES_API = f"{GITHUB_API}/repos/{PUBLIC_REPO}/releases"
GOATCOUNTER_URL = "https://kalamobhala.goatcounter.com"
FIELD_MAX = 1024   # Discord: at most 1024 characters per embed field

ENDPOINTS = [
    ('Website Home', 'https://kalamobhala.com/'),
    ('Download Page', 'https://kalamobhala.com/download/'),
    ('Features Page', 'https://kalamobhala.com/features/'),
    ('Contact Page', 'https://kalamobhala.com/contact/'),
    ('Privacy Policy', 'https://kalamobhala.com/privacy/'),
    ('Mobile Web App', 'https://app.kalamobhala.com/')
]


def clip(text, limit=FIELD_MAX):
    text = text or "—"
    return text if len(text) <= limit else text[:limit - 2].rstrip() + " …"


def fetch_release_stats(api_url=GITHUB_RELEASES_API):
    headers = {'User-Agent': 'Mozilla/5.0 (Kalamo-Monitor/1.0)'}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(api_url, headers=headers)
    all_versions_total = 0
    version_totals = {}
    latest_version = 'Unknown'
    windows_counts = {}
    mac_counts = {}
    linux_counts = {}

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            releases = json.loads(resp.read().decode('utf-8'))
            if releases:
                latest_release = releases[0]
                latest_version = latest_release.get('tag_name', 'Unknown')

                # Calculate totals for every version
                for r in releases:
                    tag = r.get('tag_name', 'Unknown')
                    v_count = 0
                    for asset in r.get('assets', []):
                        name = asset.get('name', '')
                        if name.endswith('.sha256') or name.endswith('.sig') or name == 'latest.json':
                            continue
                        count = asset.get('download_count', 0)
                        v_count += count
                    version_totals[tag] = v_count
                    all_versions_total += v_count

                # Latest version OS breakdown
                for asset in latest_release.get('assets', []):
                    name = asset.get('name', '')
                    if name.endswith('.sha256') or name.endswith('.sig') or name == 'latest.json':
                        continue
                    count = asset.get('download_count', 0)
                    if 'Windows' in name:
                        windows_counts[name] = count
                    elif 'Mac' in name:
                        mac_counts[name] = count
                    elif 'Linux' in name:
                        linux_counts[name] = count
    except Exception as e:
        print(f"Notice: GitHub API query error ({e}). Using baseline fallback.", file=sys.stderr)

    return all_versions_total, version_totals, latest_version, windows_counts, mac_counts, linux_counts


def check_endpoints(endpoints=ENDPOINTS):
    site_statuses = []
    all_online = True

    for name, url in endpoints:
        start_t = time.time()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Kalamo-HealthCheck/1.0)'})
            with urllib.request.urlopen(req, timeout=10) as resp:
                elapsed = int((time.time() - start_t) * 1000)
                status_code = resp.getcode()
                if status_code == 200:
                    site_statuses.append(f"🟢 **{name}**: 200 OK ({elapsed}ms)")
                else:
                    site_statuses.append(f"🟡 **{name}**: {status_code} ({elapsed}ms)")
                    all_online = False
        except Exception as e:
            site_statuses.append(f"🔴 **{name}**: Check failed ({e})")
            all_online = False

    return site_statuses, all_online


# ---------- GoatCounter: phone and desktop users (DECISIONS otter-2, otter-7) ----------
def _hour(dt):
    return dt.replace(minute=0, second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def _goat_get(base, token, path, params):
    url = f"{base.rstrip('/')}/api/v0/{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json",
                                               "User-Agent": "Mozilla/5.0 (Kalamo-Monitor/1.0)"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_goatcounter(token, start, end, base=GOATCOUNTER_URL):
    """{'hits': [...], 'systems': [...]} or {'error': 'text'} (the token never appears in it)."""
    if not token:
        return {"error": "not set up (no GOATCOUNTER_TOKEN)"}
    params = {"start": _hour(start), "end": _hour(end), "limit": 100}
    try:
        hits = _goat_get(base, token, "stats/hits", params).get("hits", [])
        time.sleep(0.3)   # GoatCounter allows 4 requests a second
        systems = _goat_get(base, token, "stats/systems", params).get("stats", [])
        return {"hits": hits, "systems": systems}
    except urllib.error.HTTPError as e:
        why = {401: "the key was refused", 403: "the key may not read statistics"}.get(e.code, "")
        return {"error": f"could not read (HTTP {e.code}{': ' + why if why else ''})"}
    except Exception as e:  # noqa: BLE001
        return {"error": f"could not read ({type(e).__name__})"}


def goatcounter_lines(data):
    """The users field: phone and desktop visitors per version, new phones/computers, systems."""
    if "error" in data:
        return f"GoatCounter: {data['error']}"
    phone, desktop, events = {}, {}, {}
    for h in data.get("hits", []):
        path, n = h.get("path", ""), int(h.get("count") or 0)
        if h.get("event"):
            events[path] = events.get(path, 0) + n
        elif path.startswith("/desktop/open/"):
            desktop[path.rsplit("/", 1)[-1]] = desktop.get(path.rsplit("/", 1)[-1], 0) + n
        elif path.startswith("/open/"):
            phone[path.rsplit("/", 1)[-1]] = phone.get(path.rsplit("/", 1)[-1], 0) + n

    def versions(d):
        return ", ".join(f"`{v}` {n}" for v, n in sorted(d.items(), key=lambda x: -x[1])) or "none"
    lines = [f"📱 **Phone app** · `{sum(phone.values())}` visitors ({versions(phone)})",
             f"🖥️ **Desktop** · `{sum(desktop.values())}` visitors ({versions(desktop)})",
             f"✨ New phones `{events.get('new-phone', 0)}` · new computers `{events.get('new-desktop', 0)}` · "
             f"added to a home screen `{events.get('home-screen', 0)}`"]
    systems = [s for s in data.get("systems", []) if s.get("name")][:6]
    if systems:
        lines.append("💻 " + " · ".join(f"{s['name']} `{s.get('count', 0)}`" for s in systems))
    return "\n".join(lines)


# ---------- daily: GitHub activity on the public repo, downloads since the last report ----------
def _mentionless(text):
    return (text or "").replace("@", "@​")


def fetch_github_activity(since, api=GITHUB_API, repo=PUBLIC_REPO):
    """Issues/pull requests and comments changed since `since` on the public repo (no key needed)."""
    s = since.strftime("%Y-%m-%dT%H:%M:%SZ")
    out = {"issues": [], "comments": 0, "error": None}
    headers = {"User-Agent": "Mozilla/5.0 (Kalamo-Monitor/1.0)",
               "Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        for path, key in ((f"/repos/{repo}/issues?state=all&since={s}&per_page=50", "issues"),
                          (f"/repos/{repo}/issues/comments?since={s}&per_page=100", "comments")):
            req = urllib.request.Request(api + path, headers=headers)
            with urllib.request.urlopen(req, timeout=15) as resp:
                items = json.loads(resp.read().decode("utf-8"))
            if key == "issues":
                out["issues"] = [{"number": i.get("number"), "title": i.get("title", ""), "url": i.get("html_url", ""),
                                  "state": i.get("state", ""), "pr": "pull_request" in i,
                                  "new": (i.get("created_at") or "") >= s} for i in items]
            else:
                out["comments"] = len(items)
    except Exception as e:  # noqa: BLE001
        out["error"] = f"could not read GitHub ({type(e).__name__})"
    return out


def github_lines(act):
    if act.get("error"):
        return act["error"]
    if not act["issues"] and not act["comments"]:
        return "Nothing new on GitHub in the last 24 hours."
    lines = [f"`{sum(1 for i in act['issues'] if i['new'])}` new · `{len(act['issues'])}` changed · `{act['comments']}` comments"]
    for i in act["issues"][:10]:
        kind = "PR" if i["pr"] else "Issue"
        tag = " 🆕" if i["new"] else ""
        lines.append(f"• {kind} [#{i['number']}]({i['url']}) {_mentionless(i['title'])[:80]} ({i['state']}){tag}")
    return "\n".join(lines)


def downloads_since(version_totals, state_file):
    """Compare with the totals saved by the last report; save the new ones. -> (lines, total change) or (None, None)."""
    prev = {}
    if state_file and os.path.exists(state_file):
        try:
            with open(state_file, encoding="utf-8") as f:
                prev = json.load(f).get("version_totals", {})
        except (OSError, ValueError):
            prev = {}
    if state_file:
        os.makedirs(os.path.dirname(os.path.abspath(state_file)), exist_ok=True)
        with open(state_file, "w", encoding="utf-8") as f:
            json.dump({"version_totals": version_totals, "saved": datetime.now(timezone.utc).isoformat()}, f)
    if not prev:
        return None, None
    changes = {t: n - prev.get(t, 0) for t, n in version_totals.items() if n - prev.get(t, 0)}
    lines = [f"• **`{t}`**: +`{d}`" for t, d in changes.items()] or ["No new downloads."]
    return "\n".join(lines), sum(changes.values())


def build_report_payload(all_versions_total, version_totals, latest_version, windows_counts, mac_counts, linux_counts,
                         site_statuses, all_online, extra_fields=None, title=None):
    # 1. Version summary
    version_lines = []
    for tag, count in version_totals.items():
        star = " 🌟 *(Latest)*" if tag == latest_version else ""
        version_lines.append(f"• **`{tag}`**: `{count}` downloads{star}")
    version_summary = "\n".join(version_lines) if version_lines else "None recorded"

    # 2. Latest OS breakdown
    latest_v_total = version_totals.get(latest_version, sum(windows_counts.values()) + sum(mac_counts.values()) + sum(linux_counts.values()))

    win_total = sum(windows_counts.values())
    win_lines = [f"🪟 **Windows** · `{win_total}` downloads"]
    for name, c in windows_counts.items():
        label = "Direct Website link" if name == "Kalamo-Bhala-Windows.zip" else "Versioned release"
        win_lines.append(f"  • `{c}` dl — *{name}* ({label})")

    mac_total = sum(mac_counts.values())
    mac_lines = [f"🍏 **Apple Mac** · `{mac_total}` downloads"]
    for name, c in mac_counts.items():
        chip = "Apple Silicon" if "AppleSilicon" in name else "Intel x64"
        mac_lines.append(f"  • `{c}` dl — {chip} (*{name}*)")

    linux_total = sum(linux_counts.values())
    linux_lines = [f"🐧 **Linux** · `{linux_total}` downloads"]
    for name, c in linux_counts.items():
        arch = "ARM64" if "ARM64" in name else "x64"
        linux_lines.append(f"  • `{c}` dl — {arch} (*{name}*)")

    latest_os_breakdown = "\n\n".join([
        "\n".join(win_lines),
        "\n".join(mac_lines),
        "\n".join(linux_lines)
    ])

    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    fields = [
        {
            "name": "🌐 Total Downloads Across ALL Versions",
            "value": f"**`{all_versions_total}` Total Downloads**\n*(Cumulative packages downloaded across all releases; sha256 checksums excluded)*",
            "inline": False
        },
        {
            "name": "📈 Summed Total Per Version (All Releases)",
            "value": clip(version_summary),
            "inline": False
        },
        {
            "name": f"📦 Latest Version: {latest_version} (`{latest_v_total}` Total Downloads)",
            "value": clip(latest_os_breakdown),
            "inline": False
        },
    ]
    for name, value in (extra_fields or []):
        fields.append({"name": name, "value": clip(value), "inline": False})
    fields.append({"name": "🟢 Site & Web App Health", "value": clip("\n".join(site_statuses)), "inline": False})

    payload = {
        "username": "Kalamo Bhala Monitor",
        "avatar_url": "https://kalamobhala.com/wp-content/uploads/2026/11/05-workspace.png",
        "allowed_mentions": {"parse": []},   # nothing in the report can ping @everyone or a person
        "embeds": [
            {
                "title": title or "📊 Kalamo Bhala — Status & Download Telemetry",
                "description": f"Operational report generated on **{now_str}**.\nAll systems monitored and running smoothly."
                               if all_online else f"Operational report generated on **{now_str}**.\nSomething needs a look: see Site & Web App Health.",
                "color": 0x059669 if all_online else 0xd97706,
                "fields": fields,
                "footer": {
                    "text": "Kalamo Bhala · Automated Dispatch (Portable: GitHub Actions / Crontab / CI)"
                },
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        ]
    }
    return payload


def send_discord_report(payload, webhook_url):
    data = json.dumps(payload).encode('utf-8')
    headers = {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Kalamo-Dispatcher/1.0)'}
    post_req = urllib.request.Request(webhook_url, data=data, headers=headers, method='POST')

    with urllib.request.urlopen(post_req, timeout=15) as resp:
        return resp.getcode()


def main(argv=None):
    parser = argparse.ArgumentParser(description="Kalamo Bhala Stats & Health Dispatcher (weekly, or --daily)")
    parser.add_argument("--webhook-url", default=os.environ.get("DISCORD_WEBHOOK_URL", ""),
                        help="Discord webhook URL (better: the DISCORD_WEBHOOK_URL environment variable)")
    parser.add_argument("--daily", action="store_true", help="daily report: last 24 hours, GitHub activity, downloads since the last report")
    parser.add_argument("--state", default="", help="file that keeps the download totals between reports (daily)")
    parser.add_argument("--dry-run", action="store_true", help="Print payload without posting to Discord")
    args = parser.parse_args(argv)

    if not args.dry_run and not args.webhook_url:
        print("DISCORD_WEBHOOK_URL is not set: nothing was posted. Set it as a secret (see docs/AUTOMATION.md).", file=sys.stderr)
        return 2

    now = datetime.now(timezone.utc)
    start = now - (timedelta(days=1) if args.daily else timedelta(days=7))

    print("Querying GitHub release statistics...")
    all_tot, v_tots, latest_v, win_c, mac_c, lin_c = fetch_release_stats()

    extra = []
    if args.daily:
        lines, total = downloads_since(v_tots, args.state)
        extra.append((f"⬇️ Downloads Since the Last Report (+{total})" if lines else "⬇️ Downloads Since the Last Report",
                      lines or "First daily report: the change shows from tomorrow."))
        print("Reading GitHub activity...")
        extra.append(("🐙 GitHub: Issues & Comments (last 24 hours)", github_lines(fetch_github_activity(start))))

    print("Reading GoatCounter...")
    goat = fetch_goatcounter(os.environ.get("GOATCOUNTER_TOKEN", ""), start, now,
                             os.environ.get("GOATCOUNTER_URL") or GOATCOUNTER_URL)
    extra.append(("👥 People Using Kalamo (" + ("last 24 hours" if args.daily else "last 7 days") + ")", goatcounter_lines(goat)))

    print("Checking website endpoints...")
    statuses, online = check_endpoints()

    title = "📊 Kalamo Bhala — Daily Report" if args.daily else None
    payload = build_report_payload(all_tot, v_tots, latest_v, win_c, mac_c, lin_c, statuses, online, extra_fields=extra, title=title)

    if args.dry_run:
        print("\n=== DRY RUN DISCORD PAYLOAD ===")
        print(json.dumps(payload, indent=2))
        print("=== END DRY RUN ===")
        return 0

    print("Posting report to Discord (webhook from DISCORD_WEBHOOK_URL)...")
    status = send_discord_report(payload, args.webhook_url)
    print(f"Report delivered successfully! HTTP Status: {status}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
