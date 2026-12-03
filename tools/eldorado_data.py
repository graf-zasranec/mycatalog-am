"""Read only the current product/card, never recommendations or the old price."""
import re
from bs4 import BeautifulSoup


def primary_color(title):
    labels = {'wht':'White','white':'White','blk':'Black','black':'Black','blu':'Blue','blue':'Blue','grey':'Grey','gray':'Grey','silver':'Silver','gold':'Gold','green':'Green','pink':'Pink','purple':'Purple','pur':'Purple','red':'Red','beige':'Beige','navy':'Navy','mint':'Mint','teal':'Teal','inox':'Inox'}
    matches = re.findall(r'(?<![A-Za-z])(light[ -]blue|dark[ -]blue|'+'|'.join(labels)+r')(?![A-Za-z])', title, re.I)
    finishes = {labels.get(m.lower(),m.title()) for m in matches}
    return next(iter(finishes)) if len(finishes) == 1 else None


def product_row(html, url):
    soup = BeautifulSoup(html, 'html.parser')
    heading = soup.find('h1')
    primary = soup.select_one('.product-info-main, .istore-product-info-main')
    form = soup.select_one('#product_addtocart_form')
    if not heading or not primary or not form:
        raise ValueError('No primary product and purchase form (blocked/changed page)')
    title = heading.get_text(' ', strip=True)
    button = form.select_one('#product-addtocart-button')
    preorder = False
    if button:
        # Magento also enables this control for pre-orders. The owner keeps pre-order offers and
        # tags them (2026-11-12, as iSpace and iStore already do): a live pre-order button is an
        # offer a buyer can take, marked preorder so the page says so.
        preorder = bool(re.search(r'pre[\s-]*order|նախապատվ|предзаказ',
                                  button.get_text(' ', strip=True), re.I))
        stock = not button.has_attr('disabled') and 'disabled' not in button.get('class', [])
    elif primary.select_one('a[href*="productalert/add/stock"]') or re.search(
            r'notify|out of stock|unavailable|առկա չէ|ծանուց', primary.get_text(' ', strip=True), re.I):
        stock = False
    else:
        raise ValueError('Purchase control missing without explicit stock evidence')
    prices = [round(float(el['data-price-amount'])) for el in
              primary.select('[data-price-type="finalPrice"][data-price-amount]')]
    # Unavailable pages omit their price; never borrow one from recommendations.
    if not prices and not stock:
        prices = [0]
    if not prices or len(set(prices)) != 1:
        raise ValueError('Missing or conflicting primary final price')
    if prices[0] <= 0 and stock:
        raise ValueError('In-stock product has no positive cash price')
    row = dict(url=url, title=title, price=prices[0], inStock=stock, detailVerified=True,
               preorder=bool(button and stock and preorder))
    finish = primary_color(title)
    if finish is None:
        # The page's own spec list: <li><div class="detail_name">Color</div><div class="detail_unit">White</div>
        # (KitchenAid 5KEK1701EPL, 28 Nov 2026). The first such list is this product's.
        # Live pages keep it in the tabs under the product (.tabs_container), outside .product-info-main
        # (3 Dec: scoping it to the main block dropped every spec-list colour); recommendations never count.
        items = soup.select(', '.join(f'{c} ul.details_inner li' for c in
                                      ('.product-info-main', '.tabs_container', '.product.info.detailed')))
        items = items or [li for li in soup.select('ul.details_inner li') if not li.find_parent(
            class_=re.compile(r'related|upsell|crosssell|widget|products-grid|recommend'))]
        for li in items:
            name, unit = li.select_one('.detail_name'), li.select_one('.detail_unit')
            if name and unit and re.fullmatch(r'colou?r', name.get_text(strip=True), re.I):
                finish = unit.get_text(' ', strip=True) or None
                break
    if finish is not None:
        row['color'] = finish
    # Keep each fixed SKU's configuration. The title can omit RAM and storage.
    detailed = soup.select_one('.product-info-detailed')
    text = detailed.get_text(' ', strip=True) if detailed else ''
    for key, pattern in [
        ('ram', r'(?:Operative memory\s*\(RAM\)|RAM)\s*[-:]?\s*(\d+)\s*GB'),
        ('storage', r'(?:Built-in memory|Storage|Internal memory\s*\(SSD\)|SSD Drive)\s*[-:]?\s*(\d+)\s*(GB|TB)'),
    ]:
        match = re.search(pattern, text, re.I)
        if match:
            value = int(match[1]) * (1024 if key == 'storage' and match[2].upper() == 'TB' else 1)
            # An 8GB "internal memory" label cannot create 8GB phone storage.
            if key != 'storage' or value >= 32:
                row[key] = value
    return row


def category_rows(html):
    soup = BeautifulSoup(html, 'html.parser')
    rows = []
    # Eldorado renamed the card wrapper (by 2026-10-24 it is li.product-item-loader); the old
    # selector matched nothing and every aisle read as empty.
    for card in soup.select('.product-item') or soup.select('li.product-item-loader'):
        name = card.select_one('a.product_name.combo_link')
        price = card.select_one('[data-price-type="finalPrice"][data-price-amount]')
        if not name or not price:
            continue
        image = next((el.get('src') for el in card.select('img')
                      if '/media/catalog/product/' in el.get('src', '')), None)
        row = dict(url=name.get('href'), title=name.get_text(' ', strip=True),
                   price=round(float(price['data-price-amount'])),
                   inStock=not bool(card.select_one('.stock.unavailable')),
                   detailVerified=False)
        if image:
            row['image'] = re.sub(r'/cache/[0-9a-f]{32}/', '/', image)
        rows.append(row)
    # Eldorado's Apple corner (istore/*, 2026-11) draws its own card: title link, a plain
    # "AMD 31,900" price and no Magento price attribute, so the loop above skips every card.
    for card in soup.select('.istore-product-card'):
        name = card.select_one('a.istore-card-title')
        price = card.select_one('.istore-price-final')
        digits = re.sub(r'\D', '', price.get_text()) if price else ''
        if not name or not digits:
            continue
        image = next((el.get('src') for el in card.select('img')
                      if '/media/catalog/product/' in el.get('src', '')), None)
        row = dict(url=name.get('href'), title=name.get_text(' ', strip=True), price=int(digits),
                   inStock=bool(card.select_one('form[data-role="tocart-form"]')),
                   detailVerified=False)
        if image:
            row['image'] = re.sub(r'/cache/[0-9a-f]{32}/', '/', image)
        rows.append(row)
    return rows

