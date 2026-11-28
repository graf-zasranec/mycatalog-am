import assert from 'node:assert/strict';
import { nbcColours } from './nbc-colours.mjs';
// real markup, /en/product/samsung-galaxy-z-fold-8 (28 Nov 2026): attributes span lines
const page = `<input type="radio" class="btn-check option-input"
                           name="color-options" id="color-2994"
                           data-id ="0" data-type="color" data-value ="105">
                    <label for="color-2994" class="btn btn-color" title="Light Violet" data-label="Light Violet" style="color: #d9dafe">
<input type="radio" class="btn-check option-input"
                           name="color-options" id="color-2996" data-value ="58" checked>
                    <label for="color-2996" class="btn btn-color" title="Black" data-label="Black">`;
assert.deepEqual(nbcColours(page), ['Light Violet', 'Black']);
assert.deepEqual(nbcColours('<h1>Apple Watch Series 12 42mm</h1>'), []);
console.log('NBC_COLOURS_PASS');
