// Offers the readers had not seen when they were frozen. Right answers written on 2026-12-25 by reading
// each page's Fetch text, before either reader ran on it. Test data only: the app never uses these.
// Rupees. `refuse` marks an offer the rule language cannot hold, or that no longer runs: accepting it is wrong.
const AXIS = 'https://axis.bank.in/docs/default-source/default-document-library/';
const AXIS_PRIVILEGE = `${AXIS}axis-privilege-amex-offers-and-tnc.pdf?sfvrsn=86e2f5f0_6`;
const RBL = 'https://webassets.rbl.bank.in/document/offer-pdfs/terms-offers-12-may-20.pdf';
const RBL_EXCEPT = ['coins', 'gift_cards', 'milk', 'tobacco', 'baby_needs'];
const month = [1, 'month'];
const offer = [1, 'offer'];

export const READ_ON = '2026-12-25';
export const HELDOUT = [
  { url: 'https://www.indusind.bank.in/in/en/personal/offers/indusInd-bank-credit-card-offers/zepto-tnc.html', app: 'zepto', flat: 100, min: 999, bank: 'indusind', type: 'credit', code: 'ZEPINDCC', uses: offer, until: '2026-12-31' },
  { url: 'https://iob.bank.in/documents/d/guest/ZeptoOffer', app: 'zepto', percent: 15, cap: 100, min: 500, bank: 'iob', type: 'credit', code: 'ZEPIOBCC', uses: [2, 'month'] },
  { url: `${AXIS}terms-and-conditions-for-swiggy-instamart-offer-on-axis-bank-cards-mar-27.pdf?sfvrsn=21135a1d_1`, app: 'instamart', flat: 150, min: 700, bank: 'axis', type: 'credit', network: ['amex'], days: ['sat'], code: 'AMEX150', uses: month, until: '2027-03-31' },
  { url: AXIS_PRIVILEGE, app: 'blinkit', flat: 150, min: 1500, bank: 'axis', type: 'credit', network: ['amex'], card: 'privilege', days: ['sat'], code: 'AMEXWEEKEND', uses: month, until: '2026-12-30', except: ['milk', 'tobacco', 'baby_needs'] },
  { url: AXIS_PRIVILEGE, app: 'instamart', flat: 150, min: 700, bank: 'axis', type: 'credit', network: ['amex'], card: 'privilege', days: ['sat'], code: 'AMEX150', uses: offer, until: '2026-12-30' },
  { url: RBL, app: 'blinkit', flat: 750, min: 5999, bank: 'rbl', type: 'credit', code: 'RBL750', uses: month, until: '2026-12-31', except: RBL_EXCEPT },
  { url: RBL, app: 'blinkit', flat: 150, min: 1499, bank: 'rbl', type: 'credit', code: 'RBL150', uses: month, until: '2026-12-31', except: RBL_EXCEPT },
  { url: RBL, app: 'zepto', flat: 100, min: 999, bank: 'rbl', type: 'credit', code: 'ZEPRBLCC', uses: offer, until: '2026-12-31' },
  { url: 'https://bobcard.co.in/credit-card-offer/grocery/flat-75-off-on-swiggy-instamart', app: 'instamart', flat: 75, min: 999, bank: 'bank of baroda', type: 'credit', days: ['fri', 'sat', 'sun'], code: 'BOBCARD75', uses: month, until: '2026-12-27' },

  // Current, but the language cannot hold them.
  { url: 'https://offers.aubank.in/offers/offer-details/bb0b8fda-486b-4821-bf66-361214f4d8f7', app: 'zepto', percent: 15, refuse: 'four named debit cards only' },
  { url: 'https://federal.bank.in/blinkit-celesta_imperio-offer-tnc-2026', app: 'blinkit', percent: 10, refuse: 'two named cards only' },
  { url: 'https://hsbc.co.in/content/dam/hsbc/in/documents/credit-cards/offers/zepto-offer-tnc.pdf', app: 'zepto', flat: 100, refuse: 'leaves out one card variant' },
  { url: RBL, app: 'zepto', percent: 5, cap: 1000, refuse: 'electronics only' },
  { url: RBL, app: 'zepto', percent: 5, cap: 4000, refuse: 'EMI only' },
  { url: "https://images.kotak.bank.in/bank/mailers/2026/files/Zepto'26.pdf", app: 'zepto', refuse: 'EMI only, selected products, no rate given' },
  { url: 'https://www.icici.bank.in/campaigns/bonanza/index', app: 'blinkit', refuse: 'selected categories, no minimum or rate given' },

  // Traps: over, or no amount stated.
  { url: 'https://icicibank.com/offers/swiggy-instamart-discount-offer', app: 'instamart', refuse: 'ended 10 March 2026' },
  { url: 'https://federal.bank.in/swiggy-instamart-diwali-card-offer-tnc', app: 'instamart', refuse: 'ended 6 November 2026' },
  { url: 'https://federal.bank.in/weekends-with-federal/swiggy-instamart-terms-and-conditions', app: 'instamart', refuse: 'ended 30 September 2026' },
  { url: 'https://idfcfirst.bank.in/offers/debit-offers/swiggy-instamart', app: 'instamart', refuse: 'ended 30 September 2025' },
  { url: 'https://idbi.bank.in/pdf/Zepto-TnC.pdf', app: 'zepto', refuse: 'ended 30 September 2026' },
  { url: 'https://images.kotak.bank.in/bank/mailers/2026/files/ZeptoOct2026.pdf', app: 'zepto', refuse: 'ended 9 November 2026' },
  { url: 'https://bobcard.co.in/credit-card-offer/grocery/flat-100-off-on-zepto', app: 'zepto', refuse: 'ended 30 June 2026' },
  { url: 'https://bankofbaroda.bank.in/personal-banking/offers/swiggy-instamart', app: 'instamart', refuse: 'no discount amount on the page' },
];
