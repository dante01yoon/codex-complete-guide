import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


URL = "https://quotes.toscrape.com/js/"
FIELDS = ("quote", "author")


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        try:
            page = browser.new_page()
            response = page.goto(URL, wait_until="domcontentloaded", timeout=20_000)
            if response is None or not response.ok:
                status = response.status if response else "no response"
                raise RuntimeError(f"Could not load {URL}: {status}")

            cards = page.locator(".quote")
            cards.first.wait_for(timeout=10_000)
            rows = [
                {
                    "quote": card.locator(".text").inner_text(timeout=5_000).strip(),
                    "author": card.locator(".author").inner_text(timeout=5_000).strip(),
                }
                for card in cards.all()
            ]
        finally:
            browser.close()

    if not rows or any(not row[field] for row in rows for field in FIELDS):
        raise ValueError("Expected a quote and an author for every row")

    output = Path(__file__).resolve().with_name("quotes.csv")
    with TemporaryDirectory(dir=output.parent) as directory:
        temporary_csv = Path(directory) / output.name
        with temporary_csv.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(rows)
        temporary_csv.replace(output)

    print(f"Saved {len(rows)} quotes to {output}")


if __name__ == "__main__":
    main()
