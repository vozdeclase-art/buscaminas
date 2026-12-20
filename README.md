# Buscaminas

Un buscaminas online con tablero 3D, primera jugada segura y récords locales. Sitio estático, sin build, sin backend y sin cuentas.

## Jugá

Después de publicar en GitHub Pages, el sitio queda en:

`https://vozdeclase-art.github.io/buscaminas/`

## Correr local

Desde la carpeta del proyecto:

```bash
python3 -m http.server 8000
```

Después abrí `http://localhost:8000`.

No hace falta `npm install` ni compilar nada.

## Qué incluye

- Dificultades clásicas: Fácil 9×9 (10 minas), Medio 16×16 (40) y Experto 30×16 (99).
- Partida personalizada: entre 5×5 y 30×40, con validación de minas.
- Primera jugada siempre segura: se colocan las minas después del primer clic, fuera de un 3×3 alrededor.
- Banderas por clic derecho, menú contextual, modo Bandera para touch y long-press.
- Desdoblamiento: clic en un número con la cantidad correcta de banderas abre el resto.
- Relleno automático de ceros, temporizador, contador de minas y cara de estado.
- Tablero responsivo: en pantallas pequeñas el tablero permite deslizar para ver todo.
- Teclado: flechas para mover, Enter/Espacio para abrir, F para bandera.
- Récords y estadísticas guardadas en `localStorage`, por dificultad.
- Sonidos opcionales con Web Audio (sin archivos).
- Confetti y animaciones, con respeto a `prefers-reduced-motion`.

## Estructura

```text
.
├── index.html
├── styles.css
├── game.js
├── icon.svg
├── manifest.webmanifest
└── README.md
```

El juego es vanilla HTML, CSS y JavaScript. No depende de frameworks ni de servicios externos: la única carga opcional son las fuentes de Google Fonts (si no carga, se usa la pila del sistema).

## Publicar en GitHub Pages

1. Creá un repo público (por ejemplo `buscaminas`).
2. Subí estos archivos a la raiz del repo.
3. En `Settings → Pages`, elegí `Deploy from a branch`, rama `main` y carpeta `/ (root)`.
4. Guardá y abrí la URL publicada.

El repo se puede actualizar cambiando `index.html`, `styles.css` o `game.js`; GitHub Pages sirve los cambios en unos segundos.

## Notas

- Los récords son locales por navegador/dispositivo. No hay tabla mundial ni multijugador porque el sitio es estático.
- Si más adelante querés lideratos globales o partidas en tiempo real, hace falta un backend o un servicio de realtime; eso se agrega por aparte.
- Las fuentes de Google Fonts son opcionales: para uso offline o sin conexión, la sigue jugando con fuentes del sistema.
