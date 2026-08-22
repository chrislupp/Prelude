<p align="center"><img src="assets/prelude_logo.png" alt="Prelude" width="560"></p>

# Prelude
Augmented N2 editor.

**[Download](https://chrislupp.github.io/Prelude/)** ·
**[Documentation](https://chrislupp.github.io/Prelude/docs/intro)**

## Development

This project uses [Bun](https://bun.sh/) as its package manager and script runner.

```sh
bun install
bun run dev
```

Useful commands:

```sh
bun run test
bun run build
bun run package
```

For a reproducible install in CI, use `bun ci`.

## Website

The landing page and documentation live in `website/` and are published to
GitHub Pages from `main` by `.github/workflows/pages.yml`.

```sh
cd website
bun install
bun run start     # local dev server
bun run build     # production build into website/build
```

## License

Prelude is licensed under the [Apache License, Version 2.0](LICENSE). See
[NOTICE](NOTICE) for attribution.
