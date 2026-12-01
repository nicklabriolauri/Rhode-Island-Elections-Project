"""Build the public Digital listening snapshot from reviewed Junkipedia channels."""
import json
import os
from collections import defaultdict
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

DATA = Path("data")
EASTERN = ZoneInfo("America/New_York")
PAGE_SIZE = 100
HOSTS = {
    "X": {"x.com", "twitter.com"}, "Facebook": {"facebook.com"},
    "Instagram": {"instagram.com"}, "Bluesky": {"bsky.app"},
    "YouTube": {"youtube.com", "youtu.be"}, "TikTok": {"tiktok.com"},
}


def valid_url(url, platform):
    if not isinstance(url, str):
        return False
    parsed = urlsplit(url)
    return parsed.scheme == "https" and (parsed.hostname or "").removeprefix("www.") in HOSTS[platform]


def fetch_posts(ids, start, key):
    seen = set()
    for page in range(1, 101):
        query = urlencode([("channel_ids[]", channel) for channel in ids] + [
            ("published_at_from", start.isoformat()), ("page", page), ("per_page", PAGE_SIZE),
        ])
        request = Request("https://www.junkipedia.org/api/v1/posts?" + query,
                          headers={"Authorization": "Bearer " + key, "Accept": "application/json"})
        with urlopen(request, timeout=45) as response:
            payload = json.load(response)
        records = payload.get("data")
        if not isinstance(records, list):
            raise ValueError("Junkipedia returned no post array")
        for record in records:
            fields = record.get("attributes") or record
            related = ((record.get("relationships") or {}).get("channel") or {}).get("data") or {}
            channel = str(related.get("id") or fields.get("channel_id") or "")
            if channel not in ids:
                raise ValueError("Junkipedia returned a post outside the requested channels")
            identity = str(fields.get("post_uid") or record.get("id") or "")
            if not identity or (channel, identity) in seen:
                raise ValueError("Junkipedia repeated a record across the same channel query")
            seen.add((channel, identity))
            yield channel, fields
        if not records or (not (payload.get("links") or {}).get("next") and len(records) < PAGE_SIZE):
            return
    raise ValueError("Junkipedia paging limit reached before import finished")


def main():
    key = os.environ.get("JUNKIPEDIA_API_KEY")
    if not key:
        raise SystemExit("JUNKIPEDIA_API_KEY is unavailable.")
    channels = json.loads((DATA / "digital_listening_channels_2026.json").read_text())
    baseline = json.loads((DATA / "digital_listening_2026.json").read_text())
    output = DATA / "digital_listening_latest.json"
    previous = json.loads(output.read_text())["profiles"] if output.exists() else {}
    known_posts = {
        (slug, post["url"]): post
        for snapshot in (previous, baseline)
        for slug, profile in snapshot.items()
        for post in profile["posts"]
    }
    now = datetime.now(timezone.utc)
    today = now.astimezone(EASTERN).date()
    dates = [today - timedelta(days=i) for i in range(7, -1, -1)]
    start = datetime.combine(dates[0], time.min, tzinfo=EASTERN).astimezone(timezone.utc)
    profiles = {
        slug: {"name": profile["name"], "accounts": dict(profile["accounts"]), "days": {}, "posts": []}
        for slug, profile in baseline.items()
    }
    for account in channels.values():
        if valid_url(account["url"], account["platform"]):
            profiles[account["slug"]]["accounts"].setdefault(account["platform"], account["url"])

    posts = defaultdict(dict)
    ids = list(channels)
    for offset in range(0, len(ids), 20):
        batch = set(ids[offset:offset + 20])
        for channel, fields in fetch_posts(batch, start, key):
            timestamp = datetime.fromisoformat(fields["published_at"].replace("Z", "+00:00"))
            if not start <= timestamp <= now:
                continue
            account = channels[channel]
            platform = account["platform"]
            url = fields.get("url")
            if platform == "X" and str(fields.get("post_uid", "")).isdecimal():
                url = "https://x.com/i/web/status/" + str(fields["post_uid"])
            if not valid_url(url, platform):
                continue
            known = known_posts.get((account["slug"], url), {})
            body = fields.get("complete_post_text") or known.get("body") or ""
            context = fields.get("embedded_post_text") or known.get("context") or ""
            posts[account["slug"]][url] = {
                "platform": platform, "url": url, "time": timestamp.astimezone(timezone.utc).isoformat(),
                "day": timestamp.astimezone(EASTERN).date().isoformat(),
                "body": body if isinstance(body, str) else "",
                "context": context if isinstance(context, str) else "",
            }
    if not posts:
        raise SystemExit("No eligible posts returned. Keeping the last successful snapshot.")

    for slug, profile in profiles.items():
        records = sorted(posts[slug].values(), key=lambda post: datetime.fromisoformat(post["time"]), reverse=True)
        for post in records:
            counts = profile["days"].setdefault(post["day"], {})
            counts[post["platform"]] = counts.get(post["platform"], 0) + 1
        profile["posts"] = records[:3]

    snapshot = {"checkedAt": now.isoformat(), "dates": [date.isoformat() for date in dates], "profiles": profiles}
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(output)
    print(f"Verified {sum(map(len, posts.values()))} posts across {len(posts)} profiles from {len(ids)} channels.")


if __name__ == "__main__":
    main()
