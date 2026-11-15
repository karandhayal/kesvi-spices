# Image provenance

| File | Source | Processing | Notes |
|---|---|---|---|
| assets-src/products/*.png | Pack images from the old Parosa website (client/public/products) | Background removed with ISNet (`isnet-general-use`, via rembg, run locally); alpha made fully opaque inside the pack outline so the pack is never altered or tinted; no generative edits | Interim. Replace with the owner's re-shoot using the same file names, then run `npm run images`. |
| public/brand/logo-*.webp, icons | Old site logo (logo192.png) | Cropped and resized | A vector (SVG) logo from the designer/printer is needed. |
| public/media/story/* | Old site (mustardoilmill.jpeg, packingmachine.png, mustardlab.jpeg, vikas.jpeg, sunil.jpeg) | Resized to WebP/AVIF | Owner must confirm these are real photos of the unit/team. |

No AI-generated images are used on the site. BiRefNet (Hugging Face, MIT) was tried first but needs ~6 GB RAM, more than
the build machine had while running; ISNet gave clean edges once interior transparency was removed. Hugging Face Spaces
could not be invoked from this session (the connector has Space invocation disabled).
