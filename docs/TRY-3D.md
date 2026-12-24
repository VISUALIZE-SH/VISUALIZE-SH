# Unlisted test page for 3D device models

`public/try-3d/` is served at `https://visualize-sh.com/try-3d/`. It asks invited
engineers and clinicians whether movable 3D models explain a device better than
pictures and a video clip. It takes about 15 minutes: two devices, four questions each.

- **Unlisted.** Nothing on the site links to it, and it carries `noindex, nofollow`.
  Anyone with the address can open it. Do not add a link while the test runs.
- **Built files.** The folder is build output, separate from the Vite app and its
  dependencies. Replace it whole with a new build; do not edit files in it.
- **Drawings.** The devices are generic and drawn for this page. They show no
  product. Measurements are those of the drawing and are not evidence for any record.
- **Data.** The page sends nothing. Answers stay in `sessionStorage` until the tab
  closes, and the participant copies and sends them. `public/privacy.html` says so.
- **Third-party code.** three.js 0.187 (MIT), with its licence, is in `vendor/`.
- **After the test.** Delete `public/try-3d/`, this file and the privacy sentences
  that mention the page.
