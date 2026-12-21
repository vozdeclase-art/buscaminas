# Buscaminas

Buscaminas clásico para navegador, con la estética del juego original: fondo gris `#c0c0c0`, casillas con relieve, minas, banderas, números, reloj y cara. Responsive de escritorio a celular.

## Jugá

https://vozdeclase-art.github.io/buscaminas/

## Cómo jugar

- Revelá todas las casillas sin mina.
- Los números cuentan minas en las ocho casillas vecinas.
- Clic izquierdo o toque para abrir; clic derecho o long-press para bandera.
- Clic en un número con la cantidad correcta de banderas abre las casillas vecinas restantes.
- La primera casilla abierta nunca es una mina.

## Qué incluye

- Dificultades clásicas: Fácil 9×9 (10 minas), Medio 16×16 (40) y Experto 30×16 (99).
- Partida personalizada: entre 5×5 y 30×40, con validación de minas (máximo `filas × columnas − 9`).
- Banderas, desdoblamiento y relleno automático de ceros.
- Tablero responsivo: en celular el tablero desliza cuando el tablero es más ancho que la pantalla.
- Modo táctil Revelar/Bandera y long-press, sin que el long-press dispare doble bandera.
- Teclado: flechas para mover, Enter/Espacio para abrir, F para bandera, Home/Final para mover al extremo.
- Récords locales por dificultad y por configuración personalizada, guardados en `localStorage`.
- Sin build, sin backend y sin cuentas.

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

Vanilla HTML, CSS y JavaScript. No usa frameworks, fuentes externas ni servicios externos.

## Publicar en GitHub Pages

1. Subí estos archivos a la raiz de un repo público.
2. En `Settings → Pages`, elegí `Deploy from a branch`, rama `main` y carpeta `/ (root)`.
3. Guardá y abrí la URL publicada.

El repo se puede actualizar cambiando `index.html`, `styles.css` o `game.js`; GitHub Pages sirve los cambios en unos segundos.

## Notas

- Los récords son locales por navegador/dispositivo. No hay tabla mundial ni multijugador porque el sitio es estático.
- Para lideratos globales o partidas en tiempo real hace falta un backend o un servicio de realtime; eso se agrega por aparte.
