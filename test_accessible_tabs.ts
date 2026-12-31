import assert from 'node:assert/strict';
import { getAccessibleTabIndex } from './src/hooks/useAccessibleTabs';

const count = 4;
assert.equal(getAccessibleTabIndex(count, 0, 'ArrowLeft', 'rtl'), 1);
assert.equal(getAccessibleTabIndex(count, 0, 'ArrowRight', 'rtl'), 3);
assert.equal(getAccessibleTabIndex(count, 3, 'ArrowLeft', 'rtl'), 0);
assert.equal(getAccessibleTabIndex(count, 3, 'ArrowRight', 'rtl'), 2);
assert.equal(getAccessibleTabIndex(count, 1, 'ArrowRight', 'ltr'), 2);
assert.equal(getAccessibleTabIndex(count, 1, 'ArrowLeft', 'ltr'), 0);
assert.equal(getAccessibleTabIndex(count, 2, 'Home', 'rtl'), 0);
assert.equal(getAccessibleTabIndex(count, 2, 'End', 'rtl'), 3);
assert.equal(getAccessibleTabIndex(count, 2, 'Enter', 'rtl'), null);
assert.equal(getAccessibleTabIndex(0, 0, 'ArrowLeft', 'rtl'), null);
assert.equal(getAccessibleTabIndex(count, -1, 'ArrowLeft', 'rtl'), null);
console.log('Accessible tab keyboard behavior passed.');
