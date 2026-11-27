# junruihuang.com

Personal academic website of Jun Rui Huang, hosted on GitHub Pages at [junruihuang.com](https://junruihuang.com).

A single-page Jekyll site compatible with GitHub Pages; upstream licensing is covered by the `LICENSE` file.

## Editing

- **Homepage sections** (about, news, publications, awards, misc): `_pages/about.md`
- **Author profile & links** (name, Chinese name, role, affiliation, avatar, social links): `author:` section of `_config.yml`
- **Homepage layout & top navigation**: `_layouts/home.html`
- **Stylesheet & monochrome theme tokens**: `assets/css/style.css`
- **Interactive 3D Transformer, text streaming & lightbox**: `assets/js/site.js`
- **Profile photo**: replace `images/profile.png`
- **Paper thumbnails**: `images/papers/`

## Local preview

```bash
docker compose up --build
# then open http://localhost:4000
```

Pushing to `master` triggers the GitHub Pages build automatically.
