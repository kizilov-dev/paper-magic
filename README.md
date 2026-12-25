# Paper Magic: MinaLima × Harry Potter

A cinematic scroll-driven motion site about the MinaLima illustrated editions of Harry Potter
(*Sorcerer's Stone*, *Chamber of Secrets*, *Prisoner of Azkaban*). As you scroll, a photorealistic film
plays: at night in an old library the books open by themselves and paper mechanisms rise out of their spreads.

> **Unofficial fan project.** Not affiliated with MinaLima, Bloomsbury, Scholastic or Warner Bros.
> Illustrations © MinaLima / Bloomsbury / Scholastic. Harry Potter © J.K. Rowling / Warner Bros.

## Stack

- [Vite](https://vite.dev) + TypeScript
- [GSAP](https://gsap.com) + ScrollTrigger: the scroll-driven scene
- [Lenis](https://lenis.darkroom.engineering): smooth scrolling
- The film is a sequence of AVIF frames drawn on a `<canvas>`: `public/media/film/d` (desktop, 898 frames)
  and `public/media/film/m` (mobile); scene bounds are in `src/film.json`

## Run

```bash
npm i
npx vite          # dev server
npx vite build    # production build into dist/
```

## Structure

| Path | Contents |
|---|---|
| `index.html`, `src/` | page, styles and animation script |
| `public/media/film/` | film frames (AVIF) |
