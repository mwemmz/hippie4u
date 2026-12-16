/*
  Hippie4U catalogue and shoot data.

  Adding a product photo:
    1. Save the photo as assets/img/products/<product-id>.jpg (portrait, about 1000px tall).
    2. Set that product's `img` to the same path below.
  Products with `img: null` are drafts and stay hidden from the site until they have a photo.

  Adding shoot photos:
    Save them as assets/img/shoots/<shoot-id>-2.jpg, -3.jpg ... and list them in that shoot's `photos`.
*/
window.H4U = {
  whatsapp: '260765653013',
  instagram: '_hippie4u',

  categories: [
    { id: 'body', name: 'Body chains', blurb: 'Chains and beaded tops worn over skin or a shirt.' },
    { id: 'earrings', name: 'Earrings', blurb: 'Cowrie shells, thread and gold beads.' },
    { id: 'waist-beads', name: 'Waist beads', blurb: 'Hand-strung strands to wear daily or layer.' },
    { id: 'bracelets', name: 'Bracelets', blurb: 'Beaded bracelets on stretch cord.' }
  ],

  products: [
    // Photographed and live
    { id: 'pearl-shell-body-top', name: 'Pearl and Shell Body Top', price: 30, cat: 'body',
      desc: 'Layered pearl and shell strands worn as a top, finished with a cowrie waist strand.',
      img: 'assets/img/products/pearl-shell-body-top.jpg' },
    { id: 'blush-body-chain', name: 'Blush Body Chain', price: 22, cat: 'body',
      desc: 'Pink and white beads with small shells, worn from the neck down over a knotted shirt.',
      img: 'assets/img/products/blush-body-chain.jpg' },
    { id: 'shell-drop-earrings', name: 'Shell Drop Earrings', price: 32, cat: 'earrings',
      desc: 'Cowrie shells tied with bright orange and red thread, on drop hooks.',
      img: 'assets/img/products/shell-drop-earrings.jpg' },
    { id: 'stacked-cowrie-earrings', name: 'Stacked Cowrie Earrings', price: 34, cat: 'earrings',
      desc: 'A column of cowrie shells with gold beads between each one. A statement pair.',
      img: 'assets/img/products/stacked-cowrie-earrings.jpg' },
    { id: 'royal-waist-beads', name: 'Royal Waist Beads', price: 26, cat: 'waist-beads',
      desc: 'Layered lilac beads with cowrie drops along the hip line.',
      img: 'assets/img/products/royal-waist-beads.jpg' },
    { id: 'butterfly-waist-chain', name: 'Butterfly Waist Chain', price: 18, cat: 'waist-beads',
      desc: 'A fine gold-tone waist strand with a small red butterfly at the centre.',
      img: 'assets/img/products/butterfly-waist-chain.jpg' },
    { id: 'black-bead-bracelet', name: 'Black Bead Bracelet', price: 24, cat: 'bracelets',
      desc: 'Polished black beads with white marbling, strung on stretch cord.',
      img: 'assets/img/products/black-bead-bracelet.jpg' },

    // Drafts: hidden until a photo is added (see note at the top)
    { id: 'ocean-stud-earrings', name: 'Ocean Stud Earrings', price: 28, cat: 'earrings', desc: 'Small shell studs for daily wear.', img: null },
    { id: 'cowrie-shell-earrings', name: 'Cowrie Shell Earrings', price: 26, cat: 'earrings', desc: 'Cowrie shells wrapped in copper wire.', img: null },
    { id: 'beach-shell-earrings', name: 'Beach Shell Earrings', price: 30, cat: 'earrings', desc: 'Mixed shell cluster earrings.', img: null },
    { id: 'waist-beads-sunset', name: 'Sunset Waist Beads', price: 22, cat: 'waist-beads', desc: 'Amber and coral-toned waist beads.', img: null },
    { id: 'waist-beads-forest', name: 'Forest Waist Beads', price: 20, cat: 'waist-beads', desc: 'Deep green and gold waist beads.', img: null },
    { id: 'waist-beads-ocean', name: 'Ocean Waist Beads', price: 24, cat: 'waist-beads', desc: 'Blue and shell-toned waist beads with small cowries.', img: null },
    { id: 'bracelet-amber', name: 'Amber Bead Bracelet', price: 20, cat: 'bracelets', desc: 'Hand-strung amber-toned beads on cord.', img: null },
    { id: 'bracelet-cowrie', name: 'Cowrie Wrap Bracelet', price: 22, cat: 'bracelets', desc: 'Multi-wrap cowrie shell bracelet.', img: null },
    { id: 'bracelet-crystal', name: 'Crystal Charm Bracelet', price: 28, cat: 'bracelets', desc: 'Clear bead bracelet with a charm.', img: null },
    { id: 'bracelet-sunset', name: 'Sunset Stone Bracelet', price: 26, cat: 'bracelets', desc: 'Warm-toned stone bracelet with an adjustable knot.', img: null },
    { id: 'body-amber-belt', name: 'Amber Waist Belt', price: 18, cat: 'body', desc: 'Waist belt with a single amber stone.', img: null },
    { id: 'body-beaded-sash', name: 'Beaded Body Sash', price: 25, cat: 'body', desc: 'Multi-strand beaded sash in earth tones.', img: null },
    { id: 'body-shell-harness', name: 'Shell Body Harness', price: 20, cat: 'body', desc: 'Adjustable body harness with cowrie accents.', img: null },
    { id: 'body-copper-corset', name: 'Copper Corset Belt', price: 28, cat: 'body', desc: 'Copper corset belt with cord ties.', img: null },
    { id: 'body-crystal-sash', name: 'Crystal Waist Sash', price: 24, cat: 'body', desc: 'Clear and cream bead waist sash.', img: null },
    { id: 'body-tribal-belt', name: 'Woven Waist Belt', price: 26, cat: 'body', desc: 'Handwoven waist belt with bead drops.', img: null }
  ],

  shoots: [
    { id: 'suits', name: 'Suits', line: 'Reimagining the corporate uniform. Pearls with a tough edge.',
      photos: ['assets/img/shoots/suits-1.jpg'] },
    { id: 'old-money', name: 'Old Money', line: 'Pressed trousers, soft knits and a long afternoon on the lawn.',
      photos: ['assets/img/shoots/old-money-1.jpg'] },
    { id: 'hair', name: 'Hair', line: 'Crowns, coils and cascading silhouettes. A study of texture and movement.',
      photos: ['assets/img/shoots/hair-1.jpg'] },
    { id: 'men-in-black', name: 'Men in Black', line: 'Sharp tailoring meets shadow. Structure, texture and quiet power.',
      photos: ['assets/img/shoots/men-in-black-1.jpg'] },
    { id: 'runaway-bride', name: 'The Runaway Bride', line: 'Love, freedom and getting lost on purpose. Shot outdoors in Zambia.',
      photos: ['assets/img/shoots/runaway-bride-1.jpg'] }
  ]
};
