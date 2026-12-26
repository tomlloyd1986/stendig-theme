if (!customElements.get('product-form')) {
  customElements.define('product-form', class ProductForm extends HTMLElement {
    constructor() {
      super();

      this.form = this.querySelector('form');
      this.form.addEventListener('submit', this.onSubmitHandler.bind(this));
      this.cartNotification = document.querySelector('cart-notification');
      // Back from the checkout, a browser may show the page as it was left:
      // with Buy it now still spinning.
      window.addEventListener('pageshow', (evt) => evt.persisted && this.setLoading(null));
    }

    onSubmitHandler(evt) {
      evt.preventDefault();
      if (this.querySelector('[type="submit"].loading')) return;

      // Buy it now carries the checkout's address as return_to, so that a press
      // before this script has arrived goes there too.
      const buyItNow = Boolean(evt.submitter && evt.submitter.name === 'return_to');

      this.handleErrorMessage();
      this.cartNotification.setActiveElement(document.activeElement);
      this.setLoading(buyItNow ? evt.submitter : this.querySelector('[type="submit"]'));

      const sent = JSON.parse(serializeForm(this.form));
      const config = fetchConfig('javascript');
      config.headers['X-Requested-With'] = 'XMLHttpRequest';
      config.body = JSON.stringify({
        ...sent,
        sections: this.cartNotification.getSectionsToRender().map((section) => section.id),
        sections_url: window.location.pathname
      });

      const purchase = `buy-it-now:${sent['product-id']}`;
      let leaving = false;
      (buyItNow ? this.takeBackLast(purchase) : Promise.resolve())
        .then(() => fetch(`${routes.cart_add_url}`, config))
        .then((response) => response.json())
        .then((response) => {
          if (response.status) {
            this.handleErrorMessage(response.description);
            // Asked for more than there is, Shopify adds what it has and then
            // says so as an error: the count and the panel have changed.
            this.cartNotification.refresh();
            return;
          }

          if (buyItNow) {
            leaving = true;
            this.remember(purchase, sent);
            this.goToCheckout();
            // what a shopper who comes back finds
            this.cartNotification.updateSections(response.sections);
            return;
          }

          this.cartNotification.renderContents(response);
          // The panel has shown the shopper all of the cart: from here it stays
          sessionStorage.removeItem(purchase);
        })
        .catch((e) => {
          console.error(e);
        })
        .finally(() => {
          if (!leaving) this.setLoading(null);
          // Stopped on its way to the checkout, the page works again in the end.
          // No sooner: a slow checkout must not open on a cart being changed.
          else this.limit = setTimeout(() => this.setLoading(null), 30000);
        });
    }

    // Buy it now is one purchase however often it is pressed: back from the
    // checkout and pressed again, with another date or colour or the same, it
    // would send two. What its last press added for this product comes out.
    remember(purchase, sent) {
      const { id, quantity, properties = {} } = sent;
      try {
        sessionStorage.setItem(purchase, JSON.stringify({
          id,
          date: properties['Delivery Date'] || '',
          quantity: Number(quantity) || 1
        }));
      } catch (e) {
        console.error(e);
      }
    }

    async takeBackLast(purchase) {
      try {
        const last = JSON.parse(sessionStorage.getItem(purchase));
        if (!last) return;
        sessionStorage.removeItem(purchase);

        const cart = await (await fetch(`${routes.cart_url}.js`, { cache: 'no-store' })).json();
        const line = cart.items.find((item) => String(item.variant_id) === last.id
          && ((item.properties || {})['Delivery Date'] || '') === last.date);
        if (!line) return;

        const body = JSON.stringify({ id: line.key, quantity: Math.max(0, line.quantity - last.quantity) });
        await fetch(`${routes.cart_change_url}.js`, { ...fetchConfig(), body });
      } catch (e) {
        console.error(e);
      }
    }

    // As the cart panel's Checkout button goes: a post to the cart. It takes
    // the market stamp with it (layout/theme.liquid), which is otherwise
    // written a moment later than this and would miss the order.
    goToCheckout() {
      const form = document.createElement('form');
      form.method = 'post';
      form.action = routes.cart_url;

      const add = (name, value) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.append(input);
      };
      add('checkout', '');
      Object.entries(window.STMarketStamp || {}).forEach(([key, value]) => add(`attributes[${key}]`, value));

      document.body.append(form);
      form.submit();
    }

    // Spins the one button that was pressed; null puts them all back.
    setLoading(button) {
      clearTimeout(this.limit);
      this.querySelectorAll('[type="submit"]').forEach((submit) => {
        const loading = submit === button;
        const spinner = submit.querySelector('.loading-overlay__spinner');
        submit.classList.toggle('loading', loading);
        if (spinner) spinner.classList.toggle('hidden', !loading);
        if (loading) submit.setAttribute('aria-disabled', true);
        else submit.removeAttribute('aria-disabled');
      });
    }

    handleErrorMessage(errorMessage = false) {
      this.errorMessageWrapper = this.errorMessageWrapper || this.querySelector('.product-form__error-message-wrapper');
      this.errorMessage = this.errorMessage || this.errorMessageWrapper.querySelector('.product-form__error-message');

      this.errorMessageWrapper.toggleAttribute('hidden', !errorMessage);

      if (errorMessage) {
        this.errorMessage.textContent = errorMessage;
      }
    }
  });
}
