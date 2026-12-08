import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


URL = "https://quotes.toscrape.com/js/"


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            page = browser.new_page()
            response = page.goto(URL, wait_until="domcontentloaded")
            if response is None or not response.ok:
                status = response.status if response is not None else "no response"
                raise RuntimeError(f"Could not load {URL}: {status}")

            cards = page.locator(".quote")
            cards.first.wait_for(state="visible")
            quotes = []
            for card in cards.all():
                quote = card.locator(".text").inner_text().strip()
                author = card.locator(".author").inner_text().strip()
                if not quote or not author:
                    raise ValueError("A quote card is missing its quote or author")
                quotes.append((quote, author))
        finally:
            browser.close()

    output = Path(__file__).resolve().with_name("quotes.csv")
    with TemporaryDirectory(dir=output.parent) as directory:
        temporary_csv = Path(directory) / output.name
        with temporary_csv.open("w", encoding="utf-8", newline="") as file:
            writer = csv.writer(file)
            writer.writerow(("quote", "author"))
            writer.writerows(quotes)
        temporary_csv.replace(output)

    print(f"Saved {len(quotes)} quotes to {output}")


if __name__ == "__main__":
    main()
