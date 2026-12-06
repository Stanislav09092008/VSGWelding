function createProductCard(json_item) {
  return `
    <article class="product-card">
      <a href="product.html?item=${json_item.slug}" class="product-card-link">
        <figure class="product-card-media">
          <span class="product-card-badge">${json_item.status}</span>
          <img src="${json_item.images[0]}" alt="${json_item.title}" class="product-card-image" loading="lazy">
        </figure>

        <div class="product-card-body">
          <h3 class="product-card-title">${json_item.title}</h3>
          <p class="product-card-desc">${json_item.shortDesc}</p>
          
          <hr class="product-card-divider">

          <footer class="product-card-footer">
            <div class="product-card-price">
              <small>Вартість</small>
              <span>${json_item.price}</span>
            </div>
            <span class="btn-dark">Детальніше</span>
          </footer>
        </div>
      </a>
    </article>
  `;
}

async function renderCatalog() {
  try {
    const catalogGrid = document.getElementById('catalog-grid');

    const response = await fetch('data/products.json');
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const products = await response.json();
    catalogGrid.innerHTML = products.map(createProductCard).join('');
  } catch (error) {
    console.error('Не вдалося завантажити каталог:', error);
  }
}

renderCatalog();