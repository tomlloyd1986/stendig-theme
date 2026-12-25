class CartNotification extends HTMLElement {
  constructor() {
    super();

    this.notification = document.getElementById('cart-notification');
    this.header = document.querySelector('sticky-header');
    this.overlay = this.querySelector('.cart-drawer__overlay');
    this.onBodyClick = this.handleBodyClick.bind(this);
    // On the document while the panel is open, so that Escape closes it
    // wherever the keyboard is.
    this.onKeyup = (evt) => evt.code === 'Escape' && this.close();
    this.onKeydown = (evt) => evt.code === 'Tab' && keepTabInside(this.notification, evt);

    // Cleared once the element upgrades; the inline display:none prevents any
    // flash of the unstyled drawer before the async stylesheet loads.
    this.style.display = '';

    if (this.overlay) this.overlay.addEventListener('click', () => this.close());

    // The header cart icon opens the drawer instead of the cart page.
    const cartIcon = document.getElementById('cart-icon-bubble');
    if (cartIcon) {
      cartIcon.addEventListener('click', (evt) => {
        evt.preventDefault();
        this.setActiveElement(cartIcon);
        this.refreshAndOpen();
      });
    }

    // Content is re-rendered on every cart change, so use delegation.
    this.addEventListener('click', (evt) => {
      if (evt.target.closest('.cart-drawer__close') || evt.target.closest('[data-drawer-close]')) {
        this.close();
        return;
      }

      const qtyButton = evt.target.closest('[data-qty-change]');
      if (qtyButton) {
        this.changeLineQuantity(qtyButton);
        return;
      }

      const removeButton = evt.target.closest('[data-qty-remove]');
      if (removeButton) {
        this.changeLineQuantity(removeButton, 0);
        return;
      }

      const addButton = evt.target.closest('[data-cross-sell-add]');
      if (addButton) this.addCrossSell(addButton);
    });

    this.addEventListener('change', (evt) => {
      if (evt.target.name !== 'cross-sell-variant') return;
      const option = evt.target.selectedOptions ? evt.target.selectedOptions[0] : evt.target;
      if (!option) return;

      const priceElement = this.querySelector('[data-cross-sell-price]');
      const compareElement = this.querySelector('[data-cross-sell-compare]');
      const imageElement = this.querySelector('[data-cross-sell-image]');
      if (priceElement && option.dataset.price) priceElement.textContent = option.dataset.price;
      if (compareElement && option.dataset.compare) compareElement.textContent = option.dataset.compare;
      if (imageElement && option.dataset.image) imageElement.src = option.dataset.image;
    });

    this.replaceLapsedDates();
  }

  // Swaps each basket line's withdrawn delivery date for the one the drawer
  // worked out (cart-notification-content.liquid, `data-dd-fixes`).
  async replaceLapsedDates() {
    const data = this.querySelector('script[data-dd-fixes]');
    if (!data) return;
    let fixes;
    try {
      fixes = JSON.parse(data.textContent);
    } catch (error) {
      return;
    }
    if (!Array.isArray(fixes) || !fixes.length) return;

    const changeUrl = window.routes && window.routes.cart_change_url ? window.routes.cart_change_url : '/cart/change';
    const cartUrl = changeUrl.replace(/\/change$/, '');
    try {
      const cart = await (await fetch(`${cartUrl}.js`, { credentials: 'same-origin' })).json();
      let state = null;
      for (const fix of fixes) {
        const item = cart.items.find((line) => line.key === fix.key);
        if (!item) continue;
        // Shopify replaces a line's properties whole, so the hidden ones are sent back too.
        const properties = Object.assign({}, item.properties || {}, { 'Delivery Date': fix.date });
        const response = await fetch(`${changeUrl}.js`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: fix.key,
            quantity: item.quantity,
            properties,
            sections: this.getSectionsToRender().map((section) => section.id),
          }),
        });
        if (!response.ok) {
          console.error(`Delivery date swap failed (${response.status})`);
          continue;
        }
        state = await response.json();
      }
      if (state && state.sections) this.updateSections(state.sections);
    } catch (error) {
      console.error('Delivery date swap failed:', error);
    }
  }

  // The panel and the header's count, as the cart is now
  async refresh() {
    try {
      const sectionIds = this.getSectionsToRender().map((section) => section.id);
      const response = await fetch(`${window.location.pathname}?sections=${sectionIds.join(',')}`);
      const sections = await response.json();
      this.updateSections(sections);
    } catch (error) {
      console.error('Cart drawer refresh failed:', error);
    }
  }

  async refreshAndOpen() {
    await this.refresh();
    this.open();
  }

  async changeLineQuantity(button, forcedQuantity) {
    const row = button.closest('[data-line-key]');
    if (!row || row.classList.contains('is-updating')) return;

    const newQuantity =
      typeof forcedQuantity === 'number'
        ? forcedQuantity
        : Math.max(0, Number(row.dataset.quantity) + Number(button.dataset.qtyChange));
    row.classList.add('is-updating');

    try {
      const changeUrl = window.routes && window.routes.cart_change_url ? window.routes.cart_change_url : '/cart/change';
      const response = await fetch(`${changeUrl}.js`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: row.dataset.lineKey,
          quantity: newQuantity,
          sections: this.getSectionsToRender().map((section) => section.id),
        }),
      });

      if (!response.ok) throw new Error(`Cart change failed (${response.status})`);

      const state = await response.json();
      if (state.sections) this.updateSections(state.sections);
    } catch (error) {
      console.error('Cart quantity change failed:', error);
      row.classList.remove('is-updating');
    }
  }

  async addCrossSell(button) {
    if (button.getAttribute('aria-disabled') === 'true') return;

    const panel = this.querySelector('[data-cross-sell]');
    const selected = this.querySelector(
      'select[name="cross-sell-variant"], input[name="cross-sell-variant"][type="hidden"]'
    );
    if (!panel || !selected || !selected.value) return;

    button.setAttribute('aria-disabled', 'true');
    button.classList.add('loading');

    const item = { id: Number(selected.value), quantity: 1 };
    const inheritedDate = panel.dataset.deliveryDate;
    if (inheritedDate) item.properties = { 'Delivery Date': inheritedDate };

    try {
      const addUrl = window.routes && window.routes.cart_add_url ? window.routes.cart_add_url : '/cart/add';
      const response = await fetch(`${addUrl}.js`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [item],
          sections: this.getSectionsToRender().map((section) => section.id),
        }),
      });

      if (!response.ok) throw new Error(`Cart add failed (${response.status})`);

      const state = await response.json();
      if (state.sections) this.updateSections(state.sections);
    } catch (error) {
      console.error('Cross-sell add failed:', error);
      button.removeAttribute('aria-disabled');
      button.classList.remove('loading');
    }
  }

  open() {
    // Closed state is inert (focus/find-in-page/AT); the panel itself is
    // only off screen, never visibility-hidden, so its layer stays
    // rasterized and the slide runs entirely on the compositor.
    this.notification.removeAttribute('inert');
    this.classList.add('active');
    document.documentElement.classList.add('cart-drawer-open');

    this.notification.addEventListener('transitionend', () => this.notification.focus(), { once: true });

    document.body.addEventListener('click', this.onBodyClick);
    document.addEventListener('keyup', this.onKeyup);
    document.addEventListener('keydown', this.onKeydown);
  }

  close() {
    this.classList.remove('active');
    document.documentElement.classList.remove('cart-drawer-open');

    document.body.removeEventListener('click', this.onBodyClick);
    document.removeEventListener('keyup', this.onKeyup);
    document.removeEventListener('keydown', this.onKeydown);

    if (this.activeElement) this.activeElement.focus();
    this.notification.setAttribute('inert', '');
  }

  updateSections(sections) {
    // Skip identical re-renders: refreshAndOpen fires on every cart-icon
    // click, and replacing the drawer's DOM with the same markup forces a
    // repaint at the exact moment the slide starts.
    this.renderedSections = this.renderedSections || {};
    this.getSectionsToRender().forEach((section) => {
      const target = document.getElementById(section.targetId || section.id);
      if (!target || !sections[section.id]) return;
      const html = this.getSectionInnerHTML(sections[section.id], section.selector);
      if (this.renderedSections[section.id] === html) return;
      this.renderedSections[section.id] = html;
      this.redraw(target, html);
    });
  }

  // The button just pressed is redrawn with the rest, and the keyboard would
  // be left on the page behind: it goes on from the same button on the same
  // line, or from the panel when the line has gone.
  redraw(target, html) {
    const held = document.activeElement;
    const lost = held !== target && target.contains(held);
    const line = lost && held.closest('[data-line-key]');
    const nth = line ? Array.from(line.querySelectorAll('button')).indexOf(held) : -1;

    target.innerHTML = html;
    if (!lost) return;

    const lines = Array.from(target.querySelectorAll('[data-line-key]'));
    const same = line && lines.find((row) => row.dataset.lineKey === line.dataset.lineKey);
    ((same && same.querySelectorAll('button')[nth]) || this.notification).focus();
  }

  renderContents(parsedState) {
    this.productId = parsedState.id;
    this.updateSections(parsedState.sections);

    if (this.header) this.header.reveal();
    this.open();
  }

  getSectionsToRender() {
    return [
      {
        id: 'cart-notification-product',
        targetId: 'cart-notification-content',
      },
      {
        id: 'cart-icon-bubble',
      },
    ];
  }

  getSectionInnerHTML(html, selector = '.shopify-section') {
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector).innerHTML;
  }

  handleBodyClick(evt) {
    const target = evt.target;
    if (target !== this.notification && !target.closest('cart-notification')) {
      const disclosure = target.closest('details-disclosure');
      this.activeElement = disclosure ? disclosure.querySelector('summary') : null;
      this.close();
    }
  }

  setActiveElement(element) {
    this.activeElement = element;
  }
}

customElements.define('cart-notification', CartNotification);
