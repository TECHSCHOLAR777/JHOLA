// Real offers and charges, read from public pages on 2026-12-25. Test data only: the app never uses these numbers.
// Money is in paise. `cases` are worked out by hand: [goods that count, discount]. `most` means the text says "up to",
// so the discount is the highest it can be, not a promise. `unclear` rows must be left out of every total.
const SBI_VISA = 'https://sbi.bank.in/documents/16012/58042668/27112026_SBI+Visa+Debit+Card+Offers+TnC.pdf/7286cf34-b318-b6f3-3a4d-3ab8d18c15e7';
const SBI_MC_NEW = 'https://sbi.bank.in/documents/16012/80254/21102026_Mastercard+Activation+Terms+and+Conditions.pdf/cdcd4ec1-14c3-13f4-fb6f-3af8198550b7';
const SBI_MC = 'https://sbi.bank.in/documents/16012/80254/21102026_Mastercard+Spends+Terms+and+Conditions.pdf/c8e3561b-0a59-ae0f-a012-7db8a6748800';
const AXIS = 'https://axis.bank.in/docs/default-source/default-document-library/terms-and-conditions-for-blinkit-offer-on-axis-bank-cards-mar-27.pdf';
const PNB = 'https://creditcard.pnb.bank.in/Documents/PNB_EXCLUSIVE_OFFERS.pdf';
const DBS = 'https://dbs.bank.in/in/iwov-resources/pdf/offer/zepto-tnc.pdf';
const PAISA = 'https://www.paisabazaar.com/credit-card/credit-card-offers-in-india/';
const COUPONPE = 'https://couponpe.com/in/blinkit-coupons';
const COUPONPE_IM = 'https://couponpe.com/in/journal/swiggy-instamart-first-order-coupon-november-2026';
const CCGURU = 'https://ccguru.in/best-credit-cards-for-blinkit-zepto-instamart/';
const BUSINESSLINE = 'https://www.thehindubusinessline.com/companies/the-end-of-free-convenience-quick-commerce-platforms-raise-fees-as-focus-shifts-to-profitability/article71849684.ece';
const ROZMO = 'https://rozmo.in/delivery-charges/';

const HIGH = ['infinite', 'signature', 'platinum', 'business platinum'];
const BASIC = ['global', 'gold', 'business classic', 'classic'];
const sbi = (tier) => ({ bank: 'sbi', network: 'visa', type: 'debit', tier });
const BLINKIT_NOT = ['coins', 'gift_cards', 'milk', 'tobacco', 'baby_needs'];
const INSTAMART_NOT = ['tobacco', 'infant_food', 'ghee', 'milk', 'butter', 'probiotic'];
const ONCE_A_MONTH = { per: 'month', max: 1 };

export const OFFERS = [
  { id: 'sbi-visa-blinkit-high', app: 'blinkit', percent: 20, cap: 30000, min: 120000, needs: sbi(HIGH), except: BLINKIT_NOT, uses: { per: 'offer', max: 1 }, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: '20% OFF up to ₹300. Minimum order value: ₹1,200', cases: [[119900, 0], [120000, 24000], [150000, 30000], [200000, 30000]] },
  { id: 'sbi-visa-blinkit-basic', app: 'blinkit', percent: 10, cap: 15000, min: 100000, needs: sbi(BASIC), except: BLINKIT_NOT, uses: { per: 'offer', max: 1 }, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: '10% OFF up to ₹150. Minimum order value: ₹1,000', cases: [[99900, 0], [100000, 10000], [150000, 15000], [180000, 15000]] },
  { id: 'sbi-visa-instamart-high', app: 'instamart', percent: 25, cap: 30000, min: 99900, needs: sbi(HIGH), except: INSTAMART_NOT, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: '25% OFF up to ₹300. Minimum order value: ₹999', cases: [[99800, 0], [99900, 24975], [120000, 30000]] },
  { id: 'sbi-visa-instamart-basic', app: 'instamart', percent: 10, cap: 12000, min: 99900, needs: sbi(BASIC), except: INSTAMART_NOT, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: '10% OFF up to ₹120. Minimum order value: ₹999', cases: [[99900, 9990], [120000, 12000], [130000, 12000]] },
  { id: 'sbi-visa-zepto-high', app: 'zepto', percent: 25, most: true, cap: 20000, min: 59900, needs: sbi(HIGH), uses: ONCE_A_MONTH, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: 'Upto 25% OFF. Maximum discount: ₹200 per card per month. Valid on minimum transaction value of ₹599', cases: [[59800, 0], [59900, 14975], [80000, 20000], [100000, 20000]] },
  { id: 'sbi-visa-zepto-basic', app: 'zepto', percent: 15, most: true, cap: 10000, min: 59900, needs: sbi(BASIC), uses: ONCE_A_MONTH, until: '2026-12-31', trust: 'official', source: SBI_VISA,
    quote: 'Upto 15% OFF. Maximum discount: ₹100 per card per month. Valid on minimum transaction value of ₹599', cases: [[59900, 8985], [70000, 10000]] },
  { id: 'sbi-mc-zepto-new', app: 'zepto', flat: 10000, min: 39900, needs: { bank: 'sbi', network: 'mastercard', type: 'debit', firstOrder: true }, uses: { per: 'offer', max: 3 }, until: '2026-12-31', trust: 'official', source: SBI_MC_NEW,
    quote: 'Zepto Flat instant discount of ₹100 on transactions of ₹399 and above Up to 3 times per card', cases: [[39800, 0], [39900, 10000], [90000, 10000]] },
  { id: 'sbi-mc-zepto', app: 'zepto', percent: 15, cap: 15000, min: 99900, needs: { bank: 'sbi', network: 'mastercard', type: 'debit' }, uses: { per: 'offer', max: 1 }, trust: 'official', source: SBI_MC,
    quote: 'Zepto Instant discount of 15% up to ₹150 on transactions of ₹999 and above Once per card', cases: [[99800, 0], [99900, 14985], [100000, 15000], [150000, 15000]] },
  { id: 'pnb-zepto', app: 'zepto', percent: 15, cap: 12500, above: 50000, needs: { bank: 'pnb', type: 'credit' }, code: 'ZEPPNBCC', uses: { per: 'month', max: 2 }, trust: 'official', source: PNB,
    quote: '15% off up to Rs. 125 on orders above Rs. 500 ZEPPNBCC Valid twice per card, per month', cases: [[50000, 0], [60000, 9000], [90000, 12500]] },
  { id: 'axis-amex-blinkit', app: 'blinkit', flat: 15000, most: true, min: 150000, needs: { bank: 'axis', network: 'amex', type: 'credit' }, code: 'AMEXWEEKEND', days: ['sat'], uses: ONCE_A_MONTH, until: '2027-03-31', trust: 'official', source: AXIS,
    quote: 'Up to INR 150 off on minimum spends of INR 1500. Offer applicable on Saturday only', cases: [[149900, 0], [150000, 15000]] },
  { id: 'idfc-zepto-sunday', app: 'zepto', flat: 7500, min: 75000, needs: { bank: 'idfc', type: 'credit' }, days: ['sun'], until: '2026-12-31', trust: 'reported', source: PAISA,
    quote: 'Flat Rs. 75 OFF on a minimum transaction value of Rs. 750; valid on Sundays', cases: [[74900, 0], [75000, 7500]] },
  { id: 'idfc-blinkit-saturday', app: 'blinkit', flat: 7500, min: 75000, needs: { bank: 'idfc', type: 'credit' }, days: ['sat'], until: '2026-12-31', trust: 'reported', source: PAISA,
    quote: 'Flat Rs. 75 OFF on a minimum transaction value of Rs. 750; valid on Saturdays', cases: [[74900, 0], [75000, 7500]] },
  { id: 'axis-neo-blinkit', app: 'blinkit', percent: 10, cap: 25000, min: 75000, needs: { bank: 'axis', product: 'neo', type: 'credit' }, code: 'AXISNEO', except: ['milk', 'tobacco', 'baby_needs'], uses: ONCE_A_MONTH, trust: 'reported', source: COUPONPE,
    quote: 'flat 10% instant discount up to ₹250 on a minimum order of ₹750, once per card per month', cases: [[74900, 0], [75000, 7500], [250000, 25000]] },
  { id: 'sc-digismart-blinkit', app: 'blinkit', percent: 10, needs: { bank: 'standard chartered', product: 'digismart', type: 'credit' }, code: 'DIGISMART', uses: { per: 'month', max: 5 }, budget: { per: 'month', max: 100000 }, trust: 'reported', source: COUPONPE,
    quote: '10% off on Blinkit with code DIGISMART, no minimum spend, up to 5 transactions a month and a maximum discount of ₹1,000 a month', cases: [[10000, 1000], [1200000, 100000]] },
  { id: 'visa-debit-instamart', app: 'instamart', percent: 10, cap: 10000, min: 29900, needs: { network: 'visa', type: 'debit' }, uses: { per: 'month', max: 2 }, until: '2026-12-31', trust: 'reported', source: COUPONPE_IM,
    quote: '10% off up to Rs 100 | Rs 299 (debit) / Rs 499 (credit)', cases: [[29800, 0], [29900, 2990], [100000, 10000]] },
  { id: 'visa-credit-instamart', app: 'instamart', percent: 10, cap: 10000, min: 49900, needs: { network: 'visa', type: 'credit' }, uses: { per: 'month', max: 2 }, until: '2026-12-31', trust: 'reported', source: COUPONPE_IM,
    quote: '10% off up to Rs 100 | Rs 299 (debit) / Rs 499 (credit)', cases: [[49800, 0], [49900, 4990]] },
  { id: 'bob-instamart-weekend', app: 'instamart', percent: 20, cap: 12500, min: 49900, needs: { bank: 'bank of baroda', type: 'debit' }, days: ['fri', 'sat', 'sun'], uses: ONCE_A_MONTH, until: '2026-12-27', trust: 'reported', source: COUPONPE_IM,
    quote: '20% off up to Rs 125 | Rs 499 | 27 December 2026 | Friday, Saturday and Sunday only', cases: [[49800, 0], [49900, 9980], [62500, 12500], [80000, 12500]] },
  { id: 'swiggy-hdfc-instamart', app: 'instamart', percent: 10, min: 24900, needs: { bank: 'hdfc', product: 'swiggy blck', type: 'credit' }, budget: { per: 'month', max: 150000 }, paid: 'later', trust: 'reported', source: CCGURU,
    quote: '10% cashback on Instamart orders (₹249+) as part of the Swiggy app, capped at ₹1,500 a month', cases: [[24800, 0], [24900, 2490]] },
  { id: 'kotak-zepto', app: 'zepto', percent: 10, cap: 12500, min: 99900, needs: { bank: 'kotak', type: 'credit' }, code: 'ZEPKOTAKCC', uses: ONCE_A_MONTH, trust: 'reported', source: PAISA,
    unclear: 'This page says valid until 31 March 2027. The bank\'s October terms say it ended on 9 November 2026.', quote: '10% instant discount up to ₹125 on minimum spends of ₹999 using code ZEPKOTAKCC, once per card per month' },
  { id: 'dbs-zepto', app: 'zepto', cap: 7500, min: 75000, needs: { bank: 'dbs', type: 'credit' }, trust: 'official', source: DBS,
    unclear: 'The part we could read gives the most you can get, not how the discount is worked out.', quote: 'Maximum Discount is INR 75. Total cart value of items must be INR 750 or more' },
  { id: 'idfc-swiggy', app: 'instamart', flat: 7500, min: 75000, needs: { bank: 'idfc', type: 'credit' }, days: ['sat'], trust: 'reported', source: PAISA,
    unclear: 'It names Swiggy, not Instamart. It may be for restaurant food only.', quote: 'Flat Rs. 75 OFF on a minimum transaction value of Rs. 750; valid on Saturdays' },
];

// The same charge, told differently by two pages in one month. Only a real bill settles it.
export const CHARGES = [
  { app: 'blinkit', label: 'Delivery', flat: 3500, below: 19900, source: BUSINESSLINE },
  { app: 'blinkit', label: 'Delivery', flat: 3000, below: 19900, source: ROZMO },
  { app: 'blinkit', label: 'Handling', flat: 1300, source: BUSINESSLINE },
  { app: 'blinkit', label: 'Handling', flat: 900, source: ROZMO },
  { app: 'instamart', label: 'Delivery', flat: 3600, source: BUSINESSLINE },
  { app: 'instamart', label: 'Handling', flat: 1300, source: BUSINESSLINE },
  { app: 'instamart', label: 'Handling', flat: 1200, taxPercent: 18, source: ROZMO },
  { app: 'zepto', label: 'Handling', flat: 1300, source: BUSINESSLINE },
  { app: 'zepto', label: 'Handling', flat: 0, source: ROZMO },
  { app: 'zepto', label: 'Free delivery line', line: 19900, lineAtRush: 29900, source: BUSINESSLINE },
];
