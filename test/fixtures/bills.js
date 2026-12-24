// Bills worked out by hand, before the bill function was written: it must give exactly these.
// Money is whole paise. Rules use the language in docs/design/rules.md; the shops' numbers here are examples.
//   sure:  what is added and taken off without the person doing anything. `toPay` is goods plus these.
//   maybe: the same when a code or card offer is accepted at payment, or null when none fits.
//   later: cashback, never taken off "to pay".
const add = (id, amount, when = []) => ({ id, label: id, effect: 'add', amount, when, paid: 'now', trust: 'official' });
const off = (id, slot, amount, when = [], more = {}) => ({ id, label: id, effect: 'subtract', slot, amount, when, paid: 'now', trust: 'official', ...more });

const DELIVERY = add('delivery', { flat: 3000 }, [['goods', '<', 19900]]);
const HANDLING = add('handling', { flat: 900 });
const VISA = { bank: 'sbi', network: 'visa', type: 'debit', tier: 'platinum' };
const MASTER = { bank: 'sbi', network: 'mastercard', type: 'debit', tier: 'gold' };
const PNB = { bank: 'pnb', network: 'visa', type: 'credit', tier: 'gold' };
const isVisa = [['bank', '=', 'sbi'], ['network', '=', 'visa'], ['type', '=', 'debit']];
const VISA_25 = off('visa-25', 'card', { percent: 25, of: 'counted', cap: 20000 }, [['counted', '>=', 59900], ...isVisa]);
const MASTER_100 = off('master-100', 'card', { flat: 10000 }, [['counted', '>=', 39900], ['bank', '=', 'sbi'], ['network', '=', 'mastercard']]);
const CODE_50 = off('code-50', 'code', { flat: 5000 }, [['goods', '>=', 50000]]);
const SHOP_50 = off('shop-50', 'shop', { flat: 5000 }, [['goods', '>=', 50000]]);
const VISA_AFTER = off('visa-after', 'card', { percent: 10, of: 'after', cap: 10000 }, [['after', '>=', 50000], ...isVisa]);
const BOTH = [CODE_50, VISA_AFTER].map((r) => ({ ...r, stacks: true }));
const NO_MILK = off('no-milk', 'card', { percent: 20, of: 'counted', cap: 30000 }, [['counted', '>=', 120000], ...isVisa], { except: ['milk'] });

const FRIDAY = '2026-12-25T12:00:00+05:30';
const SATURDAY = '2026-12-26T12:00:00+05:30';
const goods = (price, kind = 'staple') => ({ price, kind });
const bill = (name, lines, rules, expect, { cards = [], used = {}, now = FRIDAY } = {}) =>
  ({ name, lines, rules, person: { cards, used }, now, expect: { maybe: null, later: [], ...expect } });

export const BILLS = [
  bill('nothing in the cart costs nothing', [], [DELIVERY, HANDLING], { sure: [], toPay: 0 }),
  bill('below the free delivery line', [goods(15000)], [DELIVERY, HANDLING],
    { sure: [['delivery', 3000], ['handling', 900]], toPay: 18900 }),
  bill('one paisa below the line', [goods(19899)], [DELIVERY, HANDLING],
    { sure: [['delivery', 3000], ['handling', 900]], toPay: 23799 }),
  bill('exactly on the line', [goods(19900)], [DELIVERY, HANDLING],
    { sure: [['handling', 900]], toPay: 20800 }),
  bill('18% tax on a charge', [goods(30000)], [add('handling', { flat: 1200, tax: 18 })],
    { sure: [['handling', 1416]], toPay: 31416 }),
  bill('part of a paisa on a charge goes up', [goods(33333)], [add('service', { percent: 2.5, of: 'goods' })],
    { sure: [['service', 834]], toPay: 34167 }),

  bill('card offer just below its minimum', [goods(59800)], [HANDLING, VISA_25],
    { sure: [['handling', 900]], toPay: 60700 }, { cards: [VISA] }),
  bill('card offer at its minimum', [goods(40000), goods(19900)], [HANDLING, VISA_25],
    { sure: [['handling', 900]], toPay: 60800, maybe: { lines: [['handling', 900], ['visa-25', -14975]], toPay: 45825 } }, { cards: [VISA] }),
  bill('card offer at its cap', [goods(200000)], [VISA_25],
    { sure: [], toPay: 200000, maybe: { lines: [['visa-25', -20000]], toPay: 180000 } }, { cards: [VISA] }),
  bill('part of a paisa on a discount goes down', [goods(59999)], [VISA_25],
    { sure: [], toPay: 59999, maybe: { lines: [['visa-25', -14999]], toPay: 45000 } }, { cards: [VISA] }),
  bill('the offer needs a card this person does not have', [goods(80000)], [VISA_25],
    { sure: [], toPay: 80000 }, { cards: [MASTER] }),
  bill('facts of two cards are never mixed', [goods(80000)], [VISA_25],
    { sure: [], toPay: 80000 }, { cards: [PNB, MASTER] }),
  bill('two card offers: the better one, not both', [goods(90000)], [VISA_25, MASTER_100],
    { sure: [], toPay: 90000, maybe: { lines: [['visa-25', -20000]], toPay: 70000 } }, { cards: [VISA, MASTER] }),
  bill('"above" 500 does not include 500', [goods(50000)], [off('above', 'shop', { flat: 5000 }, [['goods', '>', 50000]])],
    { sure: [], toPay: 50000 }),

  bill('goods that do not count can miss the minimum', [goods(115000), goods(10000, 'milk')], [NO_MILK],
    { sure: [], toPay: 125000 }, { cards: [VISA] }),
  bill('goods that do not count get no discount', [goods(120000), goods(10000, 'milk')], [NO_MILK],
    { sure: [], toPay: 130000, maybe: { lines: [['no-milk', -24000]], toPay: 106000 } }, { cards: [VISA] }),
  bill('goods of unknown kind do not count when some kinds are left out', [goods(115000), goods(10000, null)], [NO_MILK],
    { sure: [], toPay: 125000 }, { cards: [VISA] }),

  bill('code and card that may be combined, the card on what is left', [goods(60000)], BOTH,
    { sure: [], toPay: 60000, maybe: { lines: [['code-50', -5000], ['visa-after', -5500]], toPay: 49500 } }, { cards: [VISA] }),
  bill('code and card that do not say they combine: the better one', [goods(60000)], [CODE_50, VISA_AFTER],
    { sure: [], toPay: 60000, maybe: { lines: [['visa-after', -6000]], toPay: 54000 } }, { cards: [VISA] }),
  bill('the code would lose the bigger card offer, so leave the code', [goods(54000)], BOTH,
    { sure: [], toPay: 54000, maybe: { lines: [['visa-after', -5400]], toPay: 48600 } }, { cards: [VISA] }),
  bill('a code alone is only maybe: the person has to type it', [goods(60000)], [CODE_50],
    { sure: [], toPay: 60000, maybe: { lines: [['code-50', -5000]], toPay: 55000 } }),
  bill('a discount does not bring back the delivery charge', [goods(20000)], [DELIVERY, off('flat-20', 'shop', { flat: 2000 })],
    { sure: [['flat-20', -2000]], toPay: 18000 }),
  bill('a discount is never more than the goods', [goods(8000)], [HANDLING, off('big', 'shop', { flat: 10000 })],
    { sure: [['handling', 900], ['big', -8000]], toPay: 900 }),

  bill('cashback is shown apart', [goods(24900)], [off('back', 'cashback', { percent: 10, of: 'goods' }, [['goods', '>=', 24900]], { paid: 'later' })],
    { sure: [], toPay: 24900, later: [['back', 2490]] }),
  bill('an offer only reported by others never counts', [goods(75000)], [off('rumour', 'shop', { flat: 7500 }, [], { trust: 'reported' })],
    { sure: [], toPay: 75000 }),
  bill('Saturday offer on a Friday', [goods(75000)], [off('saturday', 'shop', { flat: 7500 }, [['weekday', '=', 'sat']])],
    { sure: [], toPay: 75000 }),
  bill('Saturday offer on a Saturday', [goods(75000)], [off('saturday', 'shop', { flat: 7500 }, [['weekday', '=', 'sat']])],
    { sure: [['saturday', -7500]], toPay: 67500 }, { now: SATURDAY }),
  bill('the last day still counts, late in the evening', [goods(60000)], [{ ...SHOP_50, until: '2026-12-25' }],
    { sure: [['shop-50', -5000]], toPay: 55000 }, { now: '2026-12-25T23:30:00+05:30' }),
  bill('the day after the last day does not', [goods(60000)], [{ ...SHOP_50, until: '2026-12-25' }],
    { sure: [], toPay: 60000 }, { now: '2026-12-26T00:30:00+05:30' }),
  bill('an offer already used up', [goods(60000)], [{ ...SHOP_50, uses: { per: 'month', max: 1 } }],
    { sure: [], toPay: 60000 }, { used: { 'shop-50': { times: 1, amount: 5000 } } }),
  bill('only what is left of a monthly money limit', [goods(50000)],
    [off('ten', 'shop', { percent: 10, of: 'goods' }, [], { budget: { per: 'month', max: 100000 } })],
    { sure: [['ten', -3000]], toPay: 47000 }, { used: { ten: { times: 4, amount: 97000 } } }),
];
