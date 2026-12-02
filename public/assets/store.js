/* CHENHE AUTO storefront SPA. No build step. All copy is original; no fabricated commerce data. */
(function () {
  'use strict';
  const app = document.getElementById('app');
  const drawer = document.getElementById('drawer');
  const overlay = document.getElementById('overlay');
  const toast = document.getElementById('toast');
  const bagCountEl = document.getElementById('bagCount');

  const CATEGORIES = [
    { name: 'Interior', slug: 'interior', line: 'The details you touch every day.', icon: '<path d="M4 17h16M6 17V9l3-4h6l3 4v8M9 17v-5h6v5M8 9h8"/>' },
    { name: 'Care & Clean', slug: 'care-clean', line: 'Keep the everyday looking after itself.', icon: '<path d="M7 20h10M9 20V9l3-6 3 6v11M6 12h12M9 15h6"/>' },
    { name: 'Storage', slug: 'storage', line: 'A place for everything that travels.', icon: '<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M4 11h16M9 6V4h6v2M10 15h4"/>' }
  ];
  const GUIDES = [
    { slug: 'five-minute-reset', tag: 'Routine', title: 'A five-minute interior reset', desc: 'A simple order of operations for tidying the cabin without a full detail.' },
    { slug: 'choose-by-task', tag: 'Buying guide', title: 'Choose by task, not by keyword', desc: 'Start from the mess you want to solve, then narrow by category and fitment.' },
    { slug: 'fitment-basics', tag: 'Fitment', title: 'When vehicle fitment actually matters', desc: 'Universal products should never be blocked by a vehicle selector.' }
  ];
  const state = {
    products: [], meta: null, loadError: null, loading: true,
    filters: { q: '', category: '', useCase: '', fitment: '', minPrice: '', maxPrice: '', sort: 'featured' },
    bag: [], view: 'home', params: {}
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => n === null || n === undefined ? '—' : '$' + Number(n).toFixed(2);
  function notify(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(notify.t); notify.t = setTimeout(() => toast.classList.remove('show'), 3200); }
  async function api(path, opts) {
    const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...(opts || {}) });
    let data = {};
    try { data = await r.json(); } catch { data = { error: 'Unexpected response' }; }
    return { status: r.status, data };
  }
  function wrap(html) { return `<div class="page wrap">${html}</div>`; }

  /* ---------- shared fragments ---------- */
  function empty(title, text, action) {
    return `<div class="empty-state"><div class="empty-mark">✳</div><p class="eyebrow">A FRESH START</p><h2>${esc(title)}</h2><p>${esc(text)}</p>${action || ''}</div>`;
  }
  function connectionNotice(title, body) {
    return `<div class="notice-strip"><span>◈</span><div><b>${esc(title)}</b><br>${esc(body)}</div></div>`;
  }
  function productCard(p) {
    const media = p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" loading="lazy">`
      : `<div class="placeholder"><span>CHENHE<br>AUTO</span>Image pending approval</div>`;
    const price = `<div class="product-price">${money(p.price)}${p.compareAtPrice ? `<span class="compare">${money(p.compareAtPrice)}</span>` : ''}</div>`;
    const variant = p.variantCount > 1 ? `<div class="product-meta">${p.variantCount} variants</div>` : '';
    const stock = p.hasStockData ? `<div class="product-meta">${p.stock > 0 ? p.stock + ' available' : 'Out of stock'}</div>` : '';
    return `<article class="product-card">
      <a class="product-media" href="#/product/${esc(p.id)}">${media}${p.category ? `<span class="product-badge">${esc(p.category.toUpperCase())}</span>` : ''}</a>
      <div class="product-body"><span class="product-cat">${esc(p.category)}</span>
        <h3><a href="#/product/${esc(p.id)}">${esc(p.title)}</a></h3>
        ${variant}${stock}${price}
        <div class="product-actions"><a class="btn btn-outline btn-sm" href="#/product/${esc(p.id)}">View details</a>
        <button class="btn btn-dark btn-sm" data-add="${esc(p.id)}" ${!p.hasStockData || p.stock > 0 ? '' : 'disabled'}>Add to bag</button></div>
      </div></article>`;
  }
  function filterHTML() {
    const f = state.filters;
    return `<aside class="filters"><form id="filterForm">
      <div class="filter-group"><h3>Category</h3><div class="filter-list">
        ${['', ...CATEGORIES.map(c => c.name)].map(c => `<label><input type="radio" name="category" value="${esc(c)}" ${f.category === c ? 'checked' : ''}> ${esc(c || 'All products')}</label>`).join('')}
      </div></div>
      <div class="filter-group"><h3>Price (USD)</h3><div class="price-row"><input type="number" min="0" step="1" name="minPrice" placeholder="Min" value="${esc(f.minPrice)}"><input type="number" min="0" step="1" name="maxPrice" placeholder="Max" value="${esc(f.maxPrice)}"></div></div>
      <div class="filter-group"><h3>Use case</h3><div class="filter-list">
        ${['', 'Daily tidy', 'Deep clean', 'Road trip', 'Pet friendly', 'Family car'].map(u => `<label><input type="radio" name="useCase" value="${esc(u)}" ${f.useCase === u ? 'checked' : ''}> ${esc(u || 'Any use')}</label>`).join('')}
      </div></div>
      <div class="filter-group"><h3>Vehicle fitment</h3><input type="text" name="fitment" placeholder="e.g. Corvette C7" value="${esc(f.fitment)}"><p class="check-note" style="margin-top:8px">Optional. Only applies to vehicle-specific items; it never hides universal products.</p></div>
      <button class="btn btn-outline" type="submit" style="width:100%">Apply filters</button>
      <button class="btn btn-quiet btn-sm" type="button" data-clear style="width:100%;margin-top:8px">Clear all</button>
    </form></aside>`;
  }
  function bindFilters(root) {
    const form = root.querySelector('#filterForm'); if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const d = new FormData(form);
      Object.assign(state.filters, {
        category: d.get('category') || '', minPrice: d.get('minPrice') || '', maxPrice: d.get('maxPrice') || '',
        useCase: d.get('useCase') || '', fitment: d.get('fitment') || ''
      });
      closeDrawer(); loadProducts();
    });
    const clear = form.querySelector('[data-clear]');
    if (clear) clear.onclick = () => { state.filters = { ...state.filters, category: '', useCase: '', fitment: '', minPrice: '', maxPrice: '' }; closeDrawer(); loadProducts(); };
  }

  /* ---------- pages ---------- */
  function home() {
    const featured = state.products.filter(p => p.status === 'published');
    const featuredHTML = featured.length ? `<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">FROM THE CATALOG</p><h2>Ready to explore</h2></div><a class="text-link" href="#/shop">Shop all ↗</a></div><div class="product-grid">${featured.slice(0, 3).map(productCard).join('')}</div></div></section>`
      : `<section class="section alt"><div class="wrap">${empty('The shelf is being prepared.', 'We are reviewing product data before anything goes live. No placeholder products, prices, ratings, or promotions are shown here.', '<a class="btn btn-outline" href="#/guides">Read the guides →</a>')}</div></section>`;
    return `<section class="hero wrap">
      <div class="hero-copy"><span class="eyebrow">Everyday car essentials · United States</span>
        <h1>Small details.<br><em>Better drives.</em></h1>
        <p class="lede">CHENHE AUTO brings together interior, care and storage essentials for the miles, messes and little moments in between.</p>
        <div class="hero-cta"><a class="btn btn-dark" href="#/shop">Shop the collection ↗</a><a class="btn btn-outline" href="#/guides">How to choose</a></div>
        <div class="hero-meta"><div><b>Three categories</b>Interior · Care · Storage</div><div><b>USD · en-US</b>United States market</div><div><b>Preview build</b>Checkout not live</div></div>
      </div>
      <div class="hero-art" aria-hidden="true"><div class="hero-sun"></div><div class="hero-window"></div><div class="hero-line l1"></div><div class="hero-line l2"></div><div class="hero-dot"></div><span class="hero-art-label">Your space. Your pace.</span><span class="hero-art-corner">Everyday</span></div>
    </section>
    <div class="trust-strip"><div><i></i> Clear categories, no keyword soup</div><div><i></i> Honest product information only</div><div><i></i> Built to browse on a phone</div></div>
    <section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">START HERE</p><h2>Shop by what you need</h2></div><a class="text-link" href="#/shop">Shop All ↗</a></div>
      <div class="cat-grid">${CATEGORIES.map((c, i) => `<a class="cat-card" href="#/category/${c.slug}"><span class="cat-num">0${i + 1}</span><span class="cat-arrow">↗</span><div class="cat-icon"><svg viewBox="0 0 24 24">${c.icon}</svg></div><h3>${esc(c.name)}</h3><p>${esc(c.line)}</p></a>`).join('')}</div>
    </div></section>
    <section class="section alt"><div class="wrap"><div class="feature-band"><div class="feature-copy"><p class="eyebrow">Curated sets</p><h2>Start with a routine, not a shopping list.</h2><p>Bundles group products around a real job — a quick cabin reset, a weekend clean, a family road trip. Bundle contents will appear once product data is approved.</p><a class="btn btn-accent" href="#/bundles">Explore bundles ↗</a></div><div class="feature-art" aria-hidden="true"><svg viewBox="0 0 220 180" fill="none"><circle cx="110" cy="88" r="66" stroke="#9FC0A9" stroke-width="1.5"/><rect x="52" y="52" width="116" height="76" rx="20" stroke="#E9B18F" stroke-width="2"/><path d="M52 92h116M78 52v76M142 52v76" stroke="#9FC0A9" stroke-width="1.5"/><circle cx="168" cy="140" r="16" fill="#C4643B"/></svg></div></div></div></section>
    ${featuredHTML}
    <section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">CAR CARE GUIDES</p><h2>Know what you're buying</h2></div><a class="text-link" href="#/guides">All guides ↗</a></div><div class="guide-grid">${GUIDES.map(g => `<a class="guide-card" href="#/guide/${g.slug}"><span class="tag">${esc(g.tag)}</span><h3>${esc(g.title)}</h3><p>${esc(g.desc)}</p><span class="text-link">Read guide ↗</span></a>`).join('')}</div></div></section>
    <section class="section alt"><div class="wrap story"><div class="story-art" aria-hidden="true"></div><div><p class="eyebrow">OUR STORY</p><h2>Your car is part of your everyday.</h2><p>The school run, the long way home, the coffee that nearly made it. CHENHE AUTO is built around those small, real moments — with considered essentials that make the space feel like yours.</p><p>We publish product information only after it has been reviewed. Until then, the catalog stays honestly empty.</p><span class="badge badge-not badge-dot">Store preview · Not a live store</span> <a class="text-link" href="#/about" style="margin-left:12px">More about us ↗</a></div></div></section>
    <div class="wrap"><section class="newsletter" id="newsletter"><div><p class="eyebrow">NOTES FROM THE ROAD</p><h2>A little something for your inbox.</h2><p class="small muted">Guides, product news and occasional updates — once email service is connected.</p></div>
      <div><form class="newsletter-form" id="newsletterForm"><input type="email" id="newsletterEmail" placeholder="Your email address" aria-label="Email address" required><button class="btn btn-dark" type="submit">Sign me up ↗</button></form><p class="newsletter-note" id="newsletterNote">Not connected: submitting will not create a subscription or store your address.</p></div></section></div>`;
  }

  function shop() {
    const f = state.filters;
    const active = [];
    if (f.q) active.push(`Search: “${f.q}”`);
    if (f.category) active.push(f.category);
    if (f.useCase) active.push(f.useCase);
    if (f.fitment) active.push('Fitment: ' + f.fitment);
    if (f.minPrice || f.maxPrice) active.push(`$${f.minPrice || '0'}–${f.maxPrice || '∞'}`);
    let grid;
    if (state.loading) grid = `<div class="empty-state"><div class="empty-mark">◌</div><h2>Loading catalog…</h2><p>Checking the product service.</p></div>`;
    else if (state.loadError) grid = `<div class="empty-state"><div class="empty-mark">!</div><h2>Could not load products</h2><p>${esc(state.loadError)}</p><button class="btn btn-outline" id="retryBtn">Try again ↻</button></div>`;
    else if (!state.products.length) grid = state.catalogState === 'no_results'
      ? empty('No products match these filters.', 'Published products exist, but none match this search or filter combination. Clear a filter to see them.', '<button class="btn btn-outline" id="clearAll2">Clear filters</button>')
      : empty('Nothing on the shelf yet.', 'The catalog is empty because no approved product data has been imported. We do not display sample products, prices, reviews, or promotions.', '<a class="btn btn-outline" href="#/guides">Browse the guides →</a>');
    else grid = `<div class="product-grid">${state.products.map(productCard).join('')}</div>`;
    return `<div class="page-head"><div class="wrap"><div class="breadcrumb"><a href="#/">Home</a><span>/</span>Shop All</div><h1>Shop All</h1><p>Browse approved products. Filtering, sorting and search are live; the catalog itself is still being prepared.</p></div></div>
      <div class="wrap"><div class="shop-layout">${filterHTML()}<div>
        <div class="shop-toolbar"><span class="shop-count">${state.loading ? 'Loading…' : state.products.length + ' product' + (state.products.length === 1 ? '' : 's')}</span>
          <div class="toolbar-right"><button class="btn btn-outline btn-sm mobile-filter-btn" id="openFilters">Filters ⚙</button>
          <select id="sortSelect" aria-label="Sort products"><option value="featured" ${f.sort === 'featured' ? 'selected' : ''}>Sort: Featured</option><option value="newest" ${f.sort === 'newest' ? 'selected' : ''}>Newest</option><option value="price_asc" ${f.sort === 'price_asc' ? 'selected' : ''}>Price: low to high</option><option value="price_desc" ${f.sort === 'price_desc' ? 'selected' : ''}>Price: high to low</option></select></div></div>
        ${active.length ? `<div class="active-filters">${active.map(a => `<span class="chip">${esc(a)}</span>`).join('')}<button class="btn btn-quiet btn-sm" id="clearAll">Clear all</button></div>` : ''}
        ${grid}
      </div></div></div>`;
  }

  function pdp(p) {
    if (!p) return wrap(`${connectionNotice('Product not available', 'No published product matches this link, or the catalog is still empty. The layout below shows the product detail template fields.')}
      <section class="pdp"><div class="pdp-gallery"><div class="pdp-main"><div class="placeholder" style="text-align:center;font-size:11px;letter-spacing:.14em;color:var(--muted)">IMAGE GALLERY<br><span style="font-family:var(--serif);font-size:24px;letter-spacing:0;color:var(--line-strong)">—</span></div></div><div class="pdp-thumbs"><div></div><div></div><div></div></div></div>
      <div class="pdp-info"><span class="badge badge-draft">Template preview · no product bound</span><h1>Product detail template</h1><div class="pdp-price">—</div>
      <div class="pdp-block"><h3>Variants &amp; SKU</h3><p>Variant selector appears when real options exist.</p></div>
      <div class="pdp-block"><h3>Quantity &amp; add to bag</h3><div class="qty-row"><input type="number" value="1" min="1" disabled><button class="btn btn-dark" disabled>Add to bag</button></div><p class="small muted">Disabled until a published product exists and checkout is connected.</p></div>
      <div class="pdp-block"><h3>Highlights / specifications / compatibility</h3><table class="spec-table"><tr><td>Material</td><td>—</td></tr><tr><td>Dimensions</td><td>—</td></tr><tr><td>Compatibility</td><td>—</td></tr><tr><td>Care instructions</td><td>—</td></tr></table></div>
      <div class="pdp-block"><h3>Shipping, returns &amp; FAQ</h3><p>Rates and policies are not confirmed yet.</p></div>
      <div class="pdp-block"><h3>Reviews</h3><div class="review-placeholder">No reviews. Reviews will only appear when real, verified customer reviews exist.</div></div></div></section>`);
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span><a href="#/shop">Shop All</a><span>/</span>${esc(p.title)}</div>
      <section class="pdp"><div class="pdp-gallery"><div class="pdp-main">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" style="width:100%;height:100%;object-fit:cover;border-radius:var(--r-lg)">` : `<div class="placeholder" style="text-align:center;font-size:11px;letter-spacing:.14em;color:var(--muted)">IMAGE PENDING</div>`}</div></div>
      <div class="pdp-info"><span class="product-cat">${esc(p.category)}</span><h1>${esc(p.title)}</h1><div class="pdp-price">${money(p.price)}${p.compareAtPrice ? `<span class="compare">${money(p.compareAtPrice)}</span>` : ''}</div>
      <p class="small muted">${p.hasStockData ? (p.stock > 0 ? p.stock + ' available' : 'Out of stock') : 'Inventory status not connected.'}</p>
      <div class="pdp-block"><h3>Variants</h3><p>${p.variantCount > 1 ? p.variantCount + ' options available once variant data is published.' : 'Single option.'}</p></div>
      <div class="pdp-block"><h3>Quantity &amp; bag</h3><div class="qty-row"><input type="number" id="pdpQty" value="1" min="1"><button class="btn btn-dark" data-add="${esc(p.id)}">Add to bag</button></div>${connectionNotice('Checkout is demo-only', 'You can build a bag in this preview. No order, address or payment information is collected.')}</div>
      <div class="pdp-block"><h3>About this item</h3><p>${esc(p.description || 'No approved description has been published for this item.')}</p></div>
      <div class="pdp-block"><h3>Specifications</h3><table class="spec-table"><tr><td>Category</td><td>${esc(p.category)}</td></tr><tr><td>Use case</td><td>${esc(p.useCase || '—')}</td></tr><tr><td>Vehicle fitment</td><td>${esc(p.fitment || 'Universal / not specified')}</td></tr><tr><td>Material &amp; dimensions</td><td>Not published</td></tr></table></div>
      <div class="pdp-block"><h3>Shipping, returns &amp; FAQ</h3><p><a class="text-link" href="#/shipping">Shipping &amp; Returns (template)</a> · <a class="text-link" href="#/faq">FAQs</a></p></div>
      <div class="pdp-block"><h3>Reviews</h3><div class="review-placeholder">No reviews yet. This area stays empty until real customer reviews are available.</div></div></div></section>`);
  }

  function bundles() {
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span>Bundles</div><div class="prose" style="padding-top:10px"><p class="eyebrow">Curated sets</p><h1>Shop by routine.</h1>
      <p>Bundles group products around a real job instead of a keyword list. Three routines are planned: a five-minute cabin reset, a weekend clean, and a family road trip.</p>
      ${connectionNotice('Bundle contents are not published', 'Bundles will be assembled only after real products have been imported, reviewed and approved. No sample items are shown here.')}
      <div class="guide-grid" style="grid-template-columns:repeat(3,1fr);margin-top:26px"><div class="guide-card"><span class="tag">Planned</span><h3>Quick cabin reset</h3><p>For the five minutes before you head out.</p></div><div class="guide-card"><span class="tag">Planned</span><h3>Weekend clean</h3><p>A slower, more thorough routine.</p></div><div class="guide-card"><span class="tag">Planned</span><h3>Family road trip</h3><p>Storage and tidy-up for longer drives.</p></div></div></div>`);
  }
  function guides() {
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span>Guides</div><div class="prose" style="padding-top:10px"><p class="eyebrow">Car care guides</p><h1>Know what you're buying.</h1><p>Short, practical guides for choosing car essentials by task. Content here is original editorial structure; detailed articles are drafted as the catalog takes shape.</p></div>
      <div class="guide-grid" style="margin-bottom:80px">${GUIDES.map(g => `<a class="guide-card" href="#/guide/${g.slug}"><span class="tag">${esc(g.tag)}</span><h3>${esc(g.title)}</h3><p>${esc(g.desc)}</p><span class="text-link">Read guide ↗</span></a>`).join('')}</div>`);
  }
  function guide(slug) {
    const g = GUIDES.find(x => x.slug === slug) || GUIDES[0];
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span><a href="#/guides">Guides</a><span>/</span>${esc(g.title)}</div>
      <article class="prose" style="padding-top:10px"><p class="eyebrow">${esc(g.tag)}</p><h1>${esc(g.title)}</h1><p>${esc(g.desc)}</p>
      <h2>Start from the job</h2><p>Pick the task first — tidying, cleaning, or making room — then narrow by category. This avoids the long keyword-style product titles that make car accessories hard to shop.</p>
      <h2>Check fitment only when it matters</h2><p>Vehicle-specific trim and covers need a year, make and model. Universal care and storage items do not. A vehicle filter should be optional, never a gate.</p>
      <h2>What we will not show</h2><p>No invented ratings, review counts, sales claims, stock numbers, discount badges or shipping promises. Those appear only when backed by real data.</p>
      ${connectionNotice('Editorial template', 'This guide is a structure draft. Product links and detailed steps will be added after the catalog is approved.')}</article>`);
  }
  function social() {
    return wrap(`<div class="prose"><p class="eyebrow">TikTok &amp; social</p><h1>From a short video to the right shelf.</h1><p>Short-form traffic should land on a page that explains the product in seconds. This section is reserved for creator content, UTM-tagged links and routine-based landing pages.</p>
      ${connectionNotice('No social channels connected', 'TikTok, Instagram and UTM attribution are not configured. No follower counts, view counts or creator claims are displayed.')}
      <h2>Planned content slots</h2><ul><li>Routine-based landing pages (reset / deep clean / road trip)</li><li>Product education clips with approved assets only</li><li>UTM source tracking once analytics is connected</li></ul></div>`);
  }
  function legalPage(kind) {
    const map = {
      privacy: ['Privacy Policy', 'How customer information would be handled once the store goes live.'],
      terms: ['Terms of Service', 'The terms that would govern use of this store.'],
      shipping: ['Shipping & Returns', 'Delivery and return information for US customers.'],
      faq: ['Frequently Asked Questions', 'Practical answers about the store preview and the product catalog.'],
      about: ['Our Story', 'Why CHENHE AUTO exists and how we approach product information.'],
      contact: ['Contact', 'How to reach the team once a public contact channel is confirmed.']
    };
    const [title, lede] = map[kind] || map.about;
    const isLegal = ['privacy', 'terms', 'shipping'].includes(kind);
    const body = {
      about: `<h2>Small details, better drives</h2><p>CHENHE AUTO focuses on car interior, care and storage essentials for everyday driving in the United States. The brand is operated by a trading company; company registration and marketplace details belong in the operations workspace, not on this consumer site.</p><h2>How we publish</h2><p>Product data goes through import, field mapping, validation, a draft stage and human review before it can appear here. Nothing is published automatically.</p><h2>Honest by default</h2><p>No invented reviews, sales figures, stock counts, discounts or shipping thresholds. If we do not have verified information, we say so.</p>`,
      contact: `<p>A public support channel has not been confirmed, so no email address or phone number is displayed and no contact form collects data.</p>${connectionNotice('Contact not connected', 'Set a verified support address in Operations → Settings before launch. No form submissions are accepted in this preview.')}<h2>Operations workspace</h2><p>Internal contact, company details and marketplace credentials are managed in the admin workspace, not shown to consumers.</p>`,
      faq: `<h2>Is this store live?</h2><p>No. This is a storefront preview. Checkout, payments, shipping and order lookup are not connected.</p><h2>Why are there no products?</h2><p>No product data has been approved yet. We do not display sample products or placeholder prices.</p><h2>Can I subscribe to updates?</h2><p>Not yet. The email service is not connected, and the form will tell you so instead of pretending to subscribe.</p><h2>What currency is used?</h2><p>USD for the United States market. Tax and shipping rates are not configured.</p>`,
      shipping: `<div class="notice-strip"><span>◈</span><div><b>Template — pending legal review.</b><br>This is placeholder structure, not a published policy and not legal advice. Do not launch with this text.</div></div><h2>Delivery</h2><p>Rates, carriers, regions and delivery estimates will be listed here after shipping is configured. No free-shipping threshold or delivery promise is currently in effect.</p><h2>Returns</h2><p>Return window, condition requirements and the return process will be defined before launch.</p>`,
      privacy: `<div class="notice-strip"><span>◈</span><div><b>Template — pending legal review.</b><br>Placeholder structure only. Not legal advice. Must be reviewed by qualified counsel before publication.</div></div><h2>Information we would collect</h2><p>Once live, a privacy notice would describe account, order, payment and analytics data, the purposes of processing, retention and user rights. No such data is collected in this preview.</p><h2>Third parties</h2><p>Payment, shipping, email and analytics providers are not connected and are not named here until contracts are in place.</p>`,
      terms: `<div class="notice-strip"><span>◈</span><div><b>Template — pending legal review.</b><br>Placeholder structure only. Not legal advice. Must be reviewed by qualified counsel before publication.</div></div><h2>Use of the site</h2><p>Terms covering orders, pricing, product information, intellectual property and limitation of liability would be set out here before launch.</p><h2>Preview status</h2><p>This build is a demonstration interface. No purchase contract is formed through it.</p>`
    }[kind];
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span>${esc(title)}</div><div class="prose" style="padding-top:10px"><p class="eyebrow">${isLegal ? 'Policy template' : 'CHENHE AUTO'}</p><h1>${esc(title)}</h1><p>${esc(lede)}</p>${body}</div>`);
  }
  function checkout() {
    return wrap(`<div class="breadcrumb" style="margin-top:26px"><a href="#/">Home</a><span>/</span>Checkout</div><div class="prose" style="padding-top:10px"><p class="eyebrow">Checkout framework</p><h1>Checkout is not live.</h1>
      ${connectionNotice('Demo only — no data collected', 'Payments, shipping, tax and order services are not connected. The fields below are disabled and no order, address or payment information is sent or stored.')}
      <div class="panel" style="padding:26px;margin-top:24px"><h2 style="font-family:var(--serif);font-size:22px;margin-bottom:18px">Framework preview</h2>
      <div class="form-row"><label>Email</label><input type="email" placeholder="Disabled — identity service not connected" disabled></div>
      <div class="form-row"><label>Shipping address</label><input type="text" placeholder="Disabled — shipping not connected" disabled></div>
      <div class="form-row"><label>Delivery method</label><select disabled><option>Rates not configured</option></select></div>
      <div class="form-row"><label>Payment</label><select disabled><option>No payment provider connected</option></select></div>
      <div class="form-row"><label>Discount code</label><input type="text" placeholder="Disabled" disabled></div>
      <button class="btn btn-dark" id="demoCheckout" style="margin-top:8px">Confirm (shows demo notice)</button>
      <p class="check-note" id="checkoutNote" style="margin-top:12px"></p></div></div>`);
  }
  function orderLookup() {
    return wrap(`<div class="prose"><p class="eyebrow">Order lookup</p><h1>Find an order</h1>${connectionNotice('Order service not connected', 'There is no order database behind this preview. No lookup is performed and no information is stored.')}
      <div class="form-row" style="max-width:420px"><label>Order number</label><input type="text" placeholder="Disabled" disabled></div><div class="form-row" style="max-width:420px"><label>Email</label><input type="email" placeholder="Disabled" disabled></div><button class="btn btn-dark" id="demoLookup">Look up (demo)</button><p class="check-note" id="lookupNote" style="margin-top:12px"></p></div>`);
  }
  function account() {
    return wrap(`<div class="prose"><p class="eyebrow">Account</p><h1>Your account</h1>${connectionNotice('Identity service not connected', 'Customer accounts require an authorised identity provider. No sign-in, registration or personal data collection is available in this preview.')}
      <h2>What will be available later</h2><ul><li>Order history (once a real order service exists)</li><li>Saved addresses (once shipping is configured)</li><li>Email preferences (once email service is connected)</li></ul></div>`);
  }

  /* ---------- bag drawer ---------- */
  function openDrawer(html) { drawer.innerHTML = html; drawer.hidden = false; overlay.hidden = false; document.body.style.overflow = 'hidden'; }
  function closeDrawer() { drawer.hidden = true; overlay.hidden = true; drawer.innerHTML = ''; document.body.style.overflow = ''; }
  function bagDrawer() {
    const lines = state.bag.map(b => `<div class="bag-line"><div class="bag-line-media"></div><div class="bag-line-body"><b>${esc(b.title)}</b><span class="muted">${money(b.price)} · Qty ${b.qty}</span><br><button class="btn btn-quiet btn-sm" data-remove="${esc(b.id)}" style="margin-top:8px">Remove</button></div></div>`).join('');
    const total = state.bag.reduce((s, b) => s + (b.price || 0) * b.qty, 0);
    openDrawer(`<div class="drawer-head"><h2>Your bag</h2><button class="icon-btn" id="drawerClose" aria-label="Close">✕</button></div>
      <div class="drawer-body">${state.bag.length ? lines : empty('Your bag is empty.', 'Add a published product to see it here. No sample items are shown.')}
      <div class="demo-banner"><b>Preview only.</b> Checkout, payments and shipping are not connected. Nothing here creates an order.</div></div>
      <div class="drawer-foot"><div style="display:flex;justify-content:space-between;margin-bottom:14px"><span class="muted">Subtotal</span><b>${money(state.bag.length ? total : null)}</b></div>
      <a class="btn btn-dark" style="width:100%" href="#/checkout" onclick="document.getElementById('overlay').click()">Continue to checkout (demo)</a></div>`);
    drawer.querySelector('#drawerClose').onclick = closeDrawer;
    drawer.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { state.bag = state.bag.filter(x => x.id !== b.dataset.remove); syncBag(); bagDrawer(); });
  }
  function syncBag() { bagCountEl.textContent = state.bag.reduce((s, b) => s + b.qty, 0); }

  /* ---------- data + routing ---------- */
  async function loadProducts() {
    state.loading = true; state.loadError = null;
    if (state.view === 'shop' || state.view === 'category') render();
    const q = new URLSearchParams();
    const f = state.filters;
    ['q', 'category', 'useCase', 'fitment', 'minPrice', 'maxPrice', 'sort'].forEach(k => { if (f[k]) q.set(k, f[k]); });
    try {
      const { status, data } = await api('/api/store/products?' + q.toString());
      if (status !== 200) throw new Error(data.error || `Service returned ${status}`);
      state.products = data.items || []; state.catalogState = data.state;
    } catch (e) { state.loadError = e.message; state.products = []; }
    state.loading = false;
    render();
  }
  async function loadMeta() {
    try { const { data } = await api('/api/store/meta'); state.meta = data; } catch { /* offline preview still renders */ }
  }
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '') || '';
    const [pathPart, queryPart] = raw.split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const head = parts[0] || 'home';
    const params = Object.fromEntries(new URLSearchParams(queryPart || ''));
    if (head === 'shop') { if (params.q !== undefined) state.filters.q = params.q; return { view: 'shop', params }; }
    if (head === 'category') {
      const c = CATEGORIES.find(x => x.slug === parts[1]);
      state.filters.category = c ? c.name : '';
      return { view: 'category', params: { slug: parts[1] || '', name: c ? c.name : 'Shop All' } };
    }
    if (head === 'product') return { view: 'product', params: { id: parts[1] || '' } };
    if (head === 'guide') return { view: 'guide', params: { slug: parts[1] || '' } };
    if (['shop', 'bundles', 'guides', 'social', 'about', 'contact', 'faq', 'shipping', 'privacy', 'terms', 'checkout', 'order-lookup', 'account'].includes(head)) return { view: head, params };
    if (head === 'home' && params.q) { state.filters.q = params.q; return { view: 'shop', params }; }
    return { view: 'home', params: {} };
  }
  async function render() {
    const r = parseHash();
    const prev = state.view;
    state.view = r.view; state.params = r.params;
    if (prev !== 'shop' && state.view === 'shop' && !state.products.length) { /* keep filters */ }
    document.querySelectorAll('.main-nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === location.hash));
    let html;
    switch (r.view) {
      case 'shop': case 'category':
        if (r.view === 'category' && !r.params.name) { html = shop(); break; }
        html = shop(); break;
      case 'product': {
        const { status, data } = await api('/api/store/product/' + encodeURIComponent(r.params.id));
        html = pdp(status === 200 ? data.item : null); break;
      }
      case 'bundles': html = bundles(); break;
      case 'guides': html = guides(); break;
      case 'guide': html = guide(r.params.slug); break;
      case 'social': html = social(); break;
      case 'checkout': html = checkout(); break;
      case 'order-lookup': html = orderLookup(); break;
      case 'account': html = account(); break;
      case 'about': case 'contact': case 'faq': case 'shipping': case 'privacy': case 'terms': html = legalPage(r.view); break;
      default: html = home();
    }
    app.innerHTML = html;
    bindCommon(r.view);
  }
  function bindCommon(view) {
    if (view === 'shop' || view === 'category') {
      bindFilters(app);
      const sort = app.querySelector('#sortSelect');
      if (sort) sort.onchange = () => { state.filters.sort = sort.value; loadProducts(); };
      const doClear = () => { state.filters = { ...state.filters, q: '', category: '', useCase: '', fitment: '', minPrice: '', maxPrice: '' }; location.hash = '#/shop'; loadProducts(); };
      const clear = app.querySelector('#clearAll'); if (clear) clear.onclick = doClear;
      const clear2 = app.querySelector('#clearAll2'); if (clear2) clear2.onclick = doClear;
      const retry = app.querySelector('#retryBtn'); if (retry) retry.onclick = loadProducts;
      const of = app.querySelector('#openFilters');
      if (of) of.onclick = () => {
        openDrawer(`<div class="drawer-head"><h2>Filters</h2><button class="icon-btn" id="drawerClose">✕</button></div><div class="drawer-body">${filterHTML()}</div>`);
        drawer.querySelector('#drawerClose').onclick = closeDrawer;
        bindFilters(drawer);
      };
    }
    app.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
      const p = state.products.find(x => x.id === b.dataset.add);
      if (!p) { notify('This product is not published.'); return; }
      const qty = Number(app.querySelector('#pdpQty')?.value || 1);
      const found = state.bag.find(x => x.id === p.id);
      if (found) found.qty += Math.max(1, qty); else state.bag.push({ id: p.id, title: p.title, price: p.price, qty: Math.max(1, qty) });
      syncBag(); notify('Added to bag (preview only).');
    });
    const nl = app.querySelector('#newsletterForm');
    if (nl) nl.onsubmit = async e => {
      e.preventDefault();
      const note = app.querySelector('#newsletterNote');
      note.textContent = 'Checking email service…'; note.className = 'newsletter-note';
      const { status, data } = await api('/api/store/newsletter', { method: 'POST', body: JSON.stringify({ email: app.querySelector('#newsletterEmail').value }) });
      note.textContent = data.message || `Email service unavailable (${status}).`; note.className = 'newsletter-note error';
      nl.reset();
    };
    const dc = app.querySelector('#demoCheckout');
    if (dc) dc.onclick = async () => {
      const { data } = await api('/api/store/checkout', { method: 'POST', body: JSON.stringify({ demo: true }) });
      app.querySelector('#checkoutNote').textContent = data.message;
    };
    const dl = app.querySelector('#demoLookup');
    if (dl) dl.onclick = async () => {
      const { data } = await api('/api/store/order-lookup', { method: 'POST', body: JSON.stringify({ demo: true }) });
      app.querySelector('#lookupNote').textContent = data.message;
    };
  }

  /* ---------- global UI events ---------- */
  overlay.onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDrawer(); app.querySelector('#headerSearch')?.setAttribute('hidden', ''); } });
  document.getElementById('menuBtn').onclick = () => {
    const nav = document.getElementById('mainNav'); const open = nav.classList.toggle('open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', String(open));
  };
  document.getElementById('mainNav').addEventListener('click', e => { if (e.target.tagName === 'A') { document.getElementById('mainNav').classList.remove('open'); } });
  function toggleSearch() { const s = document.getElementById('headerSearch'); s.hidden = !s.hidden; if (!s.hidden) document.getElementById('globalSearch').focus(); }
  document.getElementById('searchBtn').onclick = toggleSearch;
  document.getElementById('mobileSearchBtn').onclick = () => { toggleSearch(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  document.getElementById('closeSearch').onclick = () => { document.getElementById('headerSearch').hidden = true; };
  document.getElementById('headerSearch').onsubmit = e => {
    e.preventDefault();
    const q = document.getElementById('globalSearch').value.trim();
    state.filters.q = q; location.hash = '#/shop' + (q ? '?q=' + encodeURIComponent(q) : '');
    document.getElementById('headerSearch').hidden = true;
    loadProducts();
  };
  document.getElementById('bagBtn').onclick = bagDrawer;
  document.getElementById('mobileBagBtn').onclick = bagDrawer;
  window.addEventListener('hashchange', () => {
    closeDrawer();
    const h = location.hash;
    if (h.startsWith('#/shop') || h.startsWith('#/category/')) { loadProducts(); }
    else render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  (async function init() {
    await loadMeta();
    syncBag();
    if (location.hash.startsWith('#/shop') || location.hash.startsWith('#/category/')) await loadProducts();
    else { render(); loadProducts().then(() => { if (state.view === 'home') render(); }); }
  })();
})();
