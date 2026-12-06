"""Run after `sh build.sh`: python3 tests/check-site.py (standard library only)."""
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
from struct import unpack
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
        self.brand_images, self.json_ld, self.icons = [], [], []
        self.intro_title, self.intro_logos, self.intro_links = [], [], []
        self.hero_sections, self.intro_videos, self.intro_video_sources = [], [], []
        self.h1_count = 0
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = a.get("class", "").split()
        scope = self.stack[-1][1] if self.stack else "page"
        if "data-site-header" in a or "data-site-footer" in a:
            scope = "shell"
        if tag == "a" and "wordmark" in classes:
            assert scope == "shell" and a.get("href") == "/" and a.get("aria-label") == "ExoMaintenance, accueil"
            scope = "wordmark"
        if tag == "img" and scope == "wordmark":
            landmark = next(t for t, _ in reversed(self.stack) if t in ("header", "footer"))
            assert a.get("alt", "").strip(), "missing brand image alternative"
            self.brand_images.append((landmark, a.get("src"), a.get("width"), a.get("height")))
        if tag == "script" and a.get("type") == "application/ld+json":
            scope = "json-ld"
        if tag == "nav" and a.get("id") == "main-navigation":
            scope = "nav"
            self.count["nav"] += 1
        for landmark, css in (("header", "masthead"), ("footer", "site-end")):
            if tag == landmark and css in classes:
                self.count[landmark] += 1
        if tag == "h1":
            self.h1_count += 1
        if tag == "section" and "home-hero" in classes:
            scope = "hero"
        if "hs-intro" in classes:
            assert scope == "hero" and self.stack[-1][0] == "section"
            self.hero_sections.append("intro")
            scope = "intro"
        if "home-intro-video" in classes:
            assert tag == "figure" and scope == "hero" and self.stack[-1][0] == "section"
            self.hero_sections.append("video")
            scope = "intro-video"
        if "data-hero-slider" in a:
            assert scope == "hero" and self.stack[-1][0] == "section"
            self.hero_sections.append("carousel")
            scope = "carousel"
        if scope == "intro-video" and tag == "video":
            self.intro_videos.append(a)
        if scope == "intro-video" and tag == "source" and self.stack[-1][0] == "video":
            self.intro_video_sources.append(a)
        in_intro = scope == "intro"
        if tag == "img" and in_intro:
            self.intro_logos.append(tuple(a.get(key) for key in ("src", "width", "height", "alt")))
        link_scope = "page" if scope in ("hero", "intro", "intro-video", "carousel") else scope
        if tag == "a" and "href" in a:
            self.links.append((link_scope, a["href"], a.get("aria-current"), "current" in classes))
            if in_intro:
                self.intro_links.append(a["href"])
        if tag == "link" and "icon" in a.get("rel", "").split():
            self.icons.append(a["href"])
        if "id" in a:
            self.ids[a["id"]] += 1
        if "aria-controls" in a and link_scope != "page":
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
        if self.stack and self.stack[-1][1] in ("page", "hero", "intro", "intro-video", "carousel", "json-ld") and data.strip():
            if self.stack[-1] == ("h1", "intro"):
                self.intro_title.append(data.strip())
            self.copy.append(data)
            if self.stack[-1][1] == "json-ld":
                self.json_ld.append(json.loads(data))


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


def check_fast_start_mp4(media, size):
    boxes = set()
    while (offset := media.tell()) < size:
        header = media.read(8)
        assert len(header) == 8, "truncated MP4 box header"
        length, kind = unpack(">I4s", header)
        header_size = 8
        if length == 1:
            extension = media.read(8)
            assert len(extension) == 8, "truncated MP4 extended box size"
            length, = unpack(">Q", extension)
            header_size = 16
        elif length == 0:
            length = size - offset
        if kind == b"uuid":
            header_size += 16
        assert header_size <= length <= size - offset, "invalid MP4 box size"
        if offset == 0:
            assert kind == b"ftyp" and length >= header_size + 8, "published video must be an MP4"
        if kind in (b"moov", b"mdat"):
            assert length > header_size, "empty MP4 index or media data"
        if kind == b"mdat":
            assert b"moov" in boxes, "put the MP4 index before the media data for fast playback"
        boxes.add(kind)
        media.seek(offset + length)
    assert {b"moov", b"mdat"} <= boxes, "MP4 is missing its index or media data"


def main():
    locs = [x.text for x in ET.parse(DIST / "sitemap.xml").findall(".//{*}loc")]
    urls = {urlsplit(u).path: u for u in locs}
    files = {clean_path(f.name): f for f in DIST.glob("*.html") if f.name != "404.html"}
    assert len(locs) == len(urls) and set(files) == set(urls), "sitemap must exactly match indexable output"
    aliases = {**{p: p for p in files}, **{"/" + f.name: p for p, f in files.items()}}
    pages = {p: Page(f) for p, f in files.items()}
    org, = (n for data in pages["/"].json_ld for n in data.get("@graph", []) if n.get("@type") == "Organization")
    logo = urlsplit(org["logo"])
    assert org["logo"] == urljoin(urls["/"], logo.path) and logo.path.startswith("/assets/design/") and logo.path.endswith(".png")
    png = (DIST / logo.path.lstrip("/")).read_bytes()
    assert png.startswith(b"\x89PNG\r\n\x1a\n") and not any(DIST.rglob("*.b64"))
    width, height = unpack(">II", png[16:24])
    expected_logos = [(landmark, logo.path, str(width), str(height)) for landmark in ("header", "footer")]
    home = pages["/"]
    assert home.h1_count == 1 and home.intro_title == ["Bureau d’études mécaniques et maintenance industrielle"]
    assert home.intro_logos == [(logo.path, str(width), str(height), "ExoMaintenance")]
    assert home.intro_links == ["/contact", "#expertises"], "the quote CTA must be in the static introduction"
    assert home.hero_sections == ["intro", "video", "carousel"], "the video must follow the full intro and precede the carousel"
    video, = home.intro_videos
    source, = home.intro_video_sources
    assert {"controls", "playsinline"} <= video.keys() and not {"autoplay", "muted", "loop"} & video.keys()
    assert video.get("preload") == "none" and (video.get("width"), video.get("height")) == ("1920", "1080")
    assert home.ids[video.get("aria-labelledby")] == 1, "the video needs an accessible label"
    assert video.get("poster") == "/assets/home/maintenance-atelier.svg"
    assert (DIST / video["poster"].lstrip("/")).is_file(), "missing video poster"
    assert source == {"src": "/assets/video/Adobe%20Express%20-%20maintenance-atelier%20%282%29.mp4", "type": "video/mp4"}
    clip = DIST / unquote(source["src"]).lstrip("/")
    assert clip.is_file(), "missing homepage video asset"
    size = clip.stat().st_size
    assert 16 < size <= 25 * 1024**2, "video is empty or exceeds the Cloudflare Pages per-asset limit"
    with clip.open("rb") as media:
        check_fast_start_mp4(media, size)
    graph = {p: set() for p in pages}
    internal = body_links = 0
    for p, page in pages.items():
        assert page.canons == [urls[p]] and page.count == {"header": 1, "nav": 1, "footer": 1}, p
        assert all(page.ids[control] == 1 for control in page.controls), (p, "aria-controls")
        assert page.brand_images == expected_logos and page.icons == [logo.path], (p, "shell and favicon must match the Organization logo")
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

    redirects = {}
    for line in (DIST / "_redirects").read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) == 3 and parts[0].startswith("/") and parts[2] == "301":
            redirects.setdefault(parts[0], parts[1])
    retired = 0
    for source in ROOT.glob("presse-*.html"):
        route = clean_path(source.name)
        target = redirects[route]
        assert target in pages and target not in redirects and route not in urls, route
        assert all(redirects[route + suffix] == target for suffix in (".html", "/")), route
        assert not (DIST / source.name).exists(), route
        fallback = Page(source)
        assert fallback.robots == ["noindex"] and [link[1] for link in fallback.links] == [target], route
        retired += 1
    press_assets = [path for path in redirects if path.startswith("/assets/press/")]
    for path in press_assets:
        assert redirects[path] in pages and not (DIST / path.lstrip("/")).exists(), path

    print(f"{len(seen)}/{len(pages)} sitemap pages reachable from /; {internal} canonical internal links "
          f"({body_links} in page content); one header/footer and correct active navigation per page.")
    print(f"Homepage headline, quote CTA, brand and intro video verified; {retired} retired press pages and "
          f"{len(press_assets)} illustrations redirected and excluded; 404 and robots.txt unchanged.")


if __name__ == "__main__":
    main()
