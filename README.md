# Hippie4U

Static site for Hippie4U: handmade shell, bead and body jewellery, plus styled editorial shoots. Orders go through WhatsApp.

Plain HTML, CSS and JavaScript. No build step: open `index.html` or serve the folder with any static host.

## Structure

```
index.html  shop.html  shoots.html
assets/css/site.css     all styles (colours and fonts in :root)
assets/js/catalog.js    products, prices, shoots, WhatsApp number
assets/js/site.js       cart, quick view, shop filters, lightbox
assets/fonts/           Bricolage Grotesque (self-hosted, OFL)
assets/img/             products/, shoots/, lookbook/, logo
```

## Adding a product photo

1. Save it as `assets/img/products/<product-id>.jpg` (portrait, about 1000px tall, under 150 KB).
2. In `assets/js/catalog.js`, set that product's `img` to the path.

Products with `img: null` are drafts and stay hidden until they have a photo.

## Adding shoot photos

Save them as `assets/img/shoots/<shoot-id>-2.jpg`, `-3.jpg` and so on, then add the paths to that shoot's `photos` list in `catalog.js`. The lightbox shows arrows and swipe once a shoot has more than one photo.
