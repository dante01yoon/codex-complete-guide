import csv
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from time import sleep
from urllib.request import urlopen


BASE_URL = "https://books.toscrape.com/"
PAGE_PATHS = ("", "catalogue/page-2.html", "catalogue/page-3.html")
FIELDS = ("title", "price", "availability", "rating")
RATINGS = {"One": 1, "Two": 2, "Three": 3, "Four": 4, "Five": 5}


class BookListParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.books = []
        self.book = None
        self.in_heading = False
        self.text_field = None
        self.text_parts = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = (attributes.get("class") or "").split()
        if tag == "article" and "product_pod" in classes:
            self.book = {}
        if self.book is None:
            return

        if tag == "h3":
            self.in_heading = True
        elif tag == "a" and self.in_heading:
            self.book["title"] = (attributes.get("title") or "").strip()
        elif tag == "p":
            if "star-rating" in classes:
                rating = next((RATINGS[name] for name in classes if name in RATINGS), None)
                self.book["rating"] = rating
            elif "price_color" in classes:
                self.text_field = "price"
            elif "instock" in classes and "availability" in classes:
                self.text_field = "availability"

    def handle_data(self, data):
        if self.text_field:
            self.text_parts.append(data)

    def handle_endtag(self, tag):
        if self.book is None:
            return
        if tag == "h3":
            self.in_heading = False
        elif tag == "p" and self.text_field:
            self.book[self.text_field] = " ".join("".join(self.text_parts).split())
            self.text_field = None
            self.text_parts.clear()
        elif tag == "article":
            missing = [field for field in FIELDS if not self.book.get(field)]
            if missing:
                raise ValueError(f"Missing book fields: {', '.join(missing)}")
            self.books.append(self.book)
            self.book = None


def main():
    books = []
    for page, path in enumerate(PAGE_PATHS, start=1):
        if page > 1:
            sleep(1)

        url = BASE_URL + path
        with urlopen(url, timeout=20) as response:
            html = response.read().decode("utf-8")

        parser = BookListParser()
        try:
            parser.feed(html)
            parser.close()
            if len(parser.books) != 20:
                raise ValueError(f"Expected 20 books, found {len(parser.books)}")
        except ValueError as error:
            raise ValueError(f"{url}: {error}") from error

        books.extend(parser.books)
        print(f"Page {page}: {len(parser.books)} books")

    output = Path(__file__).resolve().with_name("books.csv")
    with TemporaryDirectory(dir=output.parent) as directory:
        temporary_csv = Path(directory) / output.name
        with temporary_csv.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(books)
        temporary_csv.replace(output)

    print(f"Saved {len(books)} books to {output}")


if __name__ == "__main__":
    main()
