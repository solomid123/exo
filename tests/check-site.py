"""Run after `sh build.sh`: python3 tests/check-site.py (standard library only)."""
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
VOID = set("area base br col embed hr img input link meta param source track wbr".split())


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.stack, self.links, self.copy, self.canons, self.controls = [], [], [], [], []
        self.count, self.ids, self.robots = Counter(), Counter(), []
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = a.get("class", "").split()
        scope = self.stack[-1][1] if self.stack else "page"
        if "data-site-header" in a or "data-site-footer" in a:
            scope = "shell"
        if tag == "nav" and a.get("id") == "main-navigation":
            scope = "nav"
            self.count["nav"] += 1
        for landmark, css in (("header", "masthead"), ("footer", "site-end")):
            if tag == landmark and css in classes:
                self.count[landmark] += 1
        if tag == "a" and "href" in a:
            self.links.append((scope, a["href"], a.get("aria-current"), "current" in classes))
        if "id" in a:
            self.ids[a["id"]] += 1
        if "aria-controls" in a and scope != "page":
            self.controls.extend(a["aria-controls"].split())
        if tag == "link" and "canonical" in a.get("rel", "").split():
            self.canons.append(a["href"])
        if tag == "meta" and a.get("name") == "robots":
            self.robots.append(a.get("content", ""))
        if tag not in VOID:
            self.stack.append((tag, scope))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if self.stack and self.stack[-1][1] == "page" and data.strip():
            self.copy.append(data)


def clean_path(name):
    return "/" if name == "index.html" else "/" + name[:-5]


def expected_body_href(href, base, paths):
    if not href or href.startswith(("#", "?")):
        return href
    target = urlsplit(urljoin(base, href))
    if (target.scheme, target.netloc) != ("https", "www.exomaintenance.fr"):
        return href
    clean = paths.get(target.path)
    if not clean:
        return href
    suffix_at = min((href.index(c) for c in "?#" if c in href), default=len(href))
    return clean + href[suffix_at:]


def main():
    locs = [x.text for x in ET.parse(DIST / "sitemap.xml").findall(".//{*}loc")]
    urls = {urlsplit(u).path: u for u in locs}
    files = {clean_path(f.name): f for f in DIST.glob("*.html") if f.name != "404.html"}
    assert len(locs) == len(urls) and set(files) == set(urls), "sitemap must exactly match indexable output"
    aliases = {**{p: p for p in files}, **{"/" + f.name: p for p, f in files.items()}}
    pages = {p: Page(f) for p, f in files.items()}
    graph = {p: set() for p in pages}
    internal = body_links = 0
    for p, page in pages.items():
        assert page.canons == [urls[p]] and page.count == {"header": 1, "nav": 1, "footer": 1}, p
        assert all(page.ids[control] == 1 for control in page.controls), (p, "aria-controls")
        original = Page(ROOT / files[p].name)
        body = [h for scope, h, _, _ in page.links if scope == "page"]
        assert body == [expected_body_href(h, urls[p], aliases) for _, h, _, _ in original.links], p
        assert page.copy == original.copy, (p, "page copy changed")
        body_links += sum(h.startswith("/") for h in body)
        group = next((hub for prefix, hub in (("/service-", "/services"), ("/secteur-", "/industries"), ("/projet-", "/projects"), ("/blog-", "/blog"), ("/presse-", "/presse")) if p.startswith(prefix)), p)
        nav = [(h, a, active) for scope, h, a, active in page.links if scope == "nav"]
        assert [h for h, _, active in nav if active] == [group], (p, "active section")
        assert [h for h, a, _ in nav if a == "page"] == ([p] if any(h == p for h, _, _ in nav) else []), (p, "aria-current")
        for _, h, _, _ in page.links:
            t = urlsplit(urljoin(urls[p], h))
            if (t.scheme, t.netloc) != ("https", "www.exomaintenance.fr"):
                continue
            if not h.startswith(("#", "?")):
                assert h.startswith("/") and not h.startswith("//") and t.path in pages, (p, h)
                internal += 1
                graph[p].add(t.path)
            if t.fragment:
                assert pages[t.path].ids[unquote(t.fragment)] == 1, (p, h, "fragment")
    seen = {"/"}
    while new := {t for s in seen for t in graph[s]} - seen:
        seen |= new
    assert seen == set(pages), ("not reachable without JS", set(pages) - seen)
    for name in ("404.html", "robots.txt", "sitemap.xml", "_headers", "_redirects"):
        assert (DIST / name).read_bytes() == (ROOT / name).read_bytes(), name
    not_found = Page(DIST / "404.html")
    assert "noindex" in not_found.robots and all(h in pages for _, h, _, _ in not_found.links)
    assert "/404" not in urls and "/404.html" not in urls
    print(f"{len(seen)}/{len(pages)} sitemap pages reachable from /; {internal} canonical internal links "
          f"({body_links} in page content); one header/footer and correct active navigation per page; 404 and crawl controls unchanged.")


if __name__ == "__main__":
    main()
