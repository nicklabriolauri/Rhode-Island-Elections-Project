"""Index the RI Board of Elections' public CF-2 filings and amendment pages."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
from pathlib import Path
import re
import subprocess
import unicodedata
from tempfile import TemporaryDirectory
from urllib.parse import urlencode, urlsplit

from lxml import html

PORTAL = "https://ricampaignfinance.com/RIPublic/Filings.aspx"
DATA = Path(__file__).resolve().parents[1] / "data"
OUTPUT = DATA / "legislative-filings-2026.json"
NAME_SUFFIXES = {"jr", "sr", "ii", "iii", "iv"}


# Public portal spellings verified for these seats against the committee listing.
PORTAL_NAMES = {
    "Gregory Costantino": "Gregory J Costantino",
    "Joshua J. Giraldo": "Joshua J.D. Giraldo",
    "Susan Ann Donovan": "Susan R Donovan",
    "Virginia Susan Sosnowski": "V Susan Sosnowski",
}
PORTAL_SURNAMES = {
    "Mary Ann Shallcross Smith": "Shallcross",
    "Jessica de la Cruz": "de la Cruz",
}


def ascii_name(name):
    name = name.replace("’", "'")
    return unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()


def tokens(name):
    return re.findall(r"[a-z0-9]+", ascii_name(name).lower())

def name_key(name):
    return "".join(tokens(name))


def identity_parts(name):
    parts = tokens(name)
    if parts and parts[-1] in NAME_SUFFIXES:
        parts.pop()
    return parts


def compatible_name(expected, actual):
    left, right = identity_parts(expected), identity_parts(actual)
    if min(len(left), len(right)) < 2 or (left[0], left[-1]) != (right[0], right[-1]):
        return False
    if len(left) == 2 or len(right) == 2:
        return True
    return len(left) == len(right) and all(
        a == b or (min(len(a), len(b)) == 1 and a[0] == b[0])
        for a, b in zip(left[1:-1], right[1:-1])
    )


def seat_key(member):
    return member["chamber"], member["district"]


def fetch(url, cookies, fields=None):
    command = ["curl", "--fail", "--silent", "--show-error", "--location",
               "--max-time", "25", "--cookie", str(cookies), "--cookie-jar", str(cookies)]
    data = None
    if fields is not None:
        command += ["--data-binary", "@-"]
        data = urlencode(fields).encode()
    return html.fromstring(subprocess.check_output([*command, url], input=data))


def post(page, cookies, **fields):
    state = {node.get("name"): node.get("value", "") for node in
             page.xpath("//input[@type='hidden'][@name]")}
    return fetch(PORTAL, cookies, state | fields)


def date(value):
    return datetime.strptime(value, "%m/%d/%Y").date().isoformat()


def cells(row):
    return [" ".join(cell.text_content().split()) for cell in row.xpath("./td")]


def committee(member):
    with TemporaryDirectory() as temp:
        cookies = Path(temp) / "cookies"
        page = fetch(PORTAL, cookies)
        expected_name = PORTAL_NAMES.get(member["name"], member["name"])
        words = ascii_name(expected_name).split()
        if name_key(words[-1]) in NAME_SUFFIXES:
            words.pop()
        matches = []
        terms = (PORTAL_SURNAMES.get(member["name"]), words[-1].strip(",."), tokens(words[-1])[-1])
        for term in filter(None, dict.fromkeys(terms)):
            results = post(page, cookies, txtOrgLastName=term, lstDisplayResults="50",
                           lnkSubSearchOrg="Search")
            links = results.xpath("//a[starts-with(@id,'dgdOrgSearchResults') and contains(@id,'lnkOrgID')]")
            matches = [link for link in links if name_key(link.text_content()) == name_key(expected_name)]
            if not matches:
                matches = [link for link in links if compatible_name(expected_name, link.text_content())]
            if matches:
                break
        if len(matches) != 1:
            raise ValueError(f"{len(matches)} compatible committee matches")
        event = re.search(r"__doPostBack\('([^']+)'", matches[0].get("href"))[1]
        detail = post(results, cookies, __EVENTTARGET=event, __EVENTARGUMENT="")
        key = detail.xpath("string(//*[@id='lblOrgKey'])").strip()
        if not key.isdecimal():
            raise ValueError("committee ID unavailable")
        result_tables = detail.xpath("//table[@id='grdSearchResults']")
        if not result_tables:
            raise ValueError("filings table unavailable")
        filings = []
        for row in result_tables[0].xpath(".//tr")[1:]:
            values = cells(row)
            if len(values) != 8 or not values[1] or not values[2]:
                continue
            report_year = re.match(r"^(20[0-9]{2}) ", values[0])
            if not report_year or int(report_year[1]) < 2026:
                continue
            record = dict(zip(("label", "start", "end", "due", "status", "filed", "amended"), values[:7]))
            for field in ("start", "end", "due"):
                record[field] = date(record[field]) if record[field] else None
            links = row.xpath("./td[last()]//a[contains(@href,'FormName=RICF2')]/@href")
            record["documents"] = []
            if links:
                record["source"] = links[0]
                versions = fetch(links[0], cookies)
                table = versions.xpath("//table[@id='grdAmendments']")
                if not table:
                    raise ValueError(f"amendment table unavailable for {record['label']}")
                for version in table[0].xpath(".//tr")[1:]:
                    link = version.xpath(".//a[contains(@href,'.pdf')]/@href")
                    if not link:
                        continue
                    url = urlsplit(link[0])
                    if url.scheme != "https" or url.hostname != "ricampaignfinance.com" or not url.path.startswith(f"/ExportDocs/{key}-RICF2-"):
                        raise ValueError("unexpected source document URL")
                    version_data = cells(version)
                    record["documents"].append({"version": version_data[0], "filed": version_data[2], "url": link[0]})
            filings.append(record)
        return {"committee_id": key, "filings": sorted(filings, key=lambda row: row["start"])}


def mirror_filings(members):
    destination = DATA / "finance-documents" / "legislative"
    destination.mkdir(parents=True, exist_ok=True)
    documents = [document for member in members for filing in member.get("filings", [])
                 for document in filing["documents"]]
    urls = sorted({document["url"] for document in documents})

    def mirror(url):
        filename = urlsplit(url).path.rsplit("/", 1)[-1]
        if not re.fullmatch(r"[0-9]+-RICF2-[0-9]+-[A-Fa-f0-9-]+\.pdf", filename):
            return url, None
        target = destination / filename
        if not target.exists():
            try:
                content = subprocess.check_output(
                    ["curl", "--fail", "--silent", "--show-error", "--location",
                     "--max-time", "25", "--max-filesize", "15000000", url])
            except subprocess.SubprocessError:
                print(f"PDF unavailable for {filename}", flush=True)
                return url, None
            if not content.startswith(b"%PDF-") or not content.rstrip().endswith(b"%%EOF"):
                print(f"Invalid PDF response for {filename}", flush=True)
                return url, None
            target.write_bytes(content)
        return url, f"/data/finance-documents/legislative/{filename}"

    with ThreadPoolExecutor(max_workers=4) as pool:
        mirrors = dict(pool.map(mirror, urls))
    for document in documents:
        if mirrors[document["url"]]:
            document["local_url"] = mirrors[document["url"]]
    print(f"Mirrored {sum(path is not None for path in mirrors.values())} of {len(urls)} source PDFs")


def roster():
    races = json.loads((DATA / "general_results_2026.json").read_text())["races"]
    candidates = json.loads((DATA / "candidate_results_2026.json").read_text())["candidates"]
    members = []
    for race in races:
        candidates_in_race = [candidate for candidate in candidates if
                              (candidate["chamber"], candidate["district"], name_key(candidate["name"])) ==
                              (race["chamber"], race["district"], name_key(race["leader_name"]))]
        slug = candidates_in_race[0]["slug"] if len(candidates_in_race) == 1 else None
        members.append({"chamber": race["chamber"], "district": race["district"],
                        "name": race["leader_name"], "slug": slug})
    expected = {(chamber, district) for chamber, seats in (("house", 75), ("senate", 38))
                for district in range(1, seats + 1)}
    if len(members) != 113 or {(row["chamber"], row["district"]) for row in members} != expected:
        raise ValueError("expected one member per legislative district")
    return members


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--slug", help="refresh one member")
    parser.add_argument("--retry-unavailable", action="store_true", help="retry only unchecked districts")
    parser.add_argument("--mirror", action="store_true", help="keep verified PDFs in the site archive")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    members = roster()
    previous = {}
    if args.output.exists():
        roster_names = {seat_key(row): name_key(row["name"]) for row in members}
        previous = {seat_key(row): row for row in json.loads(args.output.read_text())["members"]
                    if name_key(row["name"]) == roster_names.get(seat_key(row))}
    targets = [row for row in members if not args.slug or row["slug"] == args.slug]
    if args.retry_unavailable:
        targets = [row for row in targets if previous.get(seat_key(row), {}).get('lookup_status') != 'checked']
        if not targets:
            return
    if not targets:
        parser.error("the requested slug was not found")
    failures = 0

    def refresh(member):
        try:
            return member | {"lookup_status": "checked"} | committee(member)
        except (ValueError, IndexError, subprocess.SubprocessError) as error:
            print(f"{member['name']}: {error}", flush=True)
            return previous.get(seat_key(member), {}) | member | {"lookup_status": "lookup unavailable"}

    with ThreadPoolExecutor(max_workers=4) as pool:
        for record in pool.map(refresh, targets):
            previous[seat_key(record)] = record
            failures += record["lookup_status"] != "checked"
    if failures == len(targets):
        raise SystemExit("No committee could be refreshed; leaving the existing index intact")
    output = {"year": 2026, "roster": "Reported leaders in the November 2026 legislative election",
              "source": PORTAL, "members": [previous.get(seat_key(row), row) | row for row in members]}
    if args.mirror:
        mirror_filings(output["members"])
    args.output.write_text(json.dumps(output, indent=2, ensure_ascii=False) + "\n")
    print(f"Refreshed {len(targets)-failures} of {len(targets)} requested committees", flush=True)


if __name__ == "__main__":
    main()
