"""Collects used-car listings from autoboom.co.il into data/autoboom_raw.csv.

NOTE: this scraper no longer works because the website blocks it. It is kept to document how the dataset was
collected. Running it would OVERWRITE data/autoboom_raw.csv, so do not run it unless you really want to
replace the data. It needs two extra packages that the rest of the project does not:
    pip install selenium beautifulsoup4

How it works: for every manufacturer it opens the listing pages in a headless Chrome, collects the link of
every ad, opens each ad and reads the price, year, mileage and the specification table from the page.
"""
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock

import pandas as pd
from bs4 import BeautifulSoup
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from config import DATA_DIR, RAW_CSV

MANUFACTURERS = ['kia', 'toyota', 'hyundai', 'skoda', 'mazda', 'nissan', 'chevrolet', 'honda',
                 'mitsubishi', 'peugeot', 'suzuki', 'audi', 'ford', 'subaru']
PAGES_PER_MANUFACTURER = 30
NUM_THREADS = 3  # number of browsers that run in parallel (one manufacturer each)

# Several threads print at the same time, so printing is protected by a lock to keep the lines from mixing
print_lock = Lock()


def safe_print(*args):
    with print_lock:
        print(*args)


def create_driver():
    """A headless Chrome that looks like a normal desktop browser."""
    options = Options()
    options.add_argument('--headless')
    options.add_argument('--no-sandbox')
    options.add_argument('--disable-dev-shm-usage')
    options.add_argument('user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36')
    return webdriver.Chrome(options=options)


def get_param(soup, label_text):
    """Read one row of the specification table, e.g. get_param(soup, 'Transmission') -> 'Automatic'."""
    for param in soup.select('.offer_param'):
        label = param.select_one('.offer_param__label')
        value = param.select_one('.offer_param__value')
        if label and value and label_text.lower() in label.get_text().lower():
            return value.get_text(strip=True) or None
    return None


def text_next_to_icon(soup, icon_class, **get_text_options):
    """The text that sits in the same box as an icon (the page shows mileage, year and owners as icon + text)."""
    icon = soup.select_one(icon_class)
    box = icon.find_parent('div') if icon else None
    return box.get_text(**get_text_options) if box else None


def first_number(pattern, text):
    """The first match of a regex with one group, as an int (None if there is no match)."""
    match = re.search(pattern, text) if text else None
    return int(re.sub(r'[^\d]', '', match.group(1))) if match else None


def parse_engine(engine_text):
    """'1.4 l / 100 hp / Gasoline' -> (1.4, 100, 'Gasoline'). Missing parts are None."""
    if not engine_text:
        return None, None, None
    liters = re.search(r'(\d+\.\d+)', engine_text)
    horsepower = re.search(r'(\d+)\s*hp', engine_text)
    fuel = re.search(r'hp\s*/\s*(\w+)', engine_text)
    return (float(liters.group(1)) if liters else None,
            int(horsepower.group(1)) if horsepower else None,
            fuel.group(1) if fuel else None)


def get_ad_links(driver, manufacturer, page):
    """The links of all ads on one listing page (an empty list if the page has no ads)."""
    driver.get(f'https://autoboom.co.il/en/used/cars/{manufacturer}?year_from=2015&page={page}')
    try:
        WebDriverWait(driver, 10).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, '.offer_card__visible'))
        )
    except Exception:  # no ads appeared in 10 seconds: probably we are past the last page
        return []
    soup = BeautifulSoup(driver.page_source, 'html.parser')
    cards = soup.select('.offer_card__visible')
    return ['https://autoboom.co.il' + card.get('href', '') for card in cards if card.get('href')]


def scrape_ad(driver, url):
    """Open one ad and return its details as a dict (None if anything goes wrong)."""
    try:
        driver.get(url)
        WebDriverWait(driver, 10).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, '.offer_info__price'))
        )

        # Price, mileage, year and owners are visible right away, so read them BEFORE clicking the button
        soup = BeautifulSoup(driver.page_source, 'html.parser')

        price_element = soup.select_one('.offer_info__price span')
        price = int(re.sub(r'[^\d]', '', price_element.get_text())) if price_element else None

        mileage = first_number(r'([\d\xa0\s]+)km', text_next_to_icon(soup, '.u_icon-speed_indicator', strip=True))
        year = first_number(r'(\d{4})', text_next_to_icon(soup, '.u_icon-calendar'))
        hand = first_number(r'(\d+)', text_next_to_icon(soup, '.u_icon-hand'))

        # The rest of the specification is hidden until "Show all data" is clicked
        try:
            button = WebDriverWait(driver, 10).until(
                EC.element_to_be_clickable((By.CSS_SELECTOR, '.base_block__show_all'))
            )
            button.click()
            time.sleep(1)
        except Exception:  # the button is missing on some ads, the table is then already fully shown
            pass
        soup = BeautifulSoup(driver.page_source, 'html.parser')

        # Manufacturer and model are written in the URL: .../<manufacturer>/<model>/<ad id>
        url_parts = url.strip('/').split('/')
        manufacturer = url_parts[-3].replace('-', ' ').title()
        model = url_parts[-2].replace('-', ' ').title()

        engine_liters, horsepower, fuel = parse_engine(get_param(soup, 'Engine'))

        return {
            'manufacturer': manufacturer,
            'model': model,
            'submodel': get_param(soup, 'Trim version'),
            'year': year,
            'hand': hand,
            'mileage': mileage,
            'engine_liters': engine_liters,
            'horsepower': horsepower,
            'fuel': fuel,
            'transmission': get_param(soup, 'Transmission'),
            'drive_type': get_param(soup, 'Type of drive'),
            'body_color': get_param(soup, 'Body color'),
            'price': price,
        }

    except Exception as error:  # one bad ad must not stop the whole run
        safe_print(f'error scraping {url}: {error}')
        return None


def scrape_manufacturer(manufacturer):
    """Scrape all pages of one manufacturer with its own browser. Also saves <manufacturer>_data.csv."""
    driver = create_driver()
    results = []
    tag = manufacturer.upper()

    try:
        for page in range(1, PAGES_PER_MANUFACTURER + 1):
            safe_print(f'[{tag}] page {page}/{PAGES_PER_MANUFACTURER}...')

            ad_links = get_ad_links(driver, manufacturer, page)
            safe_print(f'[{tag}] found {len(ad_links)} ads on page {page}')

            for ad_url in ad_links:
                ad = scrape_ad(driver, ad_url)
                if ad:
                    results.append(ad)
                time.sleep(0.5)  # be polite to the server

            safe_print(f'[{tag}] so far {len(results)} ads total')
            time.sleep(1)
    finally:
        driver.quit()  # always close the browser, even after an error

    pd.DataFrame(results).to_csv(os.path.join(DATA_DIR, f'{manufacturer}_data.csv'), index=False)
    safe_print(f'[{tag}] saved {len(results)} ads -> {manufacturer}_data.csv')
    return results


def scrape_all():
    all_results = []

    # Run NUM_THREADS manufacturers in parallel. A thread is a good fit here because
    # most of the time is spent waiting for web pages, not computing.
    with ThreadPoolExecutor(max_workers=NUM_THREADS) as executor:
        futures = {executor.submit(scrape_manufacturer, m): m for m in MANUFACTURERS}

        for future in as_completed(futures):
            manufacturer = futures[future]
            try:
                results = future.result()
                all_results.extend(results)
                safe_print(f'\n[DONE] {manufacturer.upper()} finished with {len(results)} ads')
            except Exception as error:
                safe_print(f'\n[ERROR] {manufacturer.upper()} failed: {error}')

    # Combine all manufacturers into the one file that the rest of the pipeline reads
    df = pd.DataFrame(all_results)
    df.to_csv(RAW_CSV, index=False)
    safe_print(f'\nin total: {len(df)} ads saved in autoboom_raw.csv')
    return df


if __name__ == '__main__':
    print(scrape_all().head())
