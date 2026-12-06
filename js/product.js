// Завантаження сторінки товару
const slug = new URLSearchParams(window.location.search).get('item');
const res = await fetch('data/products.json');
const products = await res.json();
const product = products.find((p) => p.slug === slug) || products[0];

document.title = `${product.title} — ВСГ Велдінг`;
document.getElementById('product-status').textContent = product.status;
document.getElementById('product-title').textContent = product.title;
document.getElementById('product-subtitle').textContent = product.shortDesc;
document.getElementById('product-price').textContent = product.price;

document.getElementById('product-description').innerHTML = product.description
  .map((text) => `<p>${text}</p>`)
  .join('');

document.getElementById('product-specs').innerHTML = product.specs
  .map((spec) => `<div><dt>${spec.name}</dt><dd>${spec.value}</dd></div>`)
  .join('');

const mainLink = document.getElementById('product-main-link');
const mainImage = document.getElementById('product-main-image');
const hiddenGallery = document.getElementById('product-fancybox-hidden');

mainLink.href = product.images[0];
mainLink.dataset.fancybox = 'product-gallery';
mainLink.dataset.caption = product.title;
mainImage.src = product.images[0];
mainImage.alt = product.title;
hiddenGallery.innerHTML = product.images
  .slice(1)
  .map((src) => `<a href="${src}" data-fancybox="product-gallery" data-caption="${product.title}"></a>`)
  .join('');

window.Fancybox.bind('[data-fancybox="product-gallery"]', {
  showClass: 'f-fadeIn',
  Carousel: {
    transition: 'fade',
  },
  Images: {
    zoom: false,
    Panzoom: {
      maxScale: 3,
    },
  },
});
