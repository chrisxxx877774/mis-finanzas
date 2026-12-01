# Mis finanzas

App para ver tus ingresos y gastos, planear cómo salir de deudas y ahorrar para una meta propia.

- **Resumen:** fecha en que quedas libre de deudas, próximos pagos, gráfica y orden para pagar.
- **Calendario:** cada mes con los días en que te pagan y los días en que vence cada pago, y si te alcanza el dinero en cada fecha.
- **Dinero:** ingreso y días de cobro, gastos fijos, dinero extra y tu meta.
- **Deudas:** tarjetas (con corte), compras a meses (pago X de N), préstamos y deudas con personas.
- **Ahorrar:** a dónde se va tu dinero, simulador de recortes, cómo hacer tus deudas más flexibles e ideas para gastar menos.
- **Dinero extra:** cuando te cae dinero (vendes algo, un bono), te dice cómo repartirlo y cuánto antes sales de deudas.
- **Escribir:** cuéntale a la app tu situación con tus palabras y ella llena todo.

## Inteligencia artificial (opcional)

Con una clave de API de Anthropic (console.anthropic.com), la app usa Claude para entender cualquier forma de escribir y dar consejos personalizados. Se paga por uso con tu propia cuenta. Al usarla, lo que escribes y tus números se envían a Anthropic. Sin clave, la app usa un lector básico que funciona sin internet.

La parte de IA está en `ai-src/` y se empaqueta en `ai.js` con `npm install && npm run build`.

## Seguridad

- Todo se guarda **solo en tu teléfono**. La app no envía tus datos a ningún servidor.
- **PIN opcional:** con PIN, tus datos se cifran (AES-256 con clave derivada por PBKDF2) y la app se bloquea al salir.
- Tras varios intentos de PIN incorrectos, la app hace esperar cada vez más.
- Botón para **ocultar montos** cuando alguien mira tu pantalla.
- Política de seguridad de contenido estricta: la app solo carga sus propios archivos.
- Respaldo en archivo (cifrado si tienes PIN).

## Instalar en iPhone

1. Abre la página de la app en **Safari**.
2. Toca **Compartir** y luego **Agregar a pantalla de inicio**.
