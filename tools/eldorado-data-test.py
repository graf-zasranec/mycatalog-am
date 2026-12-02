import unittest
import importlib.util
import json
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
from datetime import datetime, timezone
from eldorado_data import product_row, category_rows


def page(price_markup, control='<button id="product-addtocart-button">ADD TO CART</button>', extra=''):
    return ('<h1>Sony WH-CH720N Blue</h1><div class="product-info-main">' + price_markup +
            '<form id="product_addtocart_form">' + control + '</form></div>' + extra)


class EldoradoDataTests(unittest.TestCase):
    def test_sale_final_not_struck_price_or_related_product(self):
        row = product_row(page('<span data-price-type="oldPrice" data-price-amount="57900"></span>'
                               '<span data-price-type="finalPrice" data-price-amount="39900"></span>',
                               extra='<div class="related"><span data-price-type="finalPrice" data-price-amount="500"></span></div>'), 'url')
        self.assertEqual(row['price'], 39900)

    def test_apple_corner_sale_and_preorder_use_primary_purchase_form(self):
        # Saved Dec 2 Apple-corner structure; the chat widget also has a cart button.
        for label, amount in [('Buy', 75900), ('Preorder', 599900)]:
            html = ('<h1>Apple product</h1><button class="tocart">Add to Cart</button>'
                    '<div class="istore-product-info-main">'
                    '<span data-price-type="oldPrice" data-price-amount="999999"></span>'
                    f'<span data-price-type="finalPrice" data-price-amount="{amount}"></span>'
                    f'<form id="product_addtocart_form"><button id="product-addtocart-button">{label}</button></form></div>')
            row = product_row(html, 'url')
            self.assertEqual(row['price'], amount)
            self.assertTrue(row['inStock'])
            self.assertEqual(row['preorder'], label == 'Preorder')

    def test_unavailable_product_without_price_does_not_read_recommendations(self):
        html = page('', '<button>Notify me when this product is in stock</button>',
                    '<span data-price-type="finalPrice" data-price-amount="500"></span>')
        row = product_row(html, 'url')
        self.assertFalse(row['inStock'])
        self.assertEqual(row['price'], 0)

    def test_colour_from_spec_list_when_title_has_none(self):
        html = page('<span data-price-type="finalPrice" data-price-amount="99000"></span>').replace('Sony WH-CH720N Blue', 'KITCHENAID (5KEK1701EPL)')
        html += '<ul class="details_inner"><li><div class="detail_name">Color</div>\n<div class="detail_unit">\n White </div></li></ul>'
        self.assertEqual(product_row(html, 'url')['color'], 'White')
        self.assertEqual(product_row(page('<span data-price-type="finalPrice" data-price-amount="58000"></span>').replace('Sony WH-CH720N Blue', 'JBL Charge 6PUR'), 'url')['color'], 'Purple')

    def test_expired_sale_reads_regular_price(self):
        self.assertEqual(product_row(page('<span data-price-type="finalPrice" data-price-amount="57900"></span>'), 'url')['price'], 57900)

    def test_recommendation_add_to_cart_cannot_make_product_available(self):
        row = product_row(page('<span data-price-type="finalPrice" data-price-amount="72900"></span>',
                               '<button>Notify me when this product is in stock</button>',
                               '<button id="product-addtocart-button">ADD TO CART</button>'), 'url')
        self.assertFalse(row['inStock'])

    def test_real_notify_link_outside_purchase_form_is_unavailable(self):
        html = page('<span data-price-type="finalPrice" data-price-amount="72900"></span>',
                    '<button id="buy-now">BUY 1 CLICK</button>').replace('</form></div>',
                    '</form><a>Notify me when this product is in stock</a></div>')
        self.assertFalse(product_row(html, 'url')['inStock'])

    def test_armenian_stock_alert_is_unavailable_without_cart_control(self):
        html = page('<span data-price-type="finalPrice" data-price-amount="51900"></span>',
                    '<button class="product_one_click_order">ԳՆԵԼ ՀԻՄԱ</button>').replace('</form></div>',
                    '</form><a href="/am/productalert/add/stock/product_id/22633/">Տեղեկացրեք ինձ</a></div>')
        row = product_row(html, 'url')
        self.assertFalse(row['inStock'])
        self.assertEqual(row['price'], 51900)
        # A recommendation's alert must not withdraw an available primary product.
        available = page('<span data-price-type="finalPrice" data-price-amount="51900"></span>',
                         extra='<a href="/am/productalert/add/stock/product_id/22633/">Տեղեկացրեք ինձ</a>')
        self.assertTrue(product_row(available, 'url')['inStock'])

    def test_disabled_purchase_control_is_unavailable(self):
        self.assertFalse(product_row(page('<span data-price-type="finalPrice" data-price-amount="57900"></span>',
                                         '<button id="product-addtocart-button" disabled></button>'), 'url')['inStock'])

    def test_enabled_preorder_control_is_a_tagged_offer(self):
        # Owner, 2026-11-12: keep pre-order offers, tag them Pre-order.
        for label in ['PRE ORDER', 'Pre-order', 'Նախապատվեր', 'Предзаказ']:
            with self.subTest(label=label):
                html = page('<span data-price-type="finalPrice" data-price-amount="27900"></span>',
                            '<button id="product-addtocart-button">' + label + '</button>')
                row = product_row(html, 'url')
                self.assertTrue(row['inStock'])
                self.assertTrue(row['preorder'])

    def test_blocked_or_changed_layout_is_not_success(self):
        for html in ['<h1>Sorry, you have been blocked</h1>', page('', control='')]:
            with self.assertRaises(ValueError):
                product_row(html, 'url')

    def test_related_price_cannot_fill_missing_primary_price(self):
        with self.assertRaises(ValueError):
            product_row(page('', extra='<span data-price-type="finalPrice" data-price-amount="130000"></span>'), 'url')

    def test_fixed_sku_specs_when_title_has_no_memory(self):
        row = product_row(page('<span data-price-type="finalPrice" data-price-amount="94900"></span>',
                               extra='<div class="product-info-detailed">Storage - 128 GB RAM - 4 GB</div>'), 'url')
        self.assertEqual((row['ram'], row['storage']), (4, 128))

    def test_primary_finish_replaces_inherited_default_color(self):
        html = page('<span data-price-type="finalPrice" data-price-amount="10900"></span>').replace('Sony WH-CH720N Blue','Redmi Buds 8 lite BHR08OLGL White')
        row = product_row(html,'https://eldorado.am/en/bhr08olgl-white')
        self.assertEqual(row.get('color'),'White')

    def test_color_is_a_whole_primary_title_word(self):
        html = page('<span data-price-type="finalPrice" data-price-amount="10900"></span>').replace('Sony WH-CH720N Blue','Wireless Bluetooth headphones')
        self.assertNotIn('color',product_row(html,'url'))

    def test_card_boundaries_do_not_borrow_next_card_price(self):
        html = '<li class="product-item"><a class="product_name combo_link" href="a">A</a></li>' \
               '<li class="product-item"><a class="product_name combo_link" href="b">B</a><span data-price-type="finalPrice" data-price-amount="50000"></span></li>'
        self.assertEqual([r['url'] for r in category_rows(html)], ['b'])

    def test_catalogue_sources_seed_only_exact_merchant_product_urls_without_identity_pin(self):
        spec = importlib.util.spec_from_file_location('eldorado_fetch_sources_test', Path(__file__).with_name('eldorado-fetch.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            exact = 'https://eldorado.am/en/air-conditioner-tcl-tac-09chsd-zg31i'
            products = [dict(id='tcl-model', name='TCL model', sources=[exact,
                'https://eldorado.am/en/climate', 'https://eldorado.am.evil.test/en/fake',
                'https://eldorado.am/en/item?search=x', 'https://other.am/en/model'])]
            (root / 'data/phones.json').write_text(json.dumps(products), encoding='utf-8')
            with patch.object(module, 'ROOT', root):
                rows = module.known_offers()
            self.assertIn(exact, rows)
            self.assertEqual(rows[exact]['price'], 0)
            self.assertFalse(rows[exact]['detailVerified'])
            self.assertNotIn('id', rows[exact])
            self.assertEqual(list(rows), [exact])

    def test_link_pin_seeds_unlisted_exact_product_without_seeding_its_price(self):
        spec = importlib.util.spec_from_file_location('eldorado_fetch_pin_test', Path(__file__).with_name('eldorado-fetch.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            url = 'https://eldorado.am/en/sony-playstation-5-pro-2tb'
            (root / 'data/links.csv').write_text(
                'id,shop,shopTitle,price,url\n'
                f'sony-ps5-pro,eldorado,Sony PlayStation 5 Pro 2TB,449000,{url}\n'
                'phony,eldorado,Other product,2000,https://eldorado.am.evil.test/en/other\n'
                'phony,eldorado,Category,3000,https://eldorado.am/en/catalog/product/view/1\n',
                encoding='utf-8')
            with patch.object(module, 'ROOT', root):
                rows = module.known_offers()
            self.assertEqual(list(rows), [url])
            self.assertEqual(rows[url]['id'], 'sony-ps5-pro')
            self.assertEqual(rows[url]['price'], 0)
            self.assertFalse(rows[url]['detailVerified'])

    def test_failed_refresh_preserves_cache_and_its_old_date(self):
        self.run_refresh('', 1, 39900, '2026-10-10')

    def test_live_expired_sale_replaces_old_cache(self):
        result = self.run_refresh(page('<span data-price-type="finalPrice" data-price-amount="57900"></span>'), 0, 57900)
        self.assertTrue(result['detailVerified'])
        self.assertIn('checkedAt', result)
        self.assertEqual(result['checked'], result['checkedAt'][:10])

    def test_checks_after_midnight_use_the_actual_read_date(self):
        self.run_refresh(page('<span data-price-type="finalPrice" data-price-amount="57900"></span>'),
                         0, 57900, "2026-12-01", midnight=True)

    def run_refresh(self, html, exit_code, price, day=None, midnight=False):
        spec = importlib.util.spec_from_file_location('eldorado_fetch_test', Path(__file__).with_name('eldorado-fetch.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            url = 'https://eldorado.am/en/sony-wh-ch720n-blue'
            previous = dict(url=url, title='Sony WH-CH720N Blue', price=39900, checked='2026-10-10', detailVerified=True)
            out = root / 'data/eldorado.json'
            out.write_text(json.dumps([previous]), encoding='utf-8')
            (root / 'data/prices.json').write_text(json.dumps({'offers': {'sony': [dict(previous, shop='eldorado')]}}), encoding='utf-8')
            actual_now = datetime.now(timezone.utc)
            started = datetime(2026, 11, 30, 23, 59, tzinfo=timezone.utc) if midnight else actual_now
            finished = datetime(2026, 12, 1, 0, 1, tzinfo=timezone.utc) if midnight else actual_now
            with patch.object(module, 'datetime', wraps=datetime) as clock, patch.object(module, 'ROOT', root), patch.object(module, 'OUT', out), patch.object(module, 'get', return_value=html), \
                    patch.object(module.time, 'sleep'), patch.object(sys, 'argv', ['eldorado-fetch.py', '--offers-only', '--recheck-hours', '0']):
                clock.now.side_effect = [started, finished, finished]
                self.assertEqual(module.main(), exit_code)
            result = json.loads(out.read_text(encoding='utf-8'))[0]
            self.assertEqual(result['price'], price)
            if day:
                self.assertEqual(result['checked'], day)
            return result


class EldoradoBatchTests(unittest.TestCase):
    def reader(self):
        spec = importlib.util.spec_from_file_location('eldorado_batch_test', Path(__file__).with_name('eldorado-fetch.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_batches_resume_oldest_first_and_do_not_repeat_failed_urls(self):
        module = self.reader()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            out = root / 'data/eldorado.json'
            # Deliberately newest-first input: stale price checks must win over file order.
            known = {f'https://eldorado.am/en/item-{i}': dict(url=f'https://eldorado.am/en/item-{i}', title='Sony Blue', price=39900,
                     checked=f'2020-01-0{i}', checkedAt=f'2020-01-0{i}T00:00:00+00:00', detailVerified=True) for i in [5, 4, 3, 2, 1]}
            out.write_text(json.dumps(list(known.values())), encoding='utf-8')
            skip = root / 'skip.json'
            skip.write_text('[]', encoding='utf-8')
            called = []
            def get(url):
                called.append(url)
                return '' if url.endswith('item-1') else page('<span data-price-type="finalPrice" data-price-amount="57900"></span>')
            args = ['eldorado-fetch.py', '--offers-only', '--limit', '2', '--recheck-hours', '24', '--skip-urls', str(skip)]
            with patch.object(module, 'ROOT', root), patch.object(module, 'OUT', out), patch.object(module, 'known_offers', return_value=known), \
                    patch.object(module, 'get', side_effect=get), patch.object(module.time, 'sleep'), patch.object(sys, 'argv', args):
                self.assertEqual(module.main(), 0)
                report = json.loads((root / 'data/eldorado-refresh-report.json').read_text())
                skip.write_text(json.dumps([r['url'] for r in report['failed']]), encoding='utf-8')
                self.assertEqual(module.main(), 0)
            self.assertEqual([u.rsplit('-', 1)[1] for u in called], ['1', '2', '3', '4'])
            failed = next(r for r in json.loads(out.read_text()) if r['url'].endswith('item-1'))
            self.assertEqual(failed['checked'], '2020-01-01')
            self.assertEqual(failed['price'], 39900)

    def test_active_offer_checks_precede_older_unavailable_pages(self):
        module = self.reader()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            out = root / 'data/eldorado.json'
            known = {f'https://eldorado.am/en/{name}': dict(url=f'https://eldorado.am/en/{name}', title='Sony Blue',
                     price=39900, checked=day, detailVerified=True, inStock=stock)
                     for name, day, stock in [('unavailable', '2010-01-01', False), ('available', '2020-01-01', True)]}
            with patch.object(module, 'ROOT', root), patch.object(module, 'OUT', out), patch.object(module, 'known_offers', return_value=known), \
                    patch.object(module, 'get', return_value=page('<span data-price-type="finalPrice" data-price-amount="57900"></span>')) as get, \
                    patch.object(module.time, 'sleep'), patch.object(sys, 'argv', ['reader', '--offers-only', '--limit', '1', '--recheck-hours', '0']):
                self.assertEqual(module.main(), 0)
            self.assertTrue(get.call_args.args[0].endswith('/available'))

    def test_discovery_only_does_not_repeat_exact_product_checks(self):
        module = self.reader()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'data').mkdir()
            out = root / 'data/eldorado.json'
            url = 'https://eldorado.am/en/item'
            known = {url: dict(url=url, title='Sony Blue', price=39900, checked='2020-01-01', detailVerified=True, inStock=False)}
            with patch.object(module, 'ROOT', root), patch.object(module, 'OUT', out), patch.object(module, 'known_offers', return_value=known), \
                    patch.object(module, 'CATEGORIES', ['missing', 'section']), patch.object(module, 'get', side_effect=lambda u: '' if '/missing' in u else 'category') as get, \
                    patch.object(module, 'category_rows', return_value=[dict(url=url, title='Sony Blue', price=1, inStock=True)]), \
                    patch.object(module.time, 'sleep'), patch.object(sys, 'argv', ['eldorado-fetch.py', '--discovery-only']):
                self.assertEqual(module.main(), 0)
            self.assertTrue(all('/section' in c.args[0] or '/missing' in c.args[0] for c in get.call_args_list))
            self.assertEqual(json.loads(out.read_text())[0]['price'], 39900)
            self.assertFalse(json.loads(out.read_text())[0]['inStock'])


if __name__ == '__main__':
    unittest.main()
