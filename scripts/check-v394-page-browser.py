"""Check Vite HTML entry assets against the exact audited distribution."""
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

class EntryAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == "script" and attributes.get("type") == "module":
            self.references.append(("module", attributes.get("src")))
        elif tag == "link" and attributes.get("rel") in ("stylesheet", "modulepreload"):
            self.references.append((attributes["rel"], attributes.get("href")))

def main():
    public = Path(sys.argv[1])
    parser = EntryAssets()
    parser.feed((public / "index.html").read_text())
    kinds = {kind for kind, _ in parser.references}
    if kinds != {"module", "modulepreload", "stylesheet"}:
        raise ValueError()
    for kind, ref in parser.references:
        extension = "css" if kind == "stylesheet" else "js"
        if not ref or not re.fullmatch(r"/assets/[A-Za-z0-9_-]+\." + extension, ref):
            raise ValueError()
        asset = public / ref[1:]
        if asset.is_symlink() or not asset.is_file() or asset.stat().st_size == 0:
            raise ValueError()

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, UnicodeError):
        sys.exit("Audited browser entry verification failed.")
