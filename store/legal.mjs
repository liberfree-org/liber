import { reword } from "./outside.mjs";

// The terms (/terms/) and privacy (/privacy/) pages. Drafted by Devorah, approved by Charlie on 2026-12-24.
// The wording for books by other authors (termsSwaps, privacySwaps; Charlie approved it on 2026-12-28) is swapped in by the
// build when the first such book is on sale, with the date in outside.json. Until then the pages stay as they are.
// Wording changes need Charlie's yes. Change UPDATED with them, and keep both pages true to what the store does:
// a new thing we store, a new service that sees reader data or a new price belongs here in the same pull request.
const UPDATED = "December 24, 2026"; // terms
const PRIVACY_UPDATED = "December 28, 2026";
const MAIL = '<a href="mailto:cs@coworkers.global">cs@coworkers.global</a>';
const ADDRESS = "548 Market Street PMB 72296, San Francisco, CA 94104";

const termsNow = `
<article class="about">
<h1>Bookstream terms</h1>
<p class="small">Effective: ${UPDATED}</p>
<p>Bookstream is run by Coworkers Global, Inc. ("we"). These terms cover reading, buying and giving books on bookstream.global, and the Member and Sponsor levels. By using Bookstream you accept them.</p>
<h2>Your books are yours</h2>
<p>When you buy a book, receive one as a gift, or download one as a Sponsor, the file is yours to keep. It has no locks. We can't take it back, and it doesn't stop working if you close your account or if Bookstream closes. Most of our books are in the public domain. The parts we add, such as notes, maps and translations, are ours or belong to the people credited in the book. Please don't sell those parts or pass them off as your own.</p>
<h2>The three levels</h2>
<p><strong>Anon.</strong> You don't need an account to read previews, or to buy books and gifts for $0.99 each, plus tax where the law requires it.</p>
<p><strong>Member.</strong> Free. You need an email address that you confirm, and a password. You get a library, notes, bookmarks, saved quotes, sync between your devices, and a bookplate.</p>
<p><strong>Sponsor.</strong> Everything a Member has. While you are a Sponsor you can also read and download every $0.99 book, and give those books away, at no charge.</p>
<h2>Your account</h2>
<p>Accounts are for people 13 and older, or older if your country requires it. Keep your password to yourself. An account is for one person.</p>
<h2>The free Sponsor year</h2>
<p>While our launch coupon is open, a Member can use it once for 12 months as a Sponsor. We don't ask for a card. When the 12 months end, you go back to being a Member. Nothing renews and nothing is charged.</p>
<p>The coupon closes for good when Bookstream reaches 500 confirmed accounts. If you used it before then, you keep your full 12 months. It is one per person, and it can't be sold or exchanged for money. Deleting your account ends your Sponsor time.</p>
<h2 id="plans">Paid Sponsor plans</h2>
<ul>
<li><strong>Monthly, by card:</strong> $5 a month. Renews every month until you cancel.</li>
<li><strong>Yearly, by card:</strong> $50 a year. Renews every year until you cancel.</li>
<li><strong>Yearly, in bitcoin:</strong> $40 a year. Doesn't renew. It ends after 12 months unless you pay again.</li>
</ul>
<p>Tax is added where the law requires it. The bitcoin price is $40, converted at the rate shown when you pay.</p>
<p><strong>Renewal.</strong> Card plans renew by themselves at the price you signed up for, on the card you gave, until you cancel. About 15 days before each renewal, we email you a reminder with the renewal date. A free coupon year never turns into a paid plan unless you choose one and pay.</p>
<p><strong>Cancelling.</strong> Cancel any time from <a href="../account/">your account page</a>, or by emailing ${MAIL}. You stay a Sponsor until the end of the time you paid for, and you aren't charged again.</p>
<p id="refunds"><strong>Refunds.</strong> Changed your mind? Ask within 14 days of your first payment, or of a yearly renewal, and we'll refund that payment in full. You don't have to give a reason. Your Sponsor time then ends, and anything you downloaded or gave away stays good. After 14 days we don't refund part of a month or a year. Card refunds go back to your card. Bitcoin refunds are paid in bitcoin worth the dollar price you paid, at the rate on the day we refund you.</p>
<p><strong>Price changes.</strong> If a price goes up, we'll email you 15 to 30 days before your next renewal, and you can cancel before then.</p>
<p><strong>If we end the Sponsor level.</strong> We'll refund the unused part of what you paid.</p>
<h2>When your Sponsor time ends</h2>
<ul>
<li>Files you downloaded stay yours.</li>
<li>Gifts you already gave keep working, including ones not opened yet.</li>
<li>Books you bought, or were given, stay open to you.</li>
<li>Your library, notes, bookmarks and quotes stay in your account.</li>
<li>The other $0.99 books lock again. You can still read their previews, or buy them.</li>
</ul>
<h2>Gifts</h2>
<p>A gift is a link to one book. It can be opened once, and the person who opens it doesn't need an account. The book is then theirs to keep. Anyone who has the link can open it, so send it only to the person it's for. A Sponsor can give as many gifts as they like, but not sell them or hand them out by automated means. If a paid gift is refunded, its link stops working.</p>
<h2>Books for US readers only</h2>
<p>Some books are in the public domain in the United States but may still be under copyright elsewhere. Those books open only for readers in the United States, at every level, and can't be given as gifts. We use your internet address to tell which country you are in. Each of these books says so on its page.</p>
<h2>If a book doesn't work</h2>
<p>Email ${MAIL} within 14 days of buying it. We'll fix it, or refund you.</p>
<h2>Notes you write</h2>
<p>Your notes and quotes are yours. They are private unless you make a share link, and you can turn the link off. Don't use notes, gift messages or share links to break the law or to harm anyone.</p>
<h2>Fair use of the site</h2>
<p>Don't try to break into the site, get around the US-only limit, or open accounts in bulk. If someone does, we may close their account. Anything they bought stays theirs.</p>
<h2>What we promise, and what we don't</h2>
<p>We work to keep the site running, but it comes as it is, and it may change or be unavailable at times. As far as the law allows, we make no other warranties, we aren't liable for indirect losses, and our total liability for any claim is limited to what you paid us in the 12 months before it. You keep any rights that the consumer law of your country gives you.</p>
<h2>Changes</h2>
<p>We may update these terms by posting a new version here with a new date. If a change matters to people with accounts, we'll email them at least 30 days before it applies. A change won't take away a book you already have, or shorten a free Sponsor year you already started.</p>
<h2>Law and contact</h2>
<p>Delaware law applies, and disputes go to the state or federal courts in Delaware, unless the consumer law of your country says otherwise. Bookstream is run by Coworkers Global, Inc., a Delaware corporation, ${ADDRESS}. Email ${MAIL}. A person reads every message.</p>
<p class="small">See also our <a href="../privacy/">privacy page</a>.</p>
</article>`;

const privacyNow = `
<article class="about">
<h1>Bookstream privacy</h1>
<p class="small">Effective: ${PRIVACY_UPDATED}</p>
<p>You can read previews and buy books on Bookstream without an account. This page says what we keep, why, and how to get it or delete it. We don't sell your data, show ads, or use your notes to train AI.</p>
<h2>If you just visit</h2>
<p>We don't use advertising or tracking cookies. We count visits with Cloudflare Web Analytics, which doesn't use cookies. We also keep daily totals of how often our home page, each reading path's page, each book's pages, and links to its lines are opened, and how often the home page's "Keep reading" link is used. The totals don't say who opened them. Our host sees your internet address, as every website's does. We use it to work out your country, because some books can be opened only in the United States. Your reading place, text size and similar settings stay on your own device.</p>
<h2>If you buy a book or a Sponsor plan</h2>
<p>We keep your email address, the book or plan, the date, the price and tax, and for a card purchase of a book, your billing country. For a card plan we also keep when it renews or ends. If you buy a book with bitcoin, giving an email is optional, and we keep the amount and the payment's reference number. If you came from a reader's share link, we may keep its share code with the purchase. Stripe handles cards and Strike handles bitcoin. We never see your card number.</p>
<p>We put a cookie on your device that lists the books you own, so they open there. It lasts up to a year.</p>
<h2>If you have an account (Member or Sponsor)</h2>
<p>We keep:</p>
<ul>
<li>your email address, and your password in a scrambled form that we can't read</li>
<li>the date you joined, your level, when your Sponsor time ends and how you got it, whether you used the coupon, and whether you came from a gift page</li>
<li>your library lists (the books you want to read, are reading or have finished, with the date of the last change), and your notes, bookmarks and saved quotes</li>
<li>the kind of device and browser you sign in with, such as "iPhone, Safari", and when you last used it</li>
</ul>
<p>Your notes and quotes are private. If you make a share link for a book's notes, anyone with the link can read them until you turn it off. A signed-in Sponsor also has a cookie that opens the Sponsor books on that device. It lasts up to seven days at a time.</p>
<h2>If you give or open a gift</h2>
<p>We keep the book, the dates, and any names and message the giver types. Everyone who has the gift link can see those, so please don't put anything private in them. If you're signed in when you give a gift as a Sponsor, we link it to your account. If you're signed in when you open one, we keep your email with it, so the book stays yours on every device. The giver's device also gets a cookie that remembers which gifts were made there. It lasts up to a year.</p>
<h2>If you sync without an account, or write to us</h2>
<p>Pairing devices with a code stores an encrypted copy of your reading data that we can't read. Copies unused for 400 days are deleted. If you send feedback, we keep your message, the page, your kind of device, and your email if you give it. To stop abuse, we keep a scrambled form of your internet address with feedback and sync requests.</p>
<h2>Who helps us run Bookstream</h2>
<p>Supabase (accounts and database), Resend (sign-in emails), Cloudflare (website, book files and visit counts), Stripe (cards), Strike (bitcoin) and Google Workspace (our email). They handle your data only to do that job. We share it with others only if the law requires it. Our database is in the United States.</p>
<h2 id="your-data">Download or delete your data</h2>
<p><strong>Download.</strong> On <a href="../account/">your account page</a>, under My data, tap <strong>Download my data</strong>. You get your library, notes, bookmarks, quotes, reading history and membership details. For a copy of your purchases, gifts and device list, email us.</p>
<p><strong>Delete.</strong> On the same page, tap <strong>Delete my account</strong>. That deletes your sign-in, membership, library lists, notes, bookmarks, quotes and device list right away, and ends any Sponsor time. If you pay for a Sponsor plan by card, cancel it first. Download first if you want a copy. What is saved in your browser stays until you clear it there.</p>
<p><strong>What stays.</strong> We keep purchase records, including payments for Sponsor plans, for as long as tax and accounting rules require. Gifts you gave keep working, so we keep the gift. A free gift from a Sponsor is no longer linked to the account. Feedback you sent stays too. To remove your feedback, the names and message from a gift, or your email from one you opened, email us. A book you opened as a gift may then stop following your email to new devices, so download it first.</p>
<h2>Your choices</h2>
<p>You can ask to see, correct or delete anything we hold about you, wherever you live. Email ${MAIL} from the address you used, and we'll answer within 30 days. If you live in the EU or the UK, you can also complain to your data protection authority.</p>
<h2>Children</h2>
<p>Accounts are for people 13 and older. If you think a younger child has made one, tell us and we'll delete it.</p>
<h2>Changes and contact</h2>
<p>If this page changes, we'll update the date, and email account holders about any change that matters. Bookstream is run by Coworkers Global, Inc., ${ADDRESS}. Email ${MAIL}.</p>
<p class="small">See also our <a href="../terms/">terms</a>.</p>
</article>`;

export const termsSwaps = [
  ["Please don't sell those parts or pass them off as your own.</p>", `Please don't sell those parts or pass them off as your own.</p>
<p>Some books are by living authors and are still under copyright. Your copy is yours to keep and to read on all your devices. Please don't sell copies, post the book online, or pass it off as your own.</p>`],
  ["You don't need an account to read previews, or to buy books and gifts for $0.99 each, plus tax where the law requires it.",
    "You don't need an account to read previews, or to buy books and gifts. Most cost $0.99 each. Books by other authors cost more, and the price is on each book's page. Tax is added where the law requires it."],
  ["and give those books away, at no charge.", "and give those books away, at no charge. Books by other authors aren't included, unless the book's page says so."],
  ["<h2>Books for US readers only</h2>", `<h2>Books by other authors</h2>
<p>Some authors sell their own books on Bookstream. The author sets the price, from $2.99. You buy the book from us, and we handle the payment and any refund. For now, you can pay for these books by card only.</p>
<p>Sponsors buy these books like anyone else, unless the book's page says it's included. An author can change that later. Anything you already downloaded or gave away stays good.</p>
<p>An author may stop selling a book here. If you already have it, you keep it, and a gift you gave still works. If the law ever makes us stop supplying a book, the file you downloaded still opens.</p>
<p>We tell authors how many copies they sold. We don't tell them who bought them.</p>
<h2>Books for US readers only</h2>`],
  ["The other $0.99 books lock again.", "The other included books lock again."],
  ["Each of these books says so on its page.", "Each of these books says so on its page. Some books by other authors are also sold only in certain places. The book's page says so."],
];
export const privacySwaps = [
  ["We never see your card number.", "We never see your card number. If the book is by another author, we tell them how many copies sold, not who bought them."],
];

// Our own books at other prices ("prices") and passes ("pass"), prices.json. Used after the swaps above, so each old text
// must also be there when books by other authors are on sale.
export const ownSwaps = {
  // With books by other authors on sale, their wording already covers these two.
  alone: [
    termsSwaps[0],
    ["to buy books and gifts for $0.99 each, plus tax where the law requires it.", "to buy books and gifts. Most cost $0.99 each, and the price is on each book's page. Tax is added where the law requires it."],
    ["The other $0.99 books lock again.", "The other included books lock again."],
  ],
  prices: [["and give those books away, at no charge.", "and give those books away, at no charge. Our books at other prices aren't included, unless the book's page says so."]],
  pass: [["<h2>Gifts</h2>", `<h2 id="passes">Book passes</h2>
<p>A pass opens every book in one set for the time shown on the set's page, including books we add to the set in that time. You pay once, by card. Tax is added where the law requires it. A pass doesn't renew.</p>
<p>You don't need an account to buy a pass. To open the books on another device, sign in with the email you paid with. While your pass is on, you can download the books, and those files stay yours. When it ends, the books lock again, except any you bought or were given. A pass is for one person, and can't be given as a gift. Sponsors buy a pass like anyone else.</p>
<p>Changed your mind? Ask within 14 days of paying and we'll refund you in full. You don't have to give a reason. Your pass then ends, and anything you downloaded stays good. If we end a pass early, we'll refund the unused part of what you paid.</p>
<h2>Gifts</h2>`]],
};
export const passPrivacySwaps = [
  ["<h2>If you buy a book or a Sponsor plan</h2>", "<h2>If you buy a book, a pass or a Sponsor plan</h2>"],
  ["We keep your email address, the book or plan, the date,", "We keep your email address, the book, pass or plan, the date,"],
  ["that lists the books you own, so they open there. It lasts up to a year.", "that lists the books you own, so they open there. It lasts up to a year. If you have a pass, another cookie opens its books on that device until the pass ends."],
];

// effective: the date in outside.json once an author book is on sale, else null.
// own: { on: the date in prices.json once one of our books at another price, or a pass, is on sale, prices, pass }.
const later = (a, b) => (!a || !b ? a || b : new Date(a) > new Date(b) ? a : b);
function dated(page, from, swaps, effective, own, ownList) {
  const date = later(effective, own.on);
  return date ? reword(page, [[`Effective: ${from}`, `Effective: ${date}`], ...(effective ? swaps : []), ...(own.on ? ownList : [])]) : page;
}
export const terms = (effective, own = {}) => dated(termsNow, UPDATED, termsSwaps, effective, own,
  [...(own.prices && !effective ? ownSwaps.alone : []), ...(own.prices ? ownSwaps.prices : []), ...(own.pass ? ownSwaps.pass : [])]);
export const privacy = (effective, own = {}) => dated(privacyNow, PRIVACY_UPDATED, privacySwaps, effective, own, own.pass ? passPrivacySwaps : []);
